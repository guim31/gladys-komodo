// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`, Gladys 5.1+): `overview`.
//
// The use case: a glance at the wall tablet tells whether the homelab is
// fine — servers online, stacks running, open alerts of Komodo — and which
// stacks are in trouble, the problems first. Once "Allow stack control" is on,
// a stack chosen in the settings gets Redeploy, Start or Stop, and Restart
// buttons (the update of the evening, the media server that hangs).
//
// The names are the ones given in Gladys when the device was added, the
// Komodo names otherwise. The list, the buttons and Refresh can be hidden.
//
// Budget (8 components, 2 texts, 4 buttons): three tiles, one status list of
// ten rows at most, four buttons at most (Redeploy, Stop and Restart or Start,
// Refresh).
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { DEVICE_TYPES, parseDeviceId, stackDeviceId } from './devices.js';
import { WIDGET_KEY } from './hub.js';
import { OPERATIONS } from './komodo/client.js';
import { FAILED_STATES, STACK_STATES } from './komodo/model.js';
import {
  ACTION_TEXT,
  ActionFailure,
  STATE_TEXT,
  allLanguages,
  errorText,
  labelled,
  pick,
} from './texts.js';

// Action keys of the buttons: permanent once published.
export const ACTIONS = Object.freeze({
  DEPLOY: 'deploy',
  START: 'start',
  STOP: 'stop',
  RESTART: 'restart',
  REFRESH: 'refresh',
});

export const MAX_ROWS = 10;

export const TEXT = {
  notConfigured: {
    en: 'Enter the address of Komodo Core and an API key in the configuration of the integration.',
    fr: "Saisissez l'adresse de Komodo Core et une clé d'API dans la configuration de l'intégration.",
    de: 'Gib die Adresse von Komodo Core und einen API-Schlüssel in der Konfiguration der Integration ein.',
    es: 'Introduzca la dirección de Komodo Core y una clave de API en la configuración de la integración.',
  },
  waiting: {
    en: 'Waiting for the first answer of Komodo…',
    fr: 'En attente de la première réponse de Komodo…',
    de: 'Warte auf die erste Antwort von Komodo …',
    es: 'Esperando la primera respuesta de Komodo…',
  },
  servers: {
    en: 'Servers online',
    fr: 'Serveurs en ligne',
    de: 'Server online',
    es: 'Servidores en línea',
  },
  stacks: {
    en: 'Stacks running',
    fr: 'Stacks en marche',
    de: 'Laufende Stacks',
    es: 'Stacks en marcha',
  },
  alerts: {
    en: 'Open alerts',
    fr: 'Alertes ouvertes',
    de: 'Offene Alarme',
    es: 'Alertas abiertas',
  },
  none: { en: 'No stack', fr: 'Aucune stack', de: 'Kein Stack', es: 'Ninguna stack' },
  more: { en: 'Others', fr: 'Autres', de: 'Weitere', es: 'Otras' },
  deploy: { en: 'Redeploy', fr: 'Redéployer', de: 'Neu bereitstellen', es: 'Redesplegar' },
  start: { en: 'Start', fr: 'Démarrer', de: 'Starten', es: 'Iniciar' },
  stop: { en: 'Stop', fr: 'Arrêter', de: 'Stoppen', es: 'Detener' },
  restart: { en: 'Restart', fr: 'Redémarrer', de: 'Neu starten', es: 'Reiniciar' },
  refresh: { en: 'Refresh', fr: 'Actualiser', de: 'Aktualisieren', es: 'Actualizar' },
  refreshed: {
    en: 'Komodo read again.',
    fr: 'Komodo relu.',
    de: 'Komodo neu gelesen.',
    es: 'Komodo leído de nuevo.',
  },
};

const t = (text, language) => pick(text, language);
const fit = (text, max) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);
// A boolean setting left alone is shown (settings saved before it existed too).
const shown = (settings, key) => settings?.[key] !== false && settings?.[key] !== 'false';

function message(text, language, ttl = 300) {
  return {
    ttl_seconds: ttl,
    components: [{ type: 'text', variant: 'body', text: t(text, language) }],
  };
}

// States of a stack nobody runs on purpose: stopped, never deployed…
const IDLE_STATES = new Set([
  STACK_STATES.STOPPED,
  STACK_STATES.DOWN,
  STACK_STATES.CREATED,
  STACK_STATES.PAUSED,
]);

/** Sort order: the problems first. */
function rank(stack) {
  if (FAILED_STATES.has(stack.state)) {
    return 0;
  }
  if (stack.state === STACK_STATES.UNKNOWN) {
    return 1;
  }
  return stack.state === STACK_STATES.RUNNING ? 3 : 2;
}

/** One row of the status list. */
function row(hub, stack, language) {
  const name = hub.gladysName(stackDeviceId(hub.gladys, stack.id), stack.name);
  const value = t(STATE_TEXT[stack.state], language);
  let icon = 'play-circle';
  let color = WIDGET_COLORS.SUCCESS;
  if (FAILED_STATES.has(stack.state)) {
    icon = 'alert-triangle';
    color = WIDGET_COLORS.DANGER;
  } else if (stack.state === STACK_STATES.UNKNOWN) {
    icon = 'help-circle';
    color = WIDGET_COLORS.WARNING;
  } else if (IDLE_STATES.has(stack.state)) {
    icon = 'stop-circle';
    color = WIDGET_COLORS.NEUTRAL;
  } else if (stack.state !== STACK_STATES.RUNNING) {
    icon = 'loader';
    color = WIDGET_COLORS.WARNING;
  } else if (stack.updateAvailable) {
    icon = 'download';
  }
  return { label: fit(name, 40), value: fit(value, 40), icon, color };
}

