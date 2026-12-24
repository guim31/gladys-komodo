// -----------------------------------------------------------------------------
// The hub against the SDK's fake Gladys and the fake Komodo (real answers of
// Komodo 2.4.0): discovery, states, the actions, stack control and its
// option, the scene triggers, the persistence under /data, the logs and the
// own timer.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { GladysApiError } from '@gladysassistant/integration-sdk';
import { TRIGGERS } from '../src/hub.js';
import {
  FakeKomodo,
  IDS,
  baseConfig,
  createClock,
  createDevices,
  createWorld,
  serverId,
  stackId,
} from './helpers/world.js';

async function world(t, options = {}) {
  const result = await createWorld({ clock: createClock(), ...options });
  t.after(() => result.app.stop());
  return result;
}

const stackFeature = (w, name, key) => `${stackId(w.gladys, name)}:${key}`;
const serverFeature = (w, key) => `${serverId(w.gladys)}:${key}`;
const events = (w, key) => w.fake.sceneEvents.filter((event) => event.key === key);

/** The lines written at `LOG_LEVEL=info` from now on. */
function captureLogs(t) {
  const previous = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = 'info';
  const lines = [];
  for (const stream of ['log', 'error']) {
    t.mock.method(console, stream, (...args) => lines.push(args.join(' ')));
  }
  t.after(() => {
    process.env.LOG_LEVEL = previous;
  });
  return lines;
}

test('discovery proposes the servers and the stacks, nothing created on its own', async (t) => {
  const w = await world(t);
  const devices = w.fake.discoveredDevices;
  assert.deepEqual(
    devices.map((d) => [d.name, d.model]),
    [
      ['Local', 'Komodo server'],
      ['media', 'Komodo stack'],
      ['sick', 'Komodo stack'],
      ['worker', 'Komodo stack'],
    ],
  );
  for (const device of devices) {
    assert.equal(device.should_poll, false);
    assert.equal(device.poll_frequency, undefined);
    assert.ok(device.features.every((f) => f.read_only === true));
  }
  assert.equal(devices[0].external_id, serverId(w.gladys));
  assert.equal(w.fake.states.length, 0, 'no state before a device is added');
  assert.deepEqual(w.fake.connectionStatus, { connected: true });
});

test('adding the devices publishes their states; a change is published once', async (t) => {
  const w = await world(t);
  await createDevices(w);
  assert.equal(w.fake.lastState(serverFeature(w, 'online')), 1);
  assert.equal(w.fake.lastState(serverFeature(w, 'cpu')), 28.6);
  assert.equal(w.fake.lastState(serverFeature(w, 'memory')), 55.6);
  assert.equal(w.fake.lastState(serverFeature(w, 'disk')), 96.2);
  assert.equal(w.fake.lastState(stackFeature(w, 'media', 'state')), 'Running');
  assert.equal(w.fake.lastState(stackFeature(w, 'media', 'running')), 1);
  assert.equal(w.fake.lastState(stackFeature(w, 'media', 'update_available')), 0);
  assert.equal(w.fake.lastState(stackFeature(w, 'sick', 'state')), 'Unhealthy');
  assert.equal(w.fake.lastState(stackFeature(w, 'sick', 'running')), 0);
  assert.ok(w.fake.widgetRefreshes.length > 0);

  const before = w.fake.states.length;
  await w.hub.pollNow();
  assert.equal(w.fake.states.length, before, 'nothing changed, nothing published');

  w.komodo.stack('media').info.services[0].update_available = true;
  await w.hub.pollNow();
  assert.equal(w.fake.lastState(stackFeature(w, 'media', 'update_available')), 1);
  assert.equal(w.fake.states.length, before + 1);
});

test('the feature names and the state follow the language of the configuration', async (t) => {
  const w = await world(t, { config: baseConfig({ language: 'fr' }) });
  await createDevices(w);
  const media = w.fake.discoveredDevices.find((d) => d.name === 'media');
  assert.deepEqual(
    media.features.map((f) => f.name),
    ['État', 'En marche', 'Mise à jour disponible'],
  );
  assert.equal(w.fake.lastState(stackFeature(w, 'worker', 'state')), 'En marche');
});

