// -----------------------------------------------------------------------------
// Integration configuration: defaults (they mirror the `default` values of the
// manifest `config_schema`, see test/manifest.test.js) and normalization, so
// the rest of the code never deals with strings, blanks or `undefined`.
//
// One Komodo Core: its address, an API key and its secret (created on the
// profile page of Komodo), the interval of the reads, whether Gladys may
// deploy, start, stop and restart stacks, and the language of the texts sent
// by the container.
// -----------------------------------------------------------------------------

export const LANGUAGES = ['en', 'fr', 'de', 'es'];

// The port of Komodo Core in its compose files.
export const DEFAULT_PORT = 9120;

// Refresh intervals offered in the configuration, in seconds.
export const POLL_INTERVALS = ['15', '30', '60', '120', '300'];

export const DEFAULT_CONFIG = {
  url: '',
  api_key: '',
  api_secret: '',
  poll_interval: '30',
  allow_control: false,
  language: 'fr',
};

/**
 * Parse the address typed by the user: a bare host or IP (`192.0.2.10`, HTTP
 * and port 9120 added), `host:port`, or a full `http(s)://` URL (a reverse
 * proxy with TLS, a path kept). Credentials in the address are refused: they
 * would end up in the logs and the messages.
 * @param {unknown} raw
 * @returns {string|null} `http(s)://host[:port][/path]`, null when unusable
 */
export function parseUrl(raw) {
  if (typeof raw !== 'string') {
    return null;
  }
  const text = raw.trim();
  if (!text) {
    return null;
  }
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text);
  let url;
  try {
    url = new URL(hasScheme ? text : `http://${text}`);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname) {
    return null;
  }
  if (url.username || url.password || url.search || url.hash) {
    return null;
  }
  if (url.hostname === '0.0.0.0') {
    return null;
  }
  if (!hasScheme && !url.port) {
    url.port = String(DEFAULT_PORT);
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

/** Host part shown in the logs (no scheme). */
export const hostOf = (url) => url.replace(/^https?:\/\//, '');

const isTrue = (value) => value === true || value === 'true' || value === 1 || value === '1';

/**
 * @param {Record<string, unknown>} raw the configuration returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const text = (key) => (typeof source[key] === 'string' ? source[key].trim() : '');
  const pick = (key, list) => {
    const value = source[key] === undefined || source[key] === null ? '' : String(source[key]);
    return list.includes(value) ? value : DEFAULT_CONFIG[key];
  };

  const problems = [];
  const typedUrl = text('url');
  const url = parseUrl(typedUrl);
  if (typedUrl && !url) {
    problems.push('invalidUrl');
  }
  const apiKey = text('api_key');
  const apiSecret = text('api_secret');
  if (url && (!apiKey || !apiSecret)) {
    problems.push('noKey');
  }

  return {
    url,
    apiKey,
    apiSecret,
    problems,
    pollIntervalMs: Number(pick('poll_interval', POLL_INTERVALS)) * 1000,
    allowControl: isTrue(source.allow_control),
    language: LANGUAGES.includes(source.language) ? source.language : DEFAULT_CONFIG.language,
  };
}
