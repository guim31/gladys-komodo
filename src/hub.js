// -----------------------------------------------------------------------------
// The Komodo hub: Komodo Core read on a timer of the container (the interval
// chosen in the configuration); the states of the devices the user added
// published to Gladys when they change, the scene events fired on transitions
// (src/alerts.js), the operations on stacks (scene actions, widget), and the
// views the widget reads.
//
// Gladys never polls these devices (should_poll: false): the interval goes up
// to 5 minutes, beyond the fixed list of the core scheduler, and the scene
// events must fire for every stack and alert, added to Gladys or not.
// (Structure adapted from guim31/gladys-podman.)
// -----------------------------------------------------------------------------

import { DEVICE_TRANSPORTS, createLogger } from '@gladysassistant/integration-sdk';
import { Watcher } from './alerts.js';
import {
  DEVICE_TYPES,
  buildDevice,
  deviceIds,
  featureValues,
  parseDeviceId,
  stackDeviceId,
} from './devices.js';
import { ERROR_KINDS, KomodoClient, KomodoError } from './komodo/client.js';
import { STACK_STATES, parseSnapshot, totals } from './komodo/model.js';
import { hostOf } from './config.js';
import { createIssueLog } from './logs.js';
import {
  ACTION_TEXT,
  ActionFailure,
  CONNECTION_TEXT,
  OPERATION_TEXT,
  REPORT_TEXT,
  alertSummary,
  allLanguages,
  errorText,
  labelled,
  pick,
} from './texts.js';

const logger = createLogger({ name: 'komodo-hub' });

export const WIDGET_KEY = 'overview';

// Scene trigger keys (manifest `scene_triggers`): permanent once published.
export const TRIGGERS = Object.freeze({
  STACK_FAILED: 'stack_failed',
  NEW_ALERT: 'new_alert',
});

export const HUB_TIMINGS = {
  // A read that found Komodo silent is retried this soon.
  retryMs: 15_000,
  // An unchanged value is sent again after this long (the core marks a value
  // outdated after 48 hours).
  heartbeatMs: 6 * 3600_000,
  // An operation reads Komodo first when the last read is older.
  freshMs: 15_000,
  // Gladys gives a scene action 120 s: the operation, its follow-up and the
  // read after it fit in this.
  operationBudgetMs: 110_000,
  // Komodo records an execution a little before the state changes.
  executionMarginMs: 60_000,
};

const MAX_TRANSPORTS_PER_REQUEST = 100;

export class KomodoHub {
  /**
   * @param {object} options
   * @param {object} options.gladys GladysIntegration (or the SDK's fake Gladys)
   * @param {object} options.store persistence (src/store.js)
   * @param {typeof fetch} [options.fetch] HTTP seam (tests)
   * @param {boolean} [options.timers] periodic timers (off in tests)
   * @param {object} [options.timings] HUB_TIMINGS overrides
   * @param {object} [options.clientTimings] client TIMINGS overrides
   * @param {(ms: number) => Promise<void>} [options.sleep] client seam (tests)
   * @param {() => number} [options.now]
   */
  constructor({ gladys, store, fetch, timers = true, timings, clientTimings, sleep, now }) {
    this.gladys = gladys;
    this.store = store;
    this.fetch = fetch;
    this.timersEnabled = timers;
    this.timings = { ...HUB_TIMINGS, ...timings };
    this.clientTimings = clientTimings;
    this.sleep = sleep;
    this.now = now ?? (() => Date.now());
    this.config = null;
    this.client = null;
    this.watcher = new Watcher();
    this.resetRead();
    this.transports = new Map();
    this.connection = null;
    this.discovered = null;
    this.pollTimer = null;
    this.retryTimer = null;
    this.polling = null;
    this.stopped = false;
    this.generation = 0;
    // Failures that repeat at every read: one line, then one when they heal.
    this.issues = createIssueLog(logger);
  }

  resetRead() {
    /** @type {object|null} the last snapshot read (src/komodo/model.js) */
    this.snapshot = null;
    this.error = null;
    this.readAt = 0;
    this.lastSuccessAt = 0;
    // Successful reads so far: tells whether a read went through.
    this.successes = 0;
  }

