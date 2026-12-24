// -----------------------------------------------------------------------------
// The Komodo client against the real answers of Komodo 2.4.0: the snapshot,
// the errors sorted by kind, and the executions followed to their end.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ERROR_KINDS, KomodoClient, KomodoError, OPERATIONS } from '../src/komodo/client.js';
import { parseSnapshot, totals } from '../src/komodo/model.js';
import { API_KEY, API_SECRET, API_URL, FakeKomodo, IDS, fixture } from './helpers/fakeKomodo.js';

const client = (komodo, extra = {}) =>
  new KomodoClient({
    url: API_URL,
    apiKey: API_KEY,
    apiSecret: API_SECRET,
    fetch: komodo.fetch,
    sleep: async () => {},
    ...extra,
  });

const kindOf = async (promise) => {
  try {
    await promise;
  } catch (err) {
    assert.ok(err instanceof KomodoError, err);
    return err.kind;
  }
  return null;
};

test('reads servers, stacks and open alerts with the key in the headers', async () => {
  const komodo = new FakeKomodo();
  const raw = await client(komodo).snapshot();
  const call = komodo.calls.find((c) => c.path === '/read/ListAlerts');
  assert.deepEqual(call.params, { query: { resolved: false } });
  assert.equal(call.headers['x-api-key'], API_KEY);
  assert.equal(call.headers['x-api-secret'], API_SECRET);

  const snapshot = parseSnapshot(raw);
  assert.equal(snapshot.version, '2.4.0');
  assert.deepEqual(snapshot.servers, [
    {
      id: IDS.server,
      name: 'Local',
      state: 'Ok',
      online: true,
      cpu: 28.6,
      memory: 55.6,
      disk: 96.2,
      version: '2.4.0',
    },
  ]);
  assert.deepEqual(
    snapshot.stacks.map((s) => [s.name, s.state, s.services, s.updateAvailable, s.serverName]),
    [
      ['media', 'running', 2, false, 'Local'],
      ['sick', 'unhealthy', 1, false, 'Local'],
      ['worker', 'running', 1, false, 'Local'],
    ],
  );
  assert.deepEqual(
    snapshot.alerts.map((a) => [a.type, a.level, a.name]),
    [
      ['ServerDisk', 'CRITICAL', 'Local'],
      ['StackUnhealthy', 'CRITICAL', 'sick'],
    ],
  );
  assert.deepEqual(totals(snapshot), {
    serversOnline: 1,
    servers: 1,
    stacksRunning: 2,
    stacks: 3,
    stacksFailed: 1,
    alerts: 2,
  });
});

test('a server Komodo cannot reach: no stats, its stacks unknown', () => {
  const snapshot = parseSnapshot({
    version: '2.4.0',
    servers: fixture('servers-unreachable'),
    stacks: fixture('stacks-unreachable'),
    alerts: [],
  });
  assert.equal(snapshot.servers[0].state, 'NotOk');
  assert.equal(snapshot.servers[0].online, false);
  assert.equal(snapshot.servers[0].cpu, null);
  assert.deepEqual(
    snapshot.stacks.map((s) => s.state),
    ['unknown', 'unknown', 'unknown'],
  );
});

test('errors are sorted by kind', async () => {
  const komodo = new FakeKomodo();
  assert.equal(await kindOf(client(komodo, { apiSecret: 'S_wrong' }).snapshot()), ERROR_KINDS.AUTH);
  komodo.failure = 'down';
  assert.equal(await kindOf(client(komodo).snapshot()), ERROR_KINDS.UNREACHABLE);
  komodo.failure = 'html';
  assert.equal(await kindOf(client(komodo).snapshot()), ERROR_KINDS.NOT_KOMODO);
  komodo.failure = null;
  komodo.status = 429;
  assert.equal(await kindOf(client(komodo).snapshot()), ERROR_KINDS.RATE_LIMITED);
  komodo.status = 500;
  assert.equal(await kindOf(client(komodo).snapshot()), ERROR_KINDS.HTTP);
  komodo.status = null;
  komodo.executeStatus = 403;
  assert.equal(
    await kindOf(client(komodo).execute(IDS.worker, OPERATIONS.STOP)),
    ERROR_KINDS.FORBIDDEN,
  );
  komodo.executeStatus = null;
  assert.equal(
    await kindOf(client(komodo).execute('nope', OPERATIONS.STOP)),
    ERROR_KINDS.NOT_FOUND,
  );
  // A redirect (a login page in front of Komodo) is not followed.
  const redirect = async () => new Response(null, { status: 302 });
  assert.equal(await kindOf(client({ fetch: redirect }).snapshot()), ERROR_KINDS.NOT_KOMODO);
});

test('an execution is followed until Komodo completes it', async () => {
  const komodo = new FakeKomodo();
  komodo.inProgressReads = 2;
  const result = await client(komodo).execute(IDS.worker, OPERATIONS.STOP);
  assert.equal(result.complete, true);
  assert.equal(result.update.status, 'Complete');
  assert.deepEqual(
    komodo.calls.map((c) => c.path),
    ['/execute/StopStack', '/read/GetUpdate', '/read/GetUpdate', '/read/GetUpdate'],
  );
  assert.deepEqual(komodo.calls[0].params, { stack: IDS.worker });

  komodo.failExecutions = true;
  await assert.rejects(client(komodo).execute(IDS.worker, OPERATIONS.DEPLOY), (err) => {
    assert.equal(err.kind, ERROR_KINDS.FAILED);
    assert.equal(err.cause, 'Compose Up');
    return true;
  });
  await assert.rejects(client(komodo).execute(IDS.worker, 'destroy'), TypeError);
});

test('an execution still running after the wait is left to Komodo', async () => {
  const komodo = new FakeKomodo();
  komodo.inProgressReads = Infinity;
  let time = 0;
  const result = await client(komodo, {
    now: () => time,
    sleep: async (ms) => {
      time += ms;
    },
  }).execute(IDS.media, OPERATIONS.DEPLOY);
  assert.equal(result.complete, false);
  // 100 s of 1.5 s waits.
  assert.equal(komodo.calls.filter((c) => c.path === '/read/GetUpdate').length, 67);
});
