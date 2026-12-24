// -----------------------------------------------------------------------------
// The Gladys devices of a Komodo Core, proposed in the Discovery tab: the user
// adds the ones to follow, nothing is created on their behalf.
//
//   - one device per server: online (Komodo reaches its Periphery), CPU,
//     memory and disk usage in percent (Komodo's own stats, every disk
//     combined);
//   - one device per stack: its state as Komodo words it (running, stopped,
//     unhealthy…), running, and an update available for one of its images
//     (when Komodo polls for updates).
//
// Identity: the id Komodo gives the resource (a database id), kept for its
// whole life, whatever its name. A stack deleted and created again in Komodo
// is a new stack, and a new device.
//
// Usage percentages are `level-sensor/liquid-level-percent` (a fill level, the
// couple the Glances, Netdata and Beszel integrations use), which gives the
// gauge a 0-100 range.
//
// Published with should_poll: false: the hub reads Komodo on its own timer
// (src/hub.js), at the interval chosen in the configuration.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES as CATEGORY,
  DEVICE_FEATURE_TYPES as TYPE,
  DEVICE_FEATURE_UNITS as UNIT,
} from '@gladysassistant/integration-sdk';
import { STACK_STATES } from './komodo/model.js';
import { pick, STATE_TEXT } from './texts.js';

export const DEVICE_TYPES = Object.freeze({
  SERVER: 'server',
  STACK: 'stack',
});

// Suffixes of the feature external ids: permanent once published.
export const FEATURE_KEYS = Object.freeze({
  ONLINE: 'online',
  CPU: 'cpu',
  MEMORY: 'memory',
  DISK: 'disk',
  STATE: 'state',
  RUNNING: 'running',
  UPDATE: 'update_available',
});

const K = FEATURE_KEYS;

// Feature names, in the language chosen in the configuration (Gladys does not
// tell a device integration the user's language). Frozen at creation in Gladys.
export const NAMES = {
  en: {
    [K.ONLINE]: 'Online',
    [K.CPU]: 'CPU',
    [K.MEMORY]: 'Memory',
    [K.DISK]: 'Disk',
    [K.STATE]: 'State',
    [K.RUNNING]: 'Running',
    [K.UPDATE]: 'Update available',
  },
  fr: {
    [K.ONLINE]: 'En ligne',
    [K.CPU]: 'Processeur',
    [K.MEMORY]: 'Mémoire',
    [K.DISK]: 'Disque',
    [K.STATE]: 'État',
    [K.RUNNING]: 'En marche',
    [K.UPDATE]: 'Mise à jour disponible',
  },
  de: {
    [K.ONLINE]: 'Online',
    [K.CPU]: 'Prozessor',
    [K.MEMORY]: 'Arbeitsspeicher',
    [K.DISK]: 'Festplatte',
    [K.STATE]: 'Zustand',
    [K.RUNNING]: 'Läuft',
    [K.UPDATE]: 'Update verfügbar',
  },
  es: {
    [K.ONLINE]: 'En línea',
    [K.CPU]: 'Procesador',
    [K.MEMORY]: 'Memoria',
    [K.DISK]: 'Disco',
    [K.STATE]: 'Estado',
    [K.RUNNING]: 'En marcha',
    [K.UPDATE]: 'Actualización disponible',
  },
};

export const MODELS = {
  [DEVICE_TYPES.SERVER]: 'Komodo server',
  [DEVICE_TYPES.STACK]: 'Komodo stack',
};

const ID = /^[A-Za-z0-9_-]{1,64}$/;

/** External ids of a device. */
export const deviceIds = (gladys, type, id) => gladys.externalIds(type, id);

/** The device external id of a stack. */
export const stackDeviceId = (gladys, id) => deviceIds(gladys, DEVICE_TYPES.STACK, id).device;

/**
 * The type and Komodo id of a device external id, null when not ours.
 * @returns {{ type: string, id: string }|null}
 */
export function parseDeviceId(gladys, externalId) {
  if (typeof externalId !== 'string') {
    return null;
  }
  for (const type of Object.values(DEVICE_TYPES)) {
    const prefix = gladys.externalIds(type, '').device;
    if (externalId.startsWith(prefix)) {
      const id = externalId.slice(prefix.length);
      return ID.test(id) ? { type, id } : null;
    }
  }
  return null;
}

const binary = (key) => ({
  key,
  category: CATEGORY.INPUT,
  type: TYPE.SENSOR.BINARY,
  read_only: true,
  has_feedback: false,
  min: 0,
  max: 1,
});
const percent = (key) => ({
  key,
  category: CATEGORY.LEVEL_SENSOR,
  type: TYPE.LEVEL_SENSOR.LIQUID_LEVEL_PERCENT,
  unit: UNIT.PERCENT,
  read_only: true,
  has_feedback: false,
  min: 0,
  max: 100,
});

/** The features of a device type. */
export function featureDefinitions(type) {
  if (type === DEVICE_TYPES.SERVER) {
    return [binary(K.ONLINE), percent(K.CPU), percent(K.MEMORY), percent(K.DISK)];
  }
  return [
    {
      key: K.STATE,
      category: CATEGORY.TEXT,
      type: TYPE.TEXT.TEXT,
      read_only: true,
      has_feedback: false,
      min: 0,
      max: 0,
    },
    binary(K.RUNNING),
    binary(K.UPDATE),
  ];
}

/**
 * A device of the Discovery tab.
 * @param {object} gladys
 * @param {object} entry
 * @param {string} entry.type a DEVICE_TYPES value
 * @param {string} entry.id the Komodo id
 * @param {string} entry.name the device name proposed
 * @param {string} entry.language feature-name language
 */
export function buildDevice(gladys, { type, id, name, language }) {
  const ids = deviceIds(gladys, type, id);
  const names = NAMES[language] ?? NAMES.en;
  return {
    name,
    external_id: ids.device,
    model: MODELS[type],
    should_poll: false,
    features: featureDefinitions(type).map(({ key, ...definition }) => ({
      name: names[key],
      external_id: ids.feature(key),
      ...definition,
    })),
  };
}

const bit = (value) => (value ? 1 : 0);

/**
 * The values of a device, `null` when unknown (not sent).
 * @param {string} type
 * @param {object|null} item the server or stack (src/komodo/model.js), null when gone
 * @param {string} language of the state text
 * @returns {Record<string, number|string|null>} by feature key
 */
export function featureValues(type, item, language) {
  if (type === DEVICE_TYPES.SERVER) {
    if (!item) {
      // Deleted from Komodo.
      return { [K.ONLINE]: 0 };
    }
    return {
      [K.ONLINE]: bit(item.online),
      [K.CPU]: item.cpu,
      [K.MEMORY]: item.memory,
      [K.DISK]: item.disk,
    };
  }
  if (!item) {
    return { [K.RUNNING]: 0 };
  }
  return {
    [K.STATE]: pick(STATE_TEXT[item.state] ?? STATE_TEXT[STACK_STATES.UNKNOWN], language),
    // Unknown while its server is unreachable: not sent.
    [K.RUNNING]:
      item.state === STACK_STATES.UNKNOWN ? null : bit(item.state === STACK_STATES.RUNNING),
    [K.UPDATE]: item.state === STACK_STATES.UNKNOWN ? null : bit(item.updateAvailable),
  };
}