  // --- Lifecycle -------------------------------------------------------------

  async start(config) {
    const saved = await this.store.load();
    // A state saved for another Komodo would announce all of this one.
    this.watcher = new Watcher(saved.url === config.url ? saved : { url: config.url });
    this.watcher.url = config.url;
    await this.reconfigure(config);
  }

  /** Save the state of the watcher when it changed. */
  save() {
    const data = this.watcher.saved;
    const key = JSON.stringify(data);
    if (key !== this.savedKey) {
      this.savedKey = key;
      this.store.save(data);
    }
  }

  /** Gladys reconnected (it restarted): send everything again. */
  async resync(config) {
    this.gladys.forgetPublishedStates?.();
    this.transports.clear();
    this.connection = null;
    this.discovered = null;
    await this.reconfigure(config);
  }

  async reconfigure(config) {
    const target = (c) => (c ? `${c.url}\n${c.apiKey}\n${c.apiSecret}` : null);
    if (target(config) !== target(this.config)) {
      if (this.config && config.url !== this.config.url) {
        // Another Komodo: its states are recorded at the first read, not
        // announced as transitions.
        this.watcher = new Watcher({ url: config.url });
        this.save();
      }
      // A read in progress belongs to the previous configuration: ignored.
      this.generation += 1;
      this.polling = null;
      clearTimeout(this.retryTimer);
      this.resetRead();
      this.client =
        config.url && config.apiKey && config.apiSecret
          ? new KomodoClient({
              url: config.url,
              apiKey: config.apiKey,
              apiSecret: config.apiSecret,
              fetch: this.fetch,
              timings: this.clientTimings,
              sleep: this.sleep,
              now: this.now,
            })
          : null;
    }
    if (this.config?.language !== config.language) {
      this.discovered = null;
    }
    const controlChanged = this.config && this.config.allowControl !== config.allowControl;
    this.config = config;
    try {
      await this.pollNow({ publish: true });
    } finally {
      // Even after an unexpected failure: the readings must go on.
      this.schedulePoll();
    }
    if (controlChanged) {
      this.gladys.requestWidgetRefresh(WIDGET_KEY);
    }
  }

  async stop() {
    this.stopped = true;
    clearTimeout(this.pollTimer);
    clearTimeout(this.retryTimer);
    await this.store.flush();
  }

  schedulePoll() {
    clearTimeout(this.pollTimer);
    if (!this.timersEnabled || this.stopped || !this.client) {
      return;
    }
    this.pollTimer = setTimeout(async () => {
      try {
        await this.pollNow();
        this.issues.ok('poll', 'Polling works again');
      } catch (err) {
        this.issues.fail('poll', 'error', 'Poll failed', err);
      }
      this.schedulePoll();
    }, this.config.pollIntervalMs);
  }

  scheduleRetry() {
    clearTimeout(this.retryTimer);
    if (!this.timersEnabled || this.stopped) {
      return;
    }
    this.retryTimer = setTimeout(() => {
      this.pollNow()
        .then(() => this.issues.ok('retry', 'Retry works again'))
        .catch((err) => this.issues.fail('retry', 'error', 'Retry failed', err));
    }, this.timings.retryMs);
    this.retryTimer.unref?.();
  }

  // --- Reading -------------------------------------------------------------------

  /** Read Komodo and publish what changed. */
  async pollNow({ publish = false, fresh = false } = {}) {
    const widgetChanged = await this.poll({ fresh });
    await this.publishDevices({ force: publish });
    await this.publishStates();
    await this.publishTransports();
    await this.publishConnectionStatus();
    if (widgetChanged) {
      this.gladys.requestWidgetRefresh(WIDGET_KEY);
    }
  }

  /** Read Komodo again when the last read is older than `freshMs`. */
  async refreshIfStale() {
    if (this.now() - this.readAt >= this.timings.freshMs) {
      await this.pollNow();
    }
  }