/** The rows: the added stack devices when there are some, every stack otherwise. */
export function stackRows(hub, view, language) {
  const added = new Set(
    hub
      .createdDevices()
      .filter((entry) => entry.type === DEVICE_TYPES.STACK)
      .map((entry) => entry.device.external_id),
  );
  const listed = view.snapshot.stacks
    .filter((s) => added.size === 0 || added.has(stackDeviceId(hub.gladys, s.id)))
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  const rows = listed.map((stack) => row(hub, stack, language));
  if (rows.length === 0) {
    return [
      { label: t(TEXT.none, language), value: '0', icon: 'layers', color: WIDGET_COLORS.NEUTRAL },
    ];
  }
  if (rows.length > MAX_ROWS) {
    const kept = rows.slice(0, MAX_ROWS - 1);
    kept.push({
      label: t(TEXT.more, language),
      value: `+${rows.length - kept.length}`,
      icon: 'more-horizontal',
      color: WIDGET_COLORS.NEUTRAL,
    });
    return kept;
  }
  return rows;
}

// `confirm`: Gladys asks before sending (a stop or a redeploy by a mistaken
// tap on the wall tablet would cut a service).
const button = (text, icon, key, params, confirm = false) => ({
  type: 'button',
  label: fit(text, 24),
  icon,
  style: 'secondary',
  action: confirm ? { key, params, confirm: true } : { key, params },
});

/** Redeploy, Start or Stop, and Restart, for the stack chosen in the settings. */
function stackButtons(hub, view, settings, language) {
  if (!view.allowControl || !shown(settings, 'show_buttons')) {
    return [];
  }
  const parsed = parseDeviceId(hub.gladys, settings?.stack);
  if (!parsed || parsed.type !== DEVICE_TYPES.STACK) {
    return [];
  }
  const stack = view.snapshot.stacks.find((s) => s.id === parsed.id);
  if (!stack) {
    return [];
  }
  const params = { stack: settings.stack };
  const buttons = [button(t(TEXT.deploy, language), 'upload-cloud', ACTIONS.DEPLOY, params, true)];
  if (stack.state === STACK_STATES.RUNNING || FAILED_STATES.has(stack.state)) {
    buttons.push(
      button(t(TEXT.stop, language), 'square', ACTIONS.STOP, params, true),
      button(t(TEXT.restart, language), 'rotate-cw', ACTIONS.RESTART, params, true),
    );
  } else if (IDLE_STATES.has(stack.state) && stack.state !== STACK_STATES.DOWN) {
    // A stack never deployed (down) cannot start: Redeploy deploys it.
    buttons.push(button(t(TEXT.start, language), 'play', ACTIONS.START, params));
  }
  return buttons;
}

async function get(hub, { settings = {}, language = 'en' } = {}) {
  if (!hub.client) {
    return message(TEXT.notConfigured, language);
  }
  const view = hub.view();
  const refresh = shown(settings, 'show_refresh')
    ? [button(t(TEXT.refresh, language), 'refresh-cw', ACTIONS.REFRESH, {})]
    : [];
  if (!view.online) {
    if (!view.error) {
      return message(TEXT.waiting, language, 30);
    }
    return {
      ttl_seconds: 30,
      components: [
        { type: 'text', variant: 'heading', text: 'Komodo' },
        {
          type: 'text',
          variant: 'body',
          text: labelled('Komodo', errorText(view.error, language), language),
        },
        ...refresh,
      ],
    };
  }
  const { totals } = view;
  const components = [
    {
      type: 'value',
      value: `${totals.serversOnline}/${totals.servers}`,
      label: t(TEXT.servers, language),
      icon: 'server',
      color: totals.serversOnline < totals.servers ? WIDGET_COLORS.DANGER : WIDGET_COLORS.NEUTRAL,
    },
    {
      type: 'value',
      value: `${totals.stacksRunning}/${totals.stacks}`,
      label: t(TEXT.stacks, language),
      icon: 'layers',
      color: totals.stacksFailed > 0 ? WIDGET_COLORS.DANGER : WIDGET_COLORS.NEUTRAL,
    },
    {
      type: 'value',
      value: totals.alerts,
      label: t(TEXT.alerts, language),
      icon: 'bell',
      color: totals.alerts > 0 ? WIDGET_COLORS.WARNING : WIDGET_COLORS.SUCCESS,
    },
  ];
  if (shown(settings, 'show_list')) {
    components.push({ type: 'status', items: stackRows(hub, view, language) });
  }
  return {
    ttl_seconds: 60,
    components: [...components, ...stackButtons(hub, view, settings, language), ...refresh],
  };
}

const OPERATION_OF = {
  [ACTIONS.DEPLOY]: OPERATIONS.DEPLOY,
  [ACTIONS.START]: OPERATIONS.START,
  [ACTIONS.STOP]: OPERATIONS.STOP,
  [ACTIONS.RESTART]: OPERATIONS.RESTART,
};

async function action(hub, { actionKey, params = {} }) {
  if (actionKey === ACTIONS.REFRESH) {
    if (!hub.client) {
      throw new ActionFailure(ACTION_TEXT.notConfigured);
    }
    await hub.pollNow();
    if (hub.error) {
      throw new ActionFailure(
        allLanguages((language) => labelled('Komodo', errorText(hub.error, language), language)),
      );
    }
    return { message: TEXT.refreshed };
  }
  const operation = OPERATION_OF[actionKey];
  if (!operation) {
    throw new ActionFailure(ACTION_TEXT.unknownAction);
  }
  const result = await hub.operate(params.stack, operation);
  return { message: result.message };
}

export const WIDGETS = {
  [WIDGET_KEY]: { get, action },
};
