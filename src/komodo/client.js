// -----------------------------------------------------------------------------
// The API of Komodo Core (v1.17 and v2), through `fetch`. An RPC over HTTP:
// every request is a POST of its parameters to `/read/<Type>` or
// `/execute/<Type>`, authenticated by an API key and its secret in the
// `X-Api-Key` / `X-Api-Secret` headers.
//
//   /read/GetVersion                version of Core
//   /read/ListServers               servers, with their state and stats
//   /read/ListStacks                stacks, with their state and services
//   /read/ListAlerts                alerts (here: the open ones)
//   /read/GetUpdate                 progress of an execution
//   /execute/DeployStack ...        start an execution, answer its Update
//
// An execution answers at once with an Update `InProgress`; GetUpdate tells
// when it is `Complete` and whether it succeeded. Every failure is a
// KomodoError of a kind (ERROR_KINDS) the texts explain to the user.
//
// Komodo rate-limits failed authentications per client (5 per 15 seconds by
// default): the hub never retries quickly after an AUTH error.
// -----------------------------------------------------------------------------

export const ERROR_KINDS = Object.freeze({
  // Nothing answers (refused, timed out, DNS).
  UNREACHABLE: 'unreachable',
  // HTTPS with a certificate Node does not trust (self-signed, expired…).
  TLS: 'tls',
  // Something answers, but not Komodo Core (a web page, another service…).
  NOT_KOMODO: 'not_komodo',
  // 401: the API key or its secret is wrong, expired or deleted.
  AUTH: 'auth',
  // 403: the user of the key lacks a permission (Execute on the stack…).
  FORBIDDEN: 'forbidden',
  // 404 of Komodo: the stack named does not exist (any more).
  NOT_FOUND: 'not_found',
  // 429: too many failed authentications from this address.
  RATE_LIMITED: 'rate_limited',
  // Komodo ran the execution, and it failed (see its Update in Komodo).
  FAILED: 'failed',
  // Any other answer.
  HTTP: 'http',
});

// Executions on a stack (src/scenes.js, src/widgets.js).
export const OPERATIONS = Object.freeze({
  DEPLOY: 'deploy',
  START: 'start',
  STOP: 'stop',
  RESTART: 'restart',
});

const EXECUTE_TYPE = {
  [OPERATIONS.DEPLOY]: 'DeployStack',
  [OPERATIONS.START]: 'StartStack',
  [OPERATIONS.STOP]: 'StopStack',
  [OPERATIONS.RESTART]: 'RestartStack',
};

// The executions of Komodo that change the state of a stack on purpose.
export const STACK_EXECUTIONS = new Set([
  'DeployStack',
  'DeployStackService',
  'StartStack',
  'StartStackService',
  'RestartStack',
  'RestartStackService',
  'PauseStack',
  'PauseStackService',
  'UnpauseStack',
  'UnpauseStackService',
  'StopStack',
  'StopStackService',
  'DestroyStack',
  'DestroyStackService',
  'RunStackService',
]);

export const TIMINGS = {
  requestTimeoutMs: 15_000,
  // An execution is followed this long at most: Gladys gives a scene action
  // 120 seconds. Beyond, it goes on in Komodo and the answer says so.
  executionWaitMs: 100_000,
  // Between two reads of the Update of an execution.
  updatePollMs: 1_500,
};

