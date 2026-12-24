// -----------------------------------------------------------------------------
// A complete test world: the SDK's fake Gladys, a fake Komodo Core, a
// temporary /data and a manual clock, with the integration wired on top
// through registerHandlers. No timer runs unless `timers` is set: the tests
// read Komodo with `world.hub.pollNow()`.
// -----------------------------------------------------------------------------

import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { stackDeviceId, deviceIds } from '../../src/devices.js';
import { Store } from '../../src/store.js';
import { API_KEY, API_SECRET, API_URL, FakeKomodo, IDS } from './fakeKomodo.js';

// The integration logs every change; keep the test output readable.
process.env.LOG_LEVEL ??= 'silent';

// One minute after the fixtures were captured.
export const FIXTURE_TIME = Date.parse('2026-12-24T08:58:30Z');

/** A manual clock, shared by the hub and the tests. */
export function createClock(start = FIXTURE_TIME) {
  const clock = {
    time: start,
    now: () => clock.time,
    advance(ms) {
      clock.time += ms;
    },
  };
  return clock;
}

export const baseConfig = (extra = {}) => ({
  url: API_URL,
  api_key: API_KEY,
  api_secret: API_SECRET,
  allow_control: true,
  language: 'en',
  ...extra,
});

export async function createWorld({
  clock = createClock(),
  komodo = new FakeKomodo(),
  config = baseConfig(),
  devices = [],
  connect = true,
  dataDir = mkdtempSync(join(tmpdir(), 'gladys-komodo-')),
  timings = {},
  timers = false,
  sleep = async () => {},
} = {}) {
  komodo.now = clock.now;
  const gladys = createFakeGladys({ config, devices });
  const app = registerHandlers(gladys, {
    store: new Store(dataDir),
    fetch: komodo.fetch,
    sleep,
    timers,
    timings,
    now: clock.now,
  });
  if (connect) {
    await gladys.connect();
    await app.ready;
  }
  return { gladys, fake: gladys.fake, komodo, app, hub: app.hub, clock, dataDir };
}

export const serverId = (gladys) => deviceIds(gladys, 'server', IDS.server).device;
export const stackId = (gladys, name) => stackDeviceId(gladys, IDS[name]);

/** Add discovered devices in Gladys, as the user would (all by default). */
export async function createDevices(world, filter = () => true) {
  for (const device of world.fake.discoveredDevices.filter(filter)) {
    await world.fake.deviceCreated(device);
  }
}

export { API_KEY, API_SECRET, API_URL, FakeKomodo, IDS };
