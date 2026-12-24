// -----------------------------------------------------------------------------
// A fake Komodo Core, served through a `fetch` seam: the real answers of
// Komodo 2.4.0 (test/fixtures/komodo, captured on ghcr.io/moghtech/komodo-core
// with a Periphery and three stacks), editable by the tests, and the
// executions on stacks applied the way Komodo answers (an Update in progress,
// then complete through GetUpdate).
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';

export const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/komodo/${name}.json`, import.meta.url), 'utf8'));

export const API_URL = 'http://192.0.2.30:9120';
export const API_KEY = 'K_testkey';
export const API_SECRET = 'S_testsecret';

// Ids of the fixtures.
export const IDS = {
  server: '6b2cde48f6f4d5537789da7e',
  media: '6b2cde77f6f4d5537789da98',
  sick: '6b2cde77f6f4d5537789da9c',
  worker: '6b2cde77f6f4d5537789da9a',
};

const STATE_AFTER = {
  DeployStack: 'running',
  StartStack: 'running',
  StopStack: 'stopped',
  RestartStack: 'running',
};

export class FakeKomodo {
  constructor() {
    this.servers = fixture('servers');
    this.stacks = fixture('stacks');
    this.alerts = fixture('alerts').alerts;
    /** 'down' (connection refused), 'html' (a web page), or null */
    this.failure = null;
    /** HTTP status forced on every request (401, 403, 429…), or null */
    this.status = null;
    /** HTTP status forced on executions only, or null */
    this.executeStatus = null;
    /** Executions that end with success: false */
    this.failExecutions = false;
    /** GetUpdate answers that stay InProgress before Complete */
    this.inProgressReads = 1;
    this.updates = new Map();
    /** Executions recorded as Komodo does (ListUpdates). */
    this.history = [];
    /** Komodo's clock (the tests share theirs). */
    this.now = () => Date.parse('2026-12-24T08:58:30Z');
    /** Alerts recorded already resolved (state changes, image updates…). */
    this.resolved = [];
    this.calls = [];
    this.fetch = this.fetch.bind(this);
    this.nextId = 0;
  }

  stack(name) {
    return this.stacks.find((s) => s.name === name);
  }

  setStackState(name, state) {
    this.stack(name).info.state = state;
  }

  setServerState(state) {
    this.servers[0].info.state = state;
    if (state !== 'Ok') {
      this.servers[0].info.stats = null;
      for (const stack of this.stacks) {
        stack.info.state = 'unknown';
      }
    }
  }

  /** An execution made in Komodo itself (its interface, a procedure). */
  recordExecution(operation, name) {
    this.history.push({
      id: `upd${this.history.length}`,
      operation,
      start_ts: this.now(),
      status: 'Complete',
      success: true,
      target: { type: 'Stack', id: this.stack(name).id },
    });
  }

  /** An alert Komodo records already resolved. */
  recordAlert(type, name, level = 'WARNING', id = IDS[name] ?? IDS.media) {
    this.nextId += 1;
    const alertId = `6b2cdf00f6f4d55377891${String(this.nextId).padStart(3, '0')}`;
    this.resolved.unshift({
      _id: { $oid: alertId },
      ts: this.now(),
      resolved: true,
      level,
      target: { type: 'Stack', id },
      data: { type, data: { id, name } },
      resolved_ts: this.now(),
    });
    return alertId;
  }

  openAlert(type, name, level = 'WARNING') {
    this.nextId += 1;
    const id = `6b2cdf00f6f4d55377890${String(this.nextId).padStart(3, '0')}`;
    this.alerts.unshift({
      _id: { $oid: id },
      ts: this.now() + this.nextId,
      resolved: false,
      level,
      target: { type: 'Server', id: IDS.server },
      data: { type, data: { id: IDS.server, name } },
      resolved_ts: null,
    });
    return id;
  }

  async fetch(url, options = {}) {
    const { pathname } = new URL(url);
    const params = options.body ? JSON.parse(options.body) : {};
    this.calls.push({ path: pathname, params, headers: options.headers });
    if (this.failure === 'down') {
      const err = new TypeError('fetch failed');
      err.cause = { code: 'ECONNREFUSED' };
      throw err;
    }
    if (this.failure === 'html') {
      return new Response('<html>hello</html>', { status: 200 });
    }
    const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
    const headers = options.headers ?? {};
    if (headers['x-api-key'] !== API_KEY || headers['x-api-secret'] !== API_SECRET) {
      return json(fixture('error-credentials'), 401);
    }
    if (this.status) {
      return json({ error: `forced ${this.status}`, trace: [] }, this.status);
    }
    const [, kind, type] = pathname.split('/');
    if (kind === 'read') {
      switch (type) {
        case 'GetVersion':
          return json({ version: '2.4.0' });
        case 'ListServers':
          return json(this.servers);
        case 'ListStacks':
          return json(this.stacks);
        case 'ListAlerts': {
          const all = [...this.alerts, ...this.resolved].sort((a, b) => b.ts - a.ts);
          const alerts = params.query?.resolved === false ? all.filter((a) => !a.resolved) : all;
          return json({ alerts: alerts.slice(0, 100), next_page: null });
        }
        case 'ListUpdates': {
          const query = params.query ?? {};
          const updates = this.history.filter(
            (u) => u.target.id === query['target.id'] && u.start_ts >= (query.start_ts?.$gte ?? 0),
          );
          return json({ updates, next_page: null });
        }
        case 'GetUpdate': {
          const update = this.updates.get(params.id);
          if (!update) {
            return json({ error: 'no update exists with given id', trace: [] }, 404);
          }
          if (update.reads > 0) {
            update.reads -= 1;
            return json({ ...update.body, status: 'InProgress', end_ts: null });
          }
          return json(update.body);
        }
        default:
          return json({ error: `Unknown request type "${type}"`, trace: [] }, 422);
      }
    }
    if (kind === 'execute' && STATE_AFTER[type]) {
      if (this.executeStatus) {
        return json(
          {
            error:
              'User does not have required permissions on this Stack. Must have at least Execute permissions',
            trace: [],
          },
          this.executeStatus,
        );
      }
      const stack = this.stacks.find((s) => s.id === params.stack || s.name === params.stack);
      if (!stack) {
        return json(fixture('error-not-found'), 404);
      }
      this.nextId += 1;
      const id = `6b2cdea2f6f4d5537789d${String(this.nextId).padStart(3, '0')}`;
      const success = !this.failExecutions;
      const body = {
        ...fixture('update-complete'),
        _id: { $oid: id },
        operation: type,
        target: { type: 'Stack', id: stack.id },
        success,
        logs: success
          ? fixture('update-complete').logs
          : [{ stage: 'Compose Up', command: 'docker compose up -d', success: false }],
      };
      if (success) {
        stack.info.state = STATE_AFTER[type];
      }
      this.history.push({
        id,
        operation: type,
        start_ts: this.now(),
        status: 'Complete',
        success,
        target: { type: 'Stack', id: stack.id },
      });
      this.updates.set(id, { body, reads: this.inProgressReads });
      return json({ ...fixture('update-in-progress'), _id: { $oid: id }, operation: type });
    }
    return json({ error: 'not found', trace: [] }, 404);
  }
}