  /**
   * One read of Komodo. Concurrent calls share it, except a `fresh` one: it
   * waits for the read in flight (started before an operation, it may show
   * the old state) and makes a new one.
   * @returns {Promise<boolean>} whether the widget should be refreshed now
   */
  async poll({ fresh = false } = {}) {
    if (!this.client) {
      return false;
    }
    if (fresh) {
      while (this.polling) {
        await this.polling.catch(() => {});
      }
    }
    if (!this.polling) {
      const generation = this.generation;
      const polling = this.read(generation).finally(() => {
        if (this.polling === polling) {
          this.polling = null;
        }
      });
      this.polling = polling;
    }
    return this.polling;
  }

  async read(generation) {
    let raw;
    try {
      raw = await this.client.snapshot();
    } catch (err) {
      if (!(err instanceof KomodoError)) {
        throw err;
      }
      return generation === this.generation ? this.applyFailure(err) : false;
    }
    return generation === this.generation ? this.applySuccess(raw) : false;
  }

  /** A fingerprint of what the widget shows: refreshed when it changes. */
  widgetKey(snapshot) {
    return JSON.stringify([
      snapshot.servers.map((s) => [s.id, s.name, s.online]),
      snapshot.stacks.map((s) => [s.id, s.name, s.state]),
      snapshot.alerts.length,
    ]);
  }

  async applySuccess(raw) {
    const now = this.now();
    const snapshot = parseSnapshot(raw);
    const widgetChanged =
      this.error !== null ||
      !this.snapshot ||
      this.widgetKey(this.snapshot) !== this.widgetKey(snapshot);
    if (this.error) {
      logger.info('Komodo answers again');
    }
    if (this.snapshot?.version !== snapshot.version) {
      logger.info(
        `${hostOf(this.config.url)}: Komodo ${snapshot.version}, ${snapshot.servers.length} servers, ${snapshot.stacks.length} stacks`,
      );
    }
    this.snapshot = snapshot;
    this.error = null;
    this.readAt = now;
    clearTimeout(this.retryTimer);

    // The read before this one: an execution since then explains a change.
    // After a restart, the last time the stack was saved (hourly at most):
    // a wider window errs toward silence.
    const lastRead = this.lastSuccessAt;
    this.lastSuccessAt = now;
    this.successes += 1;
    const found = this.watcher.apply(snapshot, now);
    for (const { stack, previous, seenAt } of found.failed) {
      if (await this.operatedInKomodo(stack, lastRead || seenAt || now)) {
        logger.debug(`${stack.name}: ${previous} -> ${stack.state}, by an execution in Komodo`);
        continue;
      }
      logger.debug(`${stack.name}: ${previous} -> ${stack.state}`);
      const fired = await this.fireEvent(TRIGGERS.STACK_FAILED, {
        stack: stackDeviceId(this.gladys, stack.id),
        stack_name: stack.name,
        state: stack.state,
        server_name: stack.serverName,
      });
      if (!fired) {
        this.watcher.retryStack(stack, previous);
      }
    }
    for (const { alert, previousLevel } of found.alerts) {
      logger.debug(`Alert: ${alert.type} ${alert.level} ${alert.name}`);
      const fired = await this.fireEvent(TRIGGERS.NEW_ALERT, {
        alert_type: alert.type,
        level: alert.level,
        target_name: alert.name,
        description: alertSummary(alert, this.config.language),
      });
      if (!fired) {
        this.watcher.retryAlert(alert, previousLevel);
      }
    }
    this.save();
    return widgetChanged;
  }

  async applyFailure(err) {
    const wasError = this.error?.kind;
    this.error = { kind: err.kind, message: err.message };
    this.readAt = this.now();
    const line = `Komodo: ${err.message}${err.cause ? ` (${err.cause})` : ''}`;
    if (wasError !== err.kind) {
      logger.warn(line);
    } else {
      logger.debug(line);
    }
    // Only silence is retried soon: a refused key would only spend the
    // attempts Komodo allows before it blocks this address.
    if (err.kind === ERROR_KINDS.UNREACHABLE && wasError !== err.kind) {
      this.scheduleRetry();
    }
    return wasError !== err.kind;
  }

  /**
   * Whether an execution ran on the stack in Komodo since `since` (a stop
   * from its interface, a procedure, a schedule): then not a failure. When
   * Komodo cannot say (a key without the permission…), the change counts as
   * a failure.
   */
  async operatedInKomodo(stack, since) {
    try {
      return await this.client.operatedSince(stack.id, since - this.timings.executionMarginMs);
    } catch (err) {
      if (!(err instanceof KomodoError)) {
        throw err;
      }
      this.issues.fail('updates', 'warn', `Cannot read the Updates of Komodo: ${err.message}`);
      return false;
    }
  }

