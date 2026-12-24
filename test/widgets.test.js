// -----------------------------------------------------------------------------
// The `overview` widget: valid content in the core vocabulary in every
// language, the problems first, the buttons of the chosen stack (only once
// stack control is allowed), and the actions behind them.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { WIDGET_KEY } from '../src/hub.js';
import { baseConfig, createDevices, createWorld, stackId } from './helpers/world.js';

async function world(t, options) {
  const result = await createWorld(options);
  t.after(() => result.app.stop());
  return result;
}

const content = async (w, settings = {}, language = 'en') => {
  const ack = await w.fake.widgetGet(WIDGET_KEY, { settings, language });
  assert.equal(ack.success, true, JSON.stringify(ack.error));
  assert.deepEqual(validateWidgetContent(ack.data.content), []);
  return ack.data.content;
};

test('valid in every language, within the budget of the core', async (t) => {
  const w = await world(t);
  for (const language of ['en', 'fr', 'de', 'es']) {
    const c = await content(w, { stack: stackId(w.gladys, 'media') }, language);
    assert.equal(c.components.length, 8);
    assert.ok(c.components.filter((x) => x.type === 'text').length <= 2);
    assert.equal(c.components.filter((x) => x.type === 'button').length, 4);
  }
});

test('the tiles, then the stacks with the problems first', async (t) => {
  const w = await world(t);
  w.komodo.setStackState('worker', 'stopped');
  await w.hub.pollNow();
  const c = await content(w);
  const [servers, stacks, alerts, status] = c.components;
  assert.equal(servers.value, '1/1');
  assert.equal(stacks.value, '1/3');
  assert.equal(stacks.color, 'danger');
  assert.equal(alerts.value, 2);
  assert.deepEqual(
    status.items.map((item) => [item.label, item.value, item.color]),
    [
      ['sick', 'Unhealthy', 'danger'],
      ['worker', 'Stopped', 'neutral'],
      ['media', 'Running', 'success'],
    ],
  );
  // No button without a chosen stack: only Refresh.
  assert.deepEqual(
    c.components.filter((x) => x.type === 'button').map((x) => x.action.key),
    ['refresh'],
  );
});

test('once stacks are added, only they are listed, under their Gladys name', async (t) => {
  const w = await world(t);
  await createDevices(w, (d) => d.name === 'media');
  const media = w.fake.devices.find((d) => d.name === 'media');
  await w.fake.deviceUpdated({ ...media, name: 'Jellyfin' });
  const c = await content(w);
  const status = c.components.find((x) => x.type === 'status');
  assert.deepEqual(
    status.items.map((item) => item.label),
    ['Jellyfin'],
  );
});

test('the chosen stack gets Redeploy, Stop and Restart, confirmed, and they act', async (t) => {
  const w = await world(t);
  const stack = stackId(w.gladys, 'worker');
  let c = await content(w, { stack });
  let buttons = c.components.filter((x) => x.type === 'button');
  assert.deepEqual(
    buttons.map((b) => [b.label, b.action.key, b.action.confirm === true]),
    [
      ['Redeploy', 'deploy', true],
      ['Stop', 'stop', true],
      ['Restart', 'restart', true],
      ['Refresh', 'refresh', false],
    ],
  );
  const stop = await w.fake.widgetAction(WIDGET_KEY, 'stop', buttons[1].action.params, {
    settings: { stack },
  });
  assert.equal(stop.success, true, JSON.stringify(stop.error));
  assert.equal(stop.data.message.en, 'worker: stopped');
  c = await content(w, { stack });
  buttons = c.components.filter((x) => x.type === 'button');
  assert.deepEqual(
    buttons.map((b) => b.action.key),
    ['deploy', 'start', 'refresh'],
  );
  // Never deployed: only Redeploy.
  w.komodo.setStackState('worker', 'down');
  await w.hub.pollNow();
  c = await content(w, { stack });
  assert.deepEqual(
    c.components.filter((x) => x.type === 'button').map((b) => b.action.key),
    ['deploy', 'refresh'],
  );

  w.komodo.failExecutions = true;
  const failed = await w.fake.widgetAction(WIDGET_KEY, 'start', { stack }, {});
  assert.equal(failed.success, false);
  assert.match(failed.error.fr, /échec/);
  const refresh = await w.fake.widgetAction(WIDGET_KEY, 'refresh', {}, {});
  assert.equal(refresh.success, true);
});

test('without stack control, no stack button', async (t) => {
  const w = await world(t, { config: baseConfig({ allow_control: false }) });
  const c = await content(w, { stack: stackId(w.gladys, 'worker') });
  assert.deepEqual(
    c.components.filter((x) => x.type === 'button').map((x) => x.action.key),
    ['refresh'],
  );
});

test('every block can be hidden', async (t) => {
  const w = await world(t);
  const c = await content(w, {
    stack: stackId(w.gladys, 'media'),
    show_list: false,
    show_buttons: false,
    show_refresh: false,
  });
  assert.deepEqual(
    c.components.map((x) => x.type),
    ['value', 'value', 'value'],
  );
});

test('not configured, or Komodo silent: said in words', async (t) => {
  const empty = await world(t, { config: {} });
  assert.match((await content(empty)).components[0].text, /Enter the address/);
  const w = await world(t);
  w.komodo.failure = 'down';
  await w.hub.pollNow();
  const c = await content(w, {}, 'fr');
  assert.equal(c.components[1].text, 'Komodo : Komodo Core ne répond pas');
});

test('Refresh fails in red when Komodo does not answer, or for an unknown key', async (t) => {
  const w = await world(t);
  w.komodo.failure = 'down';
  const ack = await w.fake.widgetAction(WIDGET_KEY, 'refresh', {}, {});
  assert.equal(ack.success, false);
  assert.equal(ack.error.fr, 'Komodo : Komodo Core ne répond pas');
  const unknown = await w.fake.widgetAction(WIDGET_KEY, 'dance', {}, {});
  assert.equal(unknown.success, false);
  assert.ok(unknown.error.de);
  const empty = await world(t, { config: {} });
  const none = await empty.fake.widgetAction(WIDGET_KEY, 'refresh', {}, {});
  assert.equal(none.success, false);
});