export class KomodoError extends Error {
  /**
   * @param {string} kind an ERROR_KINDS value
   * @param {string} message for the logs (never shown as is to the user)
   * @param {object} [details] `status`, `cause` (the error text of Komodo)
   */
  constructor(kind, message, details = {}) {
    super(message);
    this.name = 'KomodoError';
    this.kind = kind;
    this.status = details.status ?? null;
    this.cause = details.cause ?? null;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The id of a Komodo document: `{ "$oid": "…" }`, or a plain string. */
export const oid = (value) =>
  typeof value === 'string' ? value : typeof value?.$oid === 'string' ? value.$oid : null;

export class KomodoClient {
  /**
   * @param {object} options
   * @param {string} options.url `http(s)://host:port[/path]` (src/config.js)
   * @param {string} options.apiKey
   * @param {string} options.apiSecret
   * @param {typeof fetch} [options.fetch] HTTP seam (tests)
   * @param {object} [options.timings] TIMINGS overrides
   * @param {(ms: number) => Promise<void>} [options.sleep] seam (tests)
   * @param {() => number} [options.now] clock seam (tests)
   */
  constructor({
    url,
    apiKey,
    apiSecret,
    fetch: fetchImpl = globalThis.fetch,
    timings,
    sleep: wait,
    now,
  }) {
    this.url = url;
    this.apiKey = apiKey;
    this.apiSecret = apiSecret;
    this.fetch = fetchImpl;
    this.timings = { ...TIMINGS, ...timings };
    this.sleep = wait ?? sleep;
    this.now = now ?? (() => Date.now());
  }

  /**
   * One request of the API.
   * @param {'read'|'execute'} kind
   * @param {string} type the request type, `ListStacks`…
   * @param {object} [params]
   */
  async call(kind, type, params = {}) {
    const path = `/${kind}/${type}`;
    let response;
    try {
      response = await this.fetch(`${this.url}${path}`, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'x-api-key': this.apiKey,
          'x-api-secret': this.apiSecret,
        },
        body: JSON.stringify(params),
        // A credential never follows a redirect.
        redirect: 'manual',
        signal: AbortSignal.timeout(this.timings.requestTimeoutMs),
      });
    } catch (err) {
      const reason = String(err?.cause?.code ?? err?.name ?? 'error');
      // https:// on the plain HTTP port answers a wrong TLS version: no Komodo there.
      const kind = /WRONG_VERSION/i.test(reason)
        ? ERROR_KINDS.NOT_KOMODO
        : /CERT|SELF_SIGNED|UNABLE_TO_VERIFY|ISSUER|LEAF/i.test(reason)
          ? ERROR_KINDS.TLS
          : ERROR_KINDS.UNREACHABLE;
      throw new KomodoError(kind, `${path}: ${reason}`);
    }
    const text = await response.text().catch(() => '');
    let body;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    const { status } = response;
    if (status === 200 && body !== null) {
      return body;
    }
    // Komodo answers its errors as `{ error, trace }`.
    const cause = typeof body?.error === 'string' ? body.error.slice(0, 300) : null;
    const details = { status, cause };
    if (status === 401) {
      throw new KomodoError(ERROR_KINDS.AUTH, `${path}: HTTP 401`, details);
    }
    if (status === 403) {
      throw new KomodoError(ERROR_KINDS.FORBIDDEN, `${path}: HTTP 403`, details);
    }
    if (status === 429) {
      throw new KomodoError(ERROR_KINDS.RATE_LIMITED, `${path}: HTTP 429`, details);
    }
    if (status === 404 && cause && /did not find/i.test(cause)) {
      throw new KomodoError(ERROR_KINDS.NOT_FOUND, `${path}: not found`, details);
    }
    // A web server, a proxy or another API: no JSON, a redirect, a 404.
    if (cause === null && (status === 200 || status === 404 || (status >= 300 && status < 400))) {
      throw new KomodoError(ERROR_KINDS.NOT_KOMODO, `${path}: no Komodo API (${status})`, details);
    }
    throw new KomodoError(ERROR_KINDS.HTTP, `${path}: HTTP ${status}`, details);
  }

  read(type, params) {
    return this.call('read', type, params);
  }

  /**
   * Everything one refresh needs: version, servers, stacks, the open alerts
   * (counted and followed for an escalation) and the latest alerts, open or
   * not (Komodo records some of them already resolved: a stack state change,
   * an image update, a failed build).
   */
  async snapshot() {
    const version = await this.read('GetVersion');
    if (typeof version?.version !== 'string') {
      throw new KomodoError(ERROR_KINDS.NOT_KOMODO, '/read/GetVersion: no version');
    }
    const [servers, stacks, open, recent] = await Promise.all([
      this.read('ListServers'),
      this.read('ListStacks'),
      this.read('ListAlerts', { query: { resolved: false } }),
      this.read('ListAlerts', {}),
    ]);
    if (
      !Array.isArray(servers) ||
      !Array.isArray(stacks) ||
      !Array.isArray(open?.alerts) ||
      !Array.isArray(recent?.alerts)
    ) {
      throw new KomodoError(ERROR_KINDS.NOT_KOMODO, 'unexpected answer to the lists');
    }
    return {
      version: version.version,
      servers,
      stacks,
      alerts: open.alerts,
      recent: recent.alerts,
    };
  }

  /**
   * Whether an execution ran on a stack since `since` (ms): a stop, restart
   * or deploy made in Komodo itself, not a failure.
   */
  async operatedSince(stack, since) {
    const answer = await this.read('ListUpdates', {
      query: { 'target.type': 'Stack', 'target.id': stack, start_ts: { $gte: since } },
    });
    const updates = Array.isArray(answer?.updates) ? answer.updates : [];
    return updates.some((update) => STACK_EXECUTIONS.has(update?.operation));
  }

  /**
   * Run an operation on a stack and follow it until Komodo completes it, or
   * until `deadline` (`executionWaitMs` from now by default).
   * @param {string} stack the id of the stack
   * @param {string} operation an OPERATIONS value
   * @param {number} [deadline] ms, on the clock of the client
   * @returns {Promise<{ complete: boolean, update: object }>}
   */
  async execute(stack, operation, deadline = this.now() + this.timings.executionWaitMs) {
    const type = EXECUTE_TYPE[operation];
    if (!type) {
      throw new TypeError(`Unknown operation ${operation}`);
    }
    let update = await this.call('execute', type, { stack });
    const id = oid(update?._id);
    while (update?.status !== 'Complete') {
      if (!id || this.now() >= deadline) {
        return { complete: false, update };
      }
      await this.sleep(this.timings.updatePollMs);
      update = await this.read('GetUpdate', { id });
    }
    if (update.success !== true) {
      const failed = (update.logs ?? []).filter((log) => log && log.success === false);
      const stage = failed.length ? failed[failed.length - 1].stage : null;
      throw new KomodoError(ERROR_KINDS.FAILED, `${type}: failed`, {
        cause: stage,
      });
    }
    return { complete: true, update };
  }
}