  /** @returns {Promise<boolean>} whether Gladys accepted the event */
  async fireEvent(key, data) {
    try {
      await this.gladys.publishSceneEvent(key, data);
      this.issues.ok('scene', 'Scene events accepted again');
      return true;
    } catch (err) {
      this.issues.fail('scene', 'warn', `Scene event ${key} refused: ${err.message}`);
      return false;
    }
  }

  // --- Devices -----------------------------------------------------------------

  /** Every device the last snapshot proposes, with its item. */
  items() {
    const { snapshot } = this;
    if (!snapshot) {
      return [];
    }
    return [
      ...snapshot.servers.map((server) => ({
        type: DEVICE_TYPES.SERVER,
        id: server.id,
        name: server.name,
        item: server,
      })),
      ...snapshot.stacks.map((stack) => ({
        type: DEVICE_TYPES.STACK,
        id: stack.id,
        name: stack.name,
        item: stack,
      })),
    ];
  }

  discoveredDevices() {
    return this.items().map((entry) =>
      buildDevice(this.gladys, { ...entry, language: this.config.language }),
    );
  }

  /** Publish the Discovery list when it changed (a stack created, removed…). */
  async publishDevices({ force = false } = {}) {
    if (!this.snapshot && !force) {
      return;
    }
    const devices = this.discoveredDevices();
    const key = JSON.stringify(devices);
    if (!force && key === this.discovered) {
      return;
    }
    try {
      await this.gladys.publishDiscoveredDevices(devices);
      this.discovered = key;
      this.issues.ok('discovery', 'Discovered devices accepted again');
    } catch (err) {
      this.issues.fail('discovery', 'warn', `Discovered devices refused: ${err.message}`);
    }
  }

  /** "Search" in the Discovery tab: read Komodo, publish the list again. */
  async rediscover() {
    await this.pollNow({ publish: true });
  }

  /** The devices of this integration the user added, with their parsed identity. */
  createdDevices() {
    const devices = [];
    for (const device of this.gladys.devices ?? []) {
      const parsed = parseDeviceId(this.gladys, device.external_id);
      if (parsed) {
        devices.push({ device, ...parsed });
      }
    }
    return devices;
  }

  /** The item a device stands for in the last snapshot, null when gone. */
  itemFor(type, id) {
    return this.items().find((entry) => entry.type === type && entry.id === id)?.item ?? null;
  }

  /** The user added (or updated) a device: Gladys dropped the states sent before. */
  async onDeviceCreated(device) {
    if (!parseDeviceId(this.gladys, device.external_id)) {
      return;
    }
    // The SDK forgot the states of this device: they go again.
    this.transports.delete(device.external_id);
    await this.publishStates();
    await this.publishTransports();
    this.gladys.requestWidgetRefresh(WIDGET_KEY);
  }

  onDeviceDeleted(device) {
    if (typeof device?.external_id === 'string') {
      this.transports.delete(device.external_id);
    }
    this.gladys.requestWidgetRefresh(WIDGET_KEY);
  }

  // --- Publishing to Gladys ----------------------------------------------------------

  /** The states of the added devices, the changed ones (deduplicated by the SDK). */
  async publishStates() {
    // Komodo silent: nothing new to say, the badge says it (publishTransports).
    if (!this.snapshot || this.error) {
      return;
    }
    const states = [];
    for (const { type, id } of this.createdDevices()) {
      const values = featureValues(type, this.itemFor(type, id), this.config.language);
      const ids = deviceIds(this.gladys, type, id);
      for (const [featureKey, value] of Object.entries(values)) {
        if (value === null) {
          continue;
        }
        const externalId = ids.feature(featureKey);
        states.push(
          typeof value === 'string'
            ? { device_feature_external_id: externalId, text: value }
            : { device_feature_external_id: externalId, state: value },
        );
      }
    }
    if (states.length === 0) {
      return;
    }
    try {
      await this.gladys.publishChangedStates(states, { heartbeat: this.timings.heartbeatMs });
      this.issues.ok('states', 'States accepted again');
    } catch (err) {
      this.issues.fail('states', 'warn', `States refused: ${err.message}`);
    }
  }