test('a server Komodo cannot reach: offline, its stacks marked unreachable', async (t) => {
  const w = await world(t);
  await createDevices(w);
  w.komodo.setServerState('NotOk');
  await w.hub.pollNow();
  assert.equal(w.fake.lastState(serverFeature(w, 'online')), 0);
  assert.equal(w.fake.lastState(stackFeature(w, 'media', 'state')), 'Unknown');
  // Running stays at its last known value, and no trigger fires.
  assert.equal(w.fake.lastState(stackFeature(w, 'media', 'running')), 1);
  assert.deepEqual(
    w.fake.sceneEvents.filter((e) => e.key === TRIGGERS.STACK_FAILED),
    [],
  );
  const transports = Object.fromEntries(
    w.fake.transports.map((entry) => [entry.device_external_id, entry.transport]),
  );
  assert.equal(transports[stackId(w.gladys, 'media')], 'unreachable');
  assert.equal(transports[serverId(w.gladys)], 'local');
});

test('test the connection: green with what was found, red with the reason', async (t) => {
  const w = await world(t);
  let ack = await w.fake.action('test_connection', {});
  assert.equal(ack.success, true);
  assert.equal(
    ack.data.message.fr,
    'Komodo : connecté (2.4.0), serveurs en ligne : 1/1, stacks en marche : 2/3, alertes ouvertes : 2',
  );

  await w.fake.configUpdated({ ...baseConfig(), api_secret: 'S_wrong' });
  ack = await w.fake.action('test_connection', {});
  assert.equal(ack.success, false);
  assert.equal(ack.error.fr, "Komodo : clé d'API ou secret refusé");
  assert.equal(w.fake.connectionStatus.connected, false);
  assert.deepEqual(w.fake.connectionStatus.message, {
    en: 'API key or secret refused',
    fr: "clé d'API ou secret refusé",
    de: 'API-Schlüssel oder Secret abgelehnt',
    es: 'clave de API o secreto rechazado',
  });

  w.komodo.failure = 'down';
  await w.fake.configUpdated(baseConfig());
  ack = await w.fake.action('test_connection', {});
  assert.equal(ack.error.en, 'Komodo: Komodo Core does not answer');
});

test('without address or key, the actions fail and the status says what to do', async (t) => {
  const w = await world(t, { config: { language: 'en' } });
  assert.equal(w.fake.connectionStatus.connected, false);
  assert.equal(
    w.fake.connectionStatus.message.en,
    'Enter the address of Komodo Core in the configuration.',
  );
  let ack = await w.fake.action('test_connection', {});
  assert.equal(ack.success, false);
  ack = await w.fake.sceneAction('stop_stack', { stack: stackId(w.gladys, 'worker') });
  assert.equal(ack.success, false);
  assert.equal(ack.error.fr, "L'intégration n'est pas encore configurée.");

  await w.fake.configUpdated({ url: '192.0.2.30', language: 'en' });
  assert.match(w.fake.connectionStatus.message.en, /API key and its secret/);
  assert.equal(w.komodo.calls.length, 0, 'nothing sent without a key');
});

test('stack control is off by default: the scene actions refuse in red', async (t) => {
  const w = await world(t, { config: baseConfig({ allow_control: undefined }) });
  const ack = await w.fake.sceneAction('stop_stack', { stack: stackId(w.gladys, 'worker') });
  assert.equal(ack.success, false);
  assert.match(ack.error.en, /Allow stack control/);
  assert.ok(!w.komodo.calls.some((c) => c.path.startsWith('/execute')));
});

