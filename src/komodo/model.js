// -----------------------------------------------------------------------------
// The answers of Komodo Core turned into the few values the integration uses
// (src/komodo/client.js `snapshot`). Shapes checked on Komodo 2.4.0 (the
// fixtures of test/fixtures/komodo).
// -----------------------------------------------------------------------------

import { oid } from './client.js';

// `ServerListItemInfo.state`.
export const SERVER_STATES = Object.freeze({
  OK: 'Ok',
  NOT_OK: 'NotOk',
  DISABLED: 'Disabled',
});

// `StackListItemInfo.state`, lower case in the API.
export const STACK_STATES = Object.freeze({
  DEPLOYING: 'deploying',
  RUNNING: 'running',
  PAUSED: 'paused',
  STOPPED: 'stopped',
  CREATED: 'created',
  RESTARTING: 'restarting',
  DEAD: 'dead',
  REMOVING: 'removing',
  UNHEALTHY: 'unhealthy',
  DOWN: 'down',
  UNKNOWN: 'unknown',
});

// The states that are a problem by themselves: a healthcheck failing or the
// containers in a mix of states, dead containers, a restart loop.
export const FAILED_STATES = new Set([
  STACK_STATES.UNHEALTHY,
  STACK_STATES.DEAD,
  STACK_STATES.RESTARTING,
]);

// `SeverityLevel`.
export const LEVELS = Object.freeze({ OK: 'OK', WARNING: 'WARNING', CRITICAL: 'CRITICAL' });

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const percent = (used, total) =>
  Number.isFinite(used) && Number.isFinite(total) && total > 0
    ? Math.min(100, Math.max(0, Math.round((used / total) * 1000) / 10))
    : null;
const round1 = (value) =>
  Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value * 10) / 10)) : null;
const text = (value) => (typeof value === 'string' ? value : '');

export function parseServer(item) {
  const info = item?.info ?? {};
  const stats = info.stats && typeof info.stats === 'object' ? info.stats : null;
  const state = Object.values(SERVER_STATES).includes(info.state)
    ? info.state
    : SERVER_STATES.NOT_OK;
  const online = state === SERVER_STATES.OK;
  return {
    id: item.id,
    name: text(item.name) || item.id,
    state,
    online,
    cpu: online && stats ? round1(stats.cpu_perc) : null,
    memory: online && stats ? percent(stats.mem_used_gb, stats.mem_total_gb) : null,
    disk: online && stats ? percent(stats.disk_used_gb, stats.disk_total_gb) : null,
    version: text(info.version),
  };
}

export function parseStack(item) {
  const info = item?.info ?? {};
  const state = Object.values(STACK_STATES).includes(info.state)
    ? info.state
    : STACK_STATES.UNKNOWN;
  const services = Array.isArray(info.services) ? info.services : [];
  return {
    id: item.id,
    name: text(item.name) || item.id,
    state,
    serverId: text(info.server_id),
    serverName: text(info.server_name) || text(info.swarm_name),
    services: services.length,
    updateAvailable: services.some((service) => service?.update_available === true),
  };
}

export function parseAlert(item) {
  const id = oid(item?._id);
  const data = item?.data ?? {};
  const details = data.data && typeof data.data === 'object' ? data.data : {};
  // The figure behind a server alert: "95 %", "/ 92 %".
  const used = Number.isFinite(details.percentage)
    ? details.percentage
    : percent(details.used_gb, details.total_gb);
  const figure = Number.isFinite(used) ? `${Math.round(used)} %` : '';
  return {
    id,
    figure: typeof details.path === 'string' && figure ? `${details.path} ${figure}` : figure,
    ts: Number.isFinite(item?.ts) ? item.ts : 0,
    level: Object.values(LEVELS).includes(item?.level) ? item.level : LEVELS.WARNING,
    type: text(data.type) || 'None',
    targetType: text(item?.target?.type),
    targetId: text(item?.target?.id),
    name: text(details.name),
    details,
  };
}

/** The raw snapshot of the client, normalized; template resources left out. */
export function parseSnapshot(raw) {
  const usable = (item) => item && typeof item === 'object' && !item.template && ID.test(item.id);
  return {
    version: raw.version,
    servers: raw.servers
      .filter(usable)
      .map(parseServer)
      .sort((a, b) => a.name.localeCompare(b.name)),
    stacks: raw.stacks
      .filter(usable)
      .map(parseStack)
      .sort((a, b) => a.name.localeCompare(b.name)),
    alerts: raw.alerts
      .map(parseAlert)
      .filter((alert) => alert.id)
      .sort((a, b) => a.ts - b.ts),
    recent: (raw.recent ?? [])
      .map(parseAlert)
      .filter((alert) => alert.id)
      .sort((a, b) => a.ts - b.ts),
  };
}

/** The counts the widget and the connection report show. */
export function totals(snapshot) {
  const servers = snapshot.servers.filter((s) => s.state !== SERVER_STATES.DISABLED);
  return {
    serversOnline: servers.filter((s) => s.online).length,
    servers: servers.length,
    stacksRunning: snapshot.stacks.filter((s) => s.state === STACK_STATES.RUNNING).length,
    stacks: snapshot.stacks.length,
    stacksFailed: snapshot.stacks.filter((s) => FAILED_STATES.has(s.state)).length,
    alerts: snapshot.alerts.length,
  };
}