  /** The badge of the added devices: "local", or "unreachable". */
  async publishTransports() {
    if (this.readAt === 0) {
      return;
    }
    const entries = [];
    for (const { device, type, id } of this.createdDevices()) {
      const item = this.error === null ? this.itemFor(type, id) : null;
      // Gone from Komodo, or a stack whose server Komodo cannot reach.
      const reachable =
        item !== null && !(type === DEVICE_TYPES.STACK && item.state === STACK_STATES.UNKNOWN);
      const transport = reachable ? DEVICE_TRANSPORTS.LOCAL : DEVICE_TRANSPORTS.UNREACHABLE;
      if (this.transports.get(device.external_id) !== transport) {
        entries.push({ external_id: device.external_id, transport });
      }
    }
    for (let at = 0; at < entries.length; at += MAX_TRANSPORTS_PER_REQUEST) {
      const batch = entries.slice(at, at + MAX_TRANSPORTS_PER_REQUEST);
      try {
        await this.gladys.publishTransports(batch);
        for (const entry of batch) {
          this.transports.set(entry.external_id, entry.transport);
        }
        this.issues.ok('transports', 'Transports accepted again');
      } catch (err) {
        this.issues.fail('transports', 'warn', `Transports refused: ${err.message}`);
      }
    }
  }

  /** What the configuration lacks, as a multi-language message; null when complete. */
  configProblem() {
    const config = this.config;
    if (config?.problems.length) {
      return allLanguages((language) =>
        config.problems.map((problem) => pick(CONNECTION_TEXT[problem], language)).join('\n'),
      );
    }
    if (!config?.url) {
      return CONNECTION_TEXT.noUrl;
    }
    return null;
  }

  /** The status under the integration name. */
  connectionStatus() {
    const problem = this.configProblem();
    if (problem) {
      return { connected: false, message: problem };
    }
    if (this.error) {
      return {
        connected: false,
        message: allLanguages((language) => errorText(this.error, language)),
      };
    }
    return { connected: true };
  }

  async publishConnectionStatus() {
    const status = this.connectionStatus();
    const key = JSON.stringify(status);
    if (key === this.connection) {
      return;
    }
    try {
      await this.gladys.setConnectionStatus(status.connected, status.message);
      this.connection = key;
      this.issues.ok('connection', 'Connection status accepted again');
    } catch (err) {
      this.issues.fail('connection', 'warn', `Connection status refused: ${err.message}`);
    }
  }

  // --- Views and operations -------------------------------------------------------

  /** What the widget shows. */
  view() {
    return {
      online: this.error === null && this.snapshot !== null,
      error: this.error,
      snapshot: this.snapshot,
      totals: this.snapshot ? totals(this.snapshot) : null,
      allowControl: this.config?.allowControl === true,
    };
  }

  /** The name given in Gladys to a device, `fallback` when it was not added. */
  gladysName(externalId, fallback) {
    const device = (this.gladys.devices ?? []).find((entry) => entry.external_id === externalId);
    return typeof device?.name === 'string' && device.name.trim() ? device.name : fallback;
  }

  /** "Test the connection": read Komodo now and say what was found. */
  async testConnection() {
    await this.pollNow({ publish: true });
    const problem = this.configProblem();
    if (problem) {
      throw new ActionFailure(problem);
    }
    if (this.error) {
      throw new ActionFailure(
        allLanguages((language) => labelled('Komodo', errorText(this.error, language), language)),
      );
    }
    const { snapshot } = this;
    const count = totals(snapshot);
    return allLanguages((language) => {
      const text = REPORT_TEXT[language];
      return labelled(
        'Komodo',
        [
          `${text.ok} (${snapshot.version})`,
          text.servers(count.serversOnline, count.servers),
          text.stacks(count.stacksRunning, count.stacks),
          text.alerts(count.alerts),
        ].join(', '),
        language,
      );
    });
  }