test('scene actions: the stack and its state read back, no trigger fired', async (t) => {
  const w = await world(t);
  await createDevices(w);
  const worker = stackId(w.gladys, 'worker');
  let ack = await w.fake.sceneAction('stop_stack', { stack: worker });
  assert.equal(ack.success, true, JSON.stringify(ack.error));
  assert.deepEqual(ack.data.outputs, { stack_name: 'worker', state: 'stopped' });
  assert.equal(w.fake.lastState(stackFeature(w, 'worker', 'running')), 0);
  ack = await w.fake.sceneAction('start_stack', { stack: worker });
  assert.deepEqual(ack.data.outputs, { stack_name: 'worker', state: 'running' });
  ack = await w.fake.sceneAction('restart_stack', { stack: worker });
  assert.equal(ack.success, true);
  ack = await w.fake.sceneAction('deploy_stack', { stack: worker });
  assert.equal(ack.success, true);
  assert.deepEqual(
    w.komodo.calls.filter((c) => c.path.startsWith('/execute')).map((c) => c.path),
    ['/execute/StopStack', '/execute/StartStack', '/execute/RestartStack', '/execute/DeployStack'],
  );
  w.clock.advance(30_000);
  await w.hub.pollNow();
  assert.deepEqual(events(w, TRIGGERS.STACK_FAILED), []);
});

test('scene actions fail in red with the reason', async (t) => {
  const w = await world(t);
  const worker = stackId(w.gladys, 'worker');
  w.komodo.failExecutions = true;
  let ack = await w.fake.sceneAction('deploy_stack', { stack: worker });
  assert.equal(ack.success, false);
  assert.equal(
    ack.error.fr,
    'worker : échec, Komodo signale un échec, voir ses mises à jour (Compose Up)',
  );
  w.komodo.failExecutions = false;
  w.komodo.executeStatus = 403;
  ack = await w.fake.sceneAction('stop_stack', { stack: worker });
  assert.equal(ack.error.en, 'worker: failed, the user of the API key lacks the permission');
  w.komodo.executeStatus = null;
  ack = await w.fake.sceneAction('stop_stack', { stack: serverId(w.gladys) });
  assert.equal(ack.error.en, 'This stack no longer exists in Komodo.');
  w.komodo.stacks = w.komodo.stacks.filter((s) => s.name !== 'worker');
  w.clock.advance(60_000);
  ack = await w.fake.sceneAction('stop_stack', { stack: worker });
  assert.equal(ack.error.en, 'This stack no longer exists in Komodo.');
  w.komodo.failure = 'down';
  w.clock.advance(60_000);
  ack = await w.fake.sceneAction('stop_stack', { stack: stackId(w.gladys, 'media') });
  assert.equal(ack.error.en, 'Komodo cannot be read right now: Komodo Core does not answer');
});

test('a stack failing fires "stack failed" once; a stop by hand after running too', async (t) => {
  const w = await world(t);
  w.komodo.setStackState('media', 'unhealthy');
  await w.hub.pollNow();
  await w.hub.pollNow();
  w.komodo.setStackState('worker', 'stopped');
  await w.hub.pollNow();
  // Already unhealthy at the first read: not a transition.
  w.komodo.setStackState('sick', 'dead');
  await w.hub.pollNow();
  assert.deepEqual(
    events(w, TRIGGERS.STACK_FAILED).map((e) => e.data),
    [
      {
        stack: stackId(w.gladys, 'media'),
        stack_name: 'media',
        state: 'unhealthy',
        server_name: 'Local',
      },
      {
        stack: stackId(w.gladys, 'worker'),
        stack_name: 'worker',
        state: 'stopped',
        server_name: 'Local',
      },
    ],
  );
  // Recovered, then failing again: announced again.
  w.komodo.setStackState('media', 'running');
  await w.hub.pollNow();
  w.komodo.setStackState('media', 'restarting');
  await w.hub.pollNow();
  assert.equal(events(w, TRIGGERS.STACK_FAILED).length, 3);
});

test('an alert Komodo records already resolved is announced too', async (t) => {
  const w = await world(t);
  w.clock.advance(10_000);
  w.komodo.recordAlert('StackStateChange', 'media');
  await w.hub.pollNow();
  await w.hub.pollNow();
  assert.deepEqual(
    events(w, TRIGGERS.NEW_ALERT).map((e) => e.data.description),
    ['Stack state changed: media'],
  );
});

