import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, normalizeConfig, parseUrl } from '../src/config.js';

test('the address accepts what people type', () => {
  assert.equal(parseUrl('192.0.2.10'), 'http://192.0.2.10:9120');
  assert.equal(parseUrl(' 192.0.2.10:8120 '), 'http://192.0.2.10:8120');
  assert.equal(parseUrl('komodo.lan'), 'http://komodo.lan:9120');
  assert.equal(parseUrl('https://komodo.example.com/'), 'https://komodo.example.com');
  assert.equal(parseUrl('https://example.com/komodo/'), 'https://example.com/komodo');
  assert.equal(parseUrl('http://[2001:db8::1]:9120'), 'http://[2001:db8::1]:9120');
});

test('the address refuses what cannot work', () => {
  for (const bad of [
    '',
    '   ',
    null,
    42,
    'ftp://192.0.2.10',
    'http://user:pass@192.0.2.10:9120',
    'http://192.0.2.10:9120/?x=1',
    '0.0.0.0:9120',
    'http://',
  ]) {
    assert.equal(parseUrl(bad), null, String(bad));
  }
});

test('normalizeConfig applies the defaults and reports what is missing', () => {
  const empty = normalizeConfig({});
  assert.equal(empty.url, null);
  assert.deepEqual(empty.problems, []);
  assert.equal(empty.pollIntervalMs, 30_000);
  assert.equal(empty.allowControl, false);
  assert.equal(empty.language, DEFAULT_CONFIG.language);
  assert.equal(DEFAULT_CONFIG.language, 'fr');

  assert.deepEqual(normalizeConfig({ url: 'ftp://x' }).problems, ['invalidUrl']);
  assert.deepEqual(normalizeConfig({ url: '192.0.2.10' }).problems, ['noKey']);
  assert.deepEqual(normalizeConfig({ url: '192.0.2.10', api_key: 'K_a' }).problems, ['noKey']);

  const full = normalizeConfig({
    url: '192.0.2.10',
    api_key: ' K_a ',
    api_secret: 'S_b',
    poll_interval: 300,
    allow_control: 'true',
    language: 'de',
  });
  assert.deepEqual(full.problems, []);
  assert.equal(full.apiKey, 'K_a');
  assert.equal(full.pollIntervalMs, 300_000);
  assert.equal(full.allowControl, true);
  assert.equal(full.language, 'de');
  assert.equal(normalizeConfig({ poll_interval: '7', language: 'it' }).pollIntervalMs, 30_000);
  assert.equal(normalizeConfig({ allow_control: false }).allowControl, false);
});