  /**
   * The stack a device external id (the `source: "devices"` selects) or a
   * stack name stands for, in a fresh read.
   */
  async resolveStack(target) {
    if (!this.client) {
      throw new ActionFailure(ACTION_TEXT.notConfigured);
    }
    if (!this.config.allowControl) {
      throw new ActionFailure(ACTION_TEXT.controlDisabled);
    }
    if (typeof target !== 'string' || !target.trim()) {
      throw new ActionFailure(ACTION_TEXT.noStack);
    }
    await this.refreshIfStale();
    if (this.error || !this.snapshot) {
      throw new ActionFailure(
        allLanguages((language) =>
          labelled(
            pick(ACTION_TEXT.unreadable, language),
            errorText(this.error, language),
            language,
          ),
        ),
      );
    }
    const parsed = parseDeviceId(this.gladys, target.trim());
    const stack = parsed
      ? parsed.type === DEVICE_TYPES.STACK && this.snapshot.stacks.find((s) => s.id === parsed.id)
      : this.snapshot.stacks.find((s) => s.name === target.trim());
    if (!stack) {
      throw new ActionFailure(ACTION_TEXT.unknownStack);
    }
    return stack;
  }

  /**
   * Deploy, start, stop or restart a stack, follow it until Komodo completes
   * it, then read Komodo again so that the devices, the widget and the
   * outputs show the new state.
   * @param {string} target a device external id or a stack name
   * @param {string} operation an OPERATIONS value
   * @returns {Promise<{ name: string, state: string, complete: boolean, message: object }>}
   */
  async operate(target, operation) {
    const started = this.now();
    const stack = await this.resolveStack(target);
    const display = this.gladysName(stackDeviceId(this.gladys, stack.id), stack.name);
    this.watcher.expect(stack.id, this.now());
    const deadline = started + this.timings.operationBudgetMs - this.timings.freshMs;
    let result;
    try {
      result = await this.client.execute(stack.id, operation, deadline);
    } catch (err) {
      if (!(err instanceof KomodoError)) {
        this.watcher.done(stack.id, this.now());
        throw err;
      }
      logger.warn(
        `${operation} ${stack.name} failed: ${err.message}${err.cause ? ` (${err.cause})` : ''}`,
      );
      // What Komodo did before failing shows on the devices and the widget.
      await this.readBack(stack, started);
      const stage = err.kind === ERROR_KINDS.FAILED && err.cause ? ` (${err.cause})` : '';
      throw new ActionFailure(
        allLanguages((language) =>
          labelled(
            display,
            `${OPERATION_TEXT[language].failed}, ${errorText(err, language)}${stage}`,
            language,
          ),
        ),
      );
    }
    logger.info(`${operation} ${stack.name}${result.complete ? '' : ' (still running)'}`);
    // Still running in Komodo: its end stays expected (until expectedForMs).
    const now = result.complete ? await this.readBack(stack, started) : null;
    return {
      name: stack.name,
      state: now?.state ?? STACK_STATES.UNKNOWN,
      complete: result.complete,
      message: allLanguages((language) =>
        labelled(
          display,
          result.complete ? OPERATION_TEXT[language][operation] : OPERATION_TEXT[language].pending,
          language,
        ),
      ),
    };
  }

  /**
   * Read Komodo after an operation (when the budget allows) and end its
   * expectation once the new state is read; an expectation not read back
   * expires on its own.
   * @returns {Promise<object|null>} the stack read back, null when not read
   */
  async readBack(stack, started) {
    const before = this.successes;
    const left = this.timings.operationBudgetMs - (this.now() - started);
    if (left > this.timings.freshMs) {
      // Never beyond the budget: the read goes on, the answer does not wait.
      let timer;
      await Promise.race([
        this.pollNow({ fresh: true }).catch((err) =>
          logger.debug(`Read after an operation failed: ${err.message}`),
        ),
        new Promise((resolve) => {
          timer = setTimeout(resolve, left);
          timer.unref?.();
        }),
      ]);
      clearTimeout(timer);
    }
    const read = this.error === null && this.successes > before;
    if (!read) {
      return null;
    }
    this.watcher.done(stack.id, this.now());
    return this.snapshot?.stacks.find((s) => s.id === stack.id) ?? null;
  }
}