test('the state change alert of an operation asked by Gladys is not announced', async (t) => {
  const w = await world(t);
  const ack = await w.fake.sceneAction('stop_stack', { stack: stackId(w.gladys, 'worker') });
  assert.equal(ack.success, true);
  // Komodo records it at its next alert tick, after the read back.
  w.clock.advance(20_000);
  w.komodo.recordAlert('StackStateChange', 'worker');
  await w.hub.pollNow();
  assert.deepEqual(events(w, TRIGGERS.NEW_ALERT), []);
  // Later, a change of its own is announced again.
  w.clock.advance(10 * 60_000);
  w.komodo.recordAlert('StackStateChange', 'worker');
  await w.hub.pollNow();
  assert.equal(events(w, TRIGGERS.NEW_ALERT).length, 1);
});

test('a stop made in Komodo while the integration was down is not a failure', async (t) => {
  const first = await world(t);
  await first.app.stop();
  first.clock.advance(5 * 60_000);
  first.komodo.recordExecution('StopStack', 'worker');
  first.komodo.setStackState('worker', 'stopped');
  first.clock.advance(5 * 60_000);
  const second = await world(t, {
    komodo: first.komodo,
    dataDir: first.dataDir,
    clock: first.clock,
  });
  await second.hub.pollNow();
  assert.deepEqual(events(second, TRIGGERS.STACK_FAILED), []);
});

test('an open alert rising to critical is announced again', async (t) => {
  const w = await world(t);
  w.komodo.openAlert('ServerCpu', 'Local', 'WARNING');
  await w.hub.pollNow();
  w.komodo.alerts[0].level = 'CRITICAL';
  w.komodo.alerts[0].data.data.percentage = 99.4;
  await w.hub.pollNow();
  await w.hub.pollNow();
  assert.deepEqual(
    events(w, TRIGGERS.NEW_ALERT).map((e) => [e.data.level, e.data.description]),
    [
      ['WARNING', 'High CPU usage: Local'],
      ['CRITICAL', 'High CPU usage: Local (99 %)'],
    ],
  );
});

test('a stop or restart made in Komodo itself is not a failure', async (t) => {
  const w = await world(t);
  w.clock.advance(30_000);
  w.komodo.recordExecution('StopStack', 'worker');
  w.komodo.setStackState('worker', 'stopped');
  await w.hub.pollNow();
  assert.deepEqual(events(w, TRIGGERS.STACK_FAILED), []);
  // A crash an hour later is one.
  w.komodo.setStackState('worker', 'running');
  w.clock.advance(3600_000);
  await w.hub.pollNow();
  w.clock.advance(30_000);
  w.komodo.setStackState('worker', 'stopped');
  await w.hub.pollNow();
  assert.equal(events(w, TRIGGERS.STACK_FAILED).length, 1);
});

test('a stack created after the first read and already failing is announced', async (t) => {
  const w = await world(t);
  w.komodo.stacks.push({
    ...structuredClone(w.komodo.stack('worker')),
    id: '6b2cde77f6f4d5537789dfff',
    name: 'newcomer',
  });
  w.komodo.setStackState('newcomer', 'unhealthy');
  await w.hub.pollNow();
  assert.deepEqual(
    events(w, TRIGGERS.STACK_FAILED).map((e) => e.data.stack_name),
    ['newcomer'],
  );
});

test('a stop whose read back fails never fires a trigger later', async (t) => {
  const w = await world(t);
  const fetch = w.komodo.fetch;
  let failReads = false;
  w.hub.client.fetch = async (url, options) => {
    if (url.endsWith('/execute/StopStack')) {
      const response = await fetch(url, options);
      failReads = true;
      return response;
    }
    if (failReads && url.endsWith('/read/GetVersion')) {
      failReads = false;
      throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } });
    }
    return fetch(url, options);
  };
  const ack = await w.fake.sceneAction('stop_stack', { stack: stackId(w.gladys, 'worker') });
  assert.equal(ack.success, true);
  assert.deepEqual(ack.data.outputs, { stack_name: 'worker', state: 'unknown' });
  w.clock.advance(30_000);
  w.komodo.history = [];
  await w.hub.pollNow();
  assert.deepEqual(events(w, TRIGGERS.STACK_FAILED), []);
});

test('a state saved for another Komodo is not reused', async (t) => {
  const first = await world(t);
  await first.app.stop();
  const other = new FakeKomodo();
  other.setStackState('media', 'dead');
  other.openAlert('ServerMem', 'Local');
  const second = await world(t, {
    komodo: other,
    dataDir: first.dataDir,
    config: baseConfig({ url: 'http://192.0.2.31:9120' }),
  });
  await second.hub.pollNow();
  assert.deepEqual(second.fake.sceneEvents, []);
});

test('a new Komodo alert fires "new alert" once, with a summary', async (t) => {
  const w = await world(t, { config: baseConfig({ language: 'fr' }) });
  assert.deepEqual(events(w, TRIGGERS.NEW_ALERT), [], 'the alerts open at start are known');
  w.komodo.openAlert('ServerCpu', 'Local', 'WARNING');
  await w.hub.pollNow();
  await w.hub.pollNow();
  w.komodo.openAlert('SwarmUnhealthy', 'swarm-1', 'CRITICAL');
  await w.hub.pollNow();
  assert.deepEqual(
    events(w, TRIGGERS.NEW_ALERT).map((e) => e.data),
    [
      {
        alert_type: 'ServerCpu',
        level: 'WARNING',
        target_name: 'Local',
        description: 'Processeur très sollicité : Local',
      },
      {
        alert_type: 'SwarmUnhealthy',
        level: 'CRITICAL',
        target_name: 'swarm-1',
        description: 'SwarmUnhealthy : swarm-1',
      },
    ],
  );
});

test('the first read only records; a restart of the integration announces nothing twice', async (t) => {
  const first = await world(t);
  first.komodo.setStackState('media', 'unhealthy');
  first.komodo.openAlert('ServerMem', 'Local');
  await first.hub.pollNow();
  assert.equal(first.fake.sceneEvents.length, 2);
  await first.app.stop();

  const second = await world(t, { komodo: first.komodo, dataDir: first.dataDir });
  await second.hub.pollNow();
  assert.deepEqual(second.fake.sceneEvents, []);
  second.komodo.setStackState('worker', 'dead');
  await second.hub.pollNow();
  assert.equal(events(second, TRIGGERS.STACK_FAILED).length, 1);
});

test('an event Gladys refused is announced at the next read', async (t) => {
  const w = await world(t);
  const publish = w.gladys.publishSceneEvent.bind(w.gladys);
  let refuse = true;
  w.gladys.publishSceneEvent = async (...args) => {
    if (refuse) {
      throw new GladysApiError('refused', { status: 503 });
    }
    return publish(...args);
  };
  w.komodo.setStackState('media', 'unhealthy');
  w.komodo.openAlert('ServerDisk', 'Local');
  await w.hub.pollNow();
  assert.deepEqual(w.fake.sceneEvents, []);
  refuse = false;
  await w.hub.pollNow();
  assert.deepEqual(w.fake.sceneEvents.map((e) => e.key).sort(), [
    TRIGGERS.NEW_ALERT,
    TRIGGERS.STACK_FAILED,
  ]);
});

test('Komodo silent: devices marked unreachable, values kept, then back', async (t) => {
  const w = await world(t);
  await createDevices(w);
  const before = w.fake.states.length;
  w.komodo.failure = 'down';
  await w.hub.pollNow();
  assert.equal(w.fake.states.length, before, 'no value invented');
  assert.ok(
    w.fake.transports.filter((e) => e.transport === 'unreachable').length >= 4,
    JSON.stringify(w.fake.transports),
  );
  assert.equal(w.fake.connectionStatus.connected, false);
  w.komodo.failure = null;
  await w.hub.pollNow();
  assert.deepEqual(w.fake.connectionStatus, { connected: true });
  assert.equal(w.fake.transports.at(-1).transport, 'local');
});

test('another Komodo starts afresh, without announcing its states', async (t) => {
  const w = await world(t);
  const other = new FakeKomodo();
  other.setStackState('media', 'dead');
  w.hub.fetch = other.fetch;
  await w.fake.configUpdated(baseConfig({ url: 'http://192.0.2.31:9120' }));
  assert.ok(other.calls.length > 0);
  assert.deepEqual(w.fake.sceneEvents, []);
});

test('a normal cycle writes nothing at the info level; an outage two lines', async (t) => {
  const w = await world(t);
  await createDevices(w);
  const lines = captureLogs(t);
  w.komodo.setStackState('media', 'unhealthy');
  w.komodo.openAlert('ServerCpu', 'Local');
  for (let read = 0; read < 4; read += 1) {
    w.clock.advance(31_000);
    await w.hub.pollNow();
  }
  await w.hub.rediscover();
  assert.ok(w.fake.sceneEvents.length >= 2);
  assert.deepEqual(lines, []);

  w.komodo.failure = 'down';
  for (let read = 0; read < 4; read += 1) {
    await w.hub.pollNow();
  }
  w.komodo.failure = null;
  await w.hub.pollNow();
  assert.equal(lines.length, 2, lines.join('\n'));
  assert.match(lines[0], /ECONNREFUSED/);
  assert.match(lines[1], /answers again/);
  assert.ok(!lines.join('\n').includes('S_testsecret'));
});

test('a refused key is not retried before the next interval', async (t) => {
  const w = await world(t, {
    timers: true,
    config: baseConfig({ api_secret: 'S_wrong' }),
    timings: { retryMs: 5 },
  });
  const calls = w.komodo.calls.length;
  await sleep(50);
  assert.equal(w.komodo.calls.length, calls);
});

test('the container reads Komodo on its own timer, without any poll from Gladys', async (t) => {
  const komodo = new FakeKomodo();
  const w = await world(t, { komodo, timers: true, config: baseConfig({ poll_interval: '15' }) });
  await createDevices(w);
  const reads = () => komodo.calls.filter((c) => c.path === '/read/ListStacks').length;
  const before = reads();
  // Shorten the wait: the interval is read from the config at each schedule.
  w.hub.config.pollIntervalMs = 20;
  w.hub.schedulePoll();
  komodo.setStackState('worker', 'stopped');
  await sleep(120);
  assert.ok(reads() > before, 'read again by the timer');
  assert.equal(w.fake.lastState(stackFeature(w, 'worker', 'running')), 0);
});

test('a stop asked while a read is in flight never fires a trigger', async (t) => {
  const w = await world(t);
  const fetch = w.komodo.fetch;
  let releaseStop;
  const stopHeld = new Promise((resolve) => {
    releaseStop = resolve;
  });
  let stopDone;
  const stopAnswered = new Promise((resolve) => {
    stopDone = resolve;
  });
  let holdList = false;
  w.hub.client.fetch = async (url, options = {}) => {
    if (url.endsWith('/execute/StopStack')) {
      await stopHeld;
      const response = await fetch(url, options);
      stopDone();
      return response;
    }
    if (holdList && url.endsWith('/read/ListStacks')) {
      // This read saw the stack running: its answer arrives after the stop.
      holdList = false;
      const response = await fetch(url, options);
      await stopAnswered;
      return response;
    }
    return fetch(url, options);
  };
  const action = w.fake.sceneAction('stop_stack', { stack: stackId(w.gladys, 'worker') });
  await sleep(10);
  holdList = true;
  const timerRead = w.hub.pollNow();
  await sleep(10);
  releaseStop();
  const ack = await action;
  await timerRead;
  assert.deepEqual(ack.data.outputs, { stack_name: 'worker', state: 'stopped' });
  w.clock.advance(30_000);
  await w.hub.pollNow();
  assert.deepEqual(events(w, TRIGGERS.STACK_FAILED), []);
  assert.equal(IDS.worker, w.komodo.stack('worker').id);
});
