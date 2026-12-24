// -----------------------------------------------------------------------------
// Texts the integration sends to Gladys outside the widget (src/widgets.js):
// connection status, errors, action messages, stack states, alert summaries,
// the "Test the connection" report. Four languages, the four of the Gladys
// interface; German says "du", Spanish "usted". test/i18n.test.js checks
// every table.
// -----------------------------------------------------------------------------

import { ERROR_KINDS, OPERATIONS } from './komodo/client.js';
import { STACK_STATES } from './komodo/model.js';

export const LANGUAGE_FALLBACK = 'en';
const LANGS = ['en', 'fr', 'de', 'es'];

/** The text of a multi-language object in a language, English otherwise. */
export const pick = (text, language) => text?.[language] ?? text?.[LANGUAGE_FALLBACK] ?? '';

/** "name: text", with the French space before the colon. */
export const labelled = (name, text, language) =>
  `${name}${language === 'fr' ? ' : ' : ': '}${text}`;

/** Every language of a text built by `render(language)`. */
export const allLanguages = (render) =>
  Object.fromEntries(LANGS.map((language) => [language, render(language)]));

/**
 * A failure shown in red by Gladys: the handler throws it, its message is the
 * multi-language object (a returned value is shown in green, as a success).
 */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

export const INIT_FAILED = {
  en: 'Initialization failed, check the integration logs.',
  fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
  de: 'Initialisierung fehlgeschlagen, sieh dir die Protokolle der Integration an.',
  es: 'La inicialización ha fallado, consulte los registros de la integración.',
};

// Configuration problems (src/config.js `problems`, plus the missing address).
export const CONNECTION_TEXT = {
  noUrl: {
    en: 'Enter the address of Komodo Core in the configuration.',
    fr: "Saisissez l'adresse de Komodo Core dans la configuration.",
    de: 'Gib die Adresse von Komodo Core in der Konfiguration ein.',
    es: 'Introduzca la dirección de Komodo Core en la configuración.',
  },
  invalidUrl: {
    en: 'Address not understood, e.g. 192.168.1.20:9120 or https://komodo.example.com',
    fr: 'Adresse incomprise, ex. 192.168.1.20:9120 ou https://komodo.example.com',
    de: 'Adresse nicht verstanden, z. B. 192.168.1.20:9120 oder https://komodo.example.com',
    es: 'Dirección no válida, p. ej. 192.168.1.20:9120 o https://komodo.example.com',
  },
  noKey: {
    en: 'Enter the API key and its secret, created on your profile page in Komodo.',
    fr: "Saisissez la clé d'API et son secret, créés sur votre page de profil dans Komodo.",
    de: 'Gib den API-Schlüssel und sein Secret ein, erstellt auf deiner Profilseite in Komodo.',
    es: 'Introduzca la clave de API y su secreto, creados en su página de perfil de Komodo.',
  },
};

// One short explanation per error kind (src/komodo/client.js).
export const ERROR_TEXT = {
  [ERROR_KINDS.UNREACHABLE]: {
    en: 'Komodo Core does not answer',
    fr: 'Komodo Core ne répond pas',
    de: 'Komodo Core antwortet nicht',
    es: 'Komodo Core no responde',
  },
  [ERROR_KINDS.TLS]: {
    en: 'HTTPS certificate refused, use a trusted one or http://',
    fr: 'certificat HTTPS refusé, utilisez-en un reconnu ou http://',
    de: 'HTTPS-Zertifikat abgelehnt, nutze ein vertrauenswürdiges oder http://',
    es: 'certificado HTTPS rechazado, use uno de confianza o http://',
  },
  [ERROR_KINDS.NOT_KOMODO]: {
    en: 'no Komodo Core at this address',
    fr: 'aucun Komodo Core à cette adresse',
    de: 'kein Komodo Core unter dieser Adresse',
    es: 'no hay ningún Komodo Core en esta dirección',
  },
  [ERROR_KINDS.AUTH]: {
    en: 'API key or secret refused',
    fr: "clé d'API ou secret refusé",
    de: 'API-Schlüssel oder Secret abgelehnt',
    es: 'clave de API o secreto rechazado',
  },
  [ERROR_KINDS.FORBIDDEN]: {
    en: 'the user of the API key lacks the permission',
    fr: "l'utilisateur de la clé d'API n'a pas la permission",
    de: 'dem Benutzer des API-Schlüssels fehlt die Berechtigung',
    es: 'el usuario de la clave de API no tiene el permiso',
  },
  [ERROR_KINDS.NOT_FOUND]: {
    en: 'this stack no longer exists in Komodo',
    fr: "cette stack n'existe plus dans Komodo",
    de: 'dieser Stack existiert in Komodo nicht mehr',
    es: 'esta stack ya no existe en Komodo',
  },
  [ERROR_KINDS.RATE_LIMITED]: {
    en: 'too many refused attempts, Komodo waits',
    fr: 'trop de tentatives refusées, Komodo fait patienter',
    de: 'zu viele abgelehnte Versuche, Komodo lässt warten',
    es: 'demasiados intentos rechazados, Komodo hace esperar',
  },
  [ERROR_KINDS.FAILED]: {
    en: 'Komodo reports a failure, see its Updates',
    fr: 'Komodo signale un échec, voir ses mises à jour',
    de: 'Komodo meldet einen Fehler, sieh in seinen Updates nach',
    es: 'Komodo indica un fallo, consulte sus actualizaciones',
  },
  [ERROR_KINDS.HTTP]: {
    en: 'unexpected answer, see the logs',
    fr: 'réponse inattendue, voir les logs',
    de: 'unerwartete Antwort, sieh in den Protokollen nach',
    es: 'respuesta inesperada, consulte los registros',
  },
};

/** An error of a kind, in a language. */
export const errorText = (error, language) =>
  pick(ERROR_TEXT[error?.kind] ?? ERROR_TEXT[ERROR_KINDS.HTTP], language);

export const ACTION_TEXT = {
  notConfigured: {
    en: 'The integration is not configured yet.',
    fr: "L'intégration n'est pas encore configurée.",
    de: 'Die Integration ist noch nicht konfiguriert.',
    es: 'La integración aún no está configurada.',
  },
  controlDisabled: {
    en: 'Stack control is off: turn on "Allow stack control" in the configuration.',
    fr: 'Le pilotage des stacks est désactivé : activez « Autoriser le pilotage des stacks » dans la configuration.',
    de: 'Die Stack-Steuerung ist aus: Aktiviere „Stack-Steuerung erlauben“ in der Konfiguration.',
    es: 'El control de stacks está desactivado: active «Permitir el control de stacks» en la configuración.',
  },
  noStack: {
    en: 'Choose a stack.',
    fr: 'Choisissez une stack.',
    de: 'Wähle einen Stack.',
    es: 'Elija una stack.',
  },
  unknownStack: {
    en: 'This stack no longer exists in Komodo.',
    fr: "Cette stack n'existe plus dans Komodo.",
    de: 'Dieser Stack existiert in Komodo nicht mehr.',
    es: 'Esta stack ya no existe en Komodo.',
  },
  unknownAction: {
    en: 'Unknown action: reload the dashboard.',
    fr: 'Action inconnue : rechargez le tableau de bord.',
    de: 'Unbekannte Aktion: Lade das Dashboard neu.',
    es: 'Acción desconocida: vuelva a cargar el panel.',
  },
  unreadable: {
    en: 'Komodo cannot be read right now',
    fr: 'Komodo est illisible pour le moment',
    de: 'Komodo kann gerade nicht gelesen werden',
    es: 'No se puede leer Komodo en este momento',
  },
};

// The state of a stack, as shown by the State feature and the widget.
export const STATE_TEXT = {
  [STACK_STATES.DEPLOYING]: {
    en: 'Deploying',
    fr: 'Déploiement',
    de: 'Wird bereitgestellt',
    es: 'Desplegando',
  },
  [STACK_STATES.RUNNING]: { en: 'Running', fr: 'En marche', de: 'Läuft', es: 'En marcha' },
  [STACK_STATES.PAUSED]: { en: 'Paused', fr: 'En pause', de: 'Pausiert', es: 'En pausa' },
  [STACK_STATES.STOPPED]: { en: 'Stopped', fr: 'Arrêtée', de: 'Gestoppt', es: 'Detenida' },
  [STACK_STATES.CREATED]: { en: 'Created', fr: 'Créée', de: 'Erstellt', es: 'Creada' },
  [STACK_STATES.RESTARTING]: {
    en: 'Restarting',
    fr: 'Redémarrage',
    de: 'Startet neu',
    es: 'Reiniciando',
  },
  [STACK_STATES.DEAD]: { en: 'Dead', fr: 'Morte', de: 'Tot', es: 'Muerta' },
  [STACK_STATES.REMOVING]: {
    en: 'Removing',
    fr: 'Suppression',
    de: 'Wird entfernt',
    es: 'Eliminando',
  },
  [STACK_STATES.UNHEALTHY]: {
    en: 'Unhealthy',
    fr: 'En mauvaise santé',
    de: 'Fehlerhaft',
    es: 'Con mala salud',
  },
  [STACK_STATES.DOWN]: {
    en: 'Down',
    fr: 'Non déployée',
    de: 'Nicht bereitgestellt',
    es: 'No desplegada',
  },
  [STACK_STATES.UNKNOWN]: { en: 'Unknown', fr: 'Inconnu', de: 'Unbekannt', es: 'Desconocido' },
};

// The result of an operation on a stack, after its name.
export const OPERATION_TEXT = {
  en: {
    [OPERATIONS.DEPLOY]: 'deployed',
    [OPERATIONS.START]: 'started',
    [OPERATIONS.STOP]: 'stopped',
    [OPERATIONS.RESTART]: 'restarted',
    pending: 'still running in Komodo',
    failed: 'failed',
  },
  fr: {
    [OPERATIONS.DEPLOY]: 'déployée',
    [OPERATIONS.START]: 'démarrée',
    [OPERATIONS.STOP]: 'arrêtée',
    [OPERATIONS.RESTART]: 'redémarrée',
    pending: 'toujours en cours dans Komodo',
    failed: 'échec',
  },
  de: {
    [OPERATIONS.DEPLOY]: 'bereitgestellt',
    [OPERATIONS.START]: 'gestartet',
    [OPERATIONS.STOP]: 'gestoppt',
    [OPERATIONS.RESTART]: 'neu gestartet',
    pending: 'läuft noch in Komodo',
    failed: 'fehlgeschlagen',
  },
  es: {
    [OPERATIONS.DEPLOY]: 'desplegada',
    [OPERATIONS.START]: 'iniciada',
    [OPERATIONS.STOP]: 'detenida',
    [OPERATIONS.RESTART]: 'reiniciada',
    pending: 'aún en curso en Komodo',
    failed: 'error',
  },
};

// "Test the connection" report.
export const REPORT_TEXT = {
  en: {
    ok: 'connected',
    servers: (online, total) => `servers online: ${online}/${total}`,
    stacks: (running, total) => `stacks running: ${running}/${total}`,
    alerts: (n) => `open alerts: ${n}`,
  },
  fr: {
    ok: 'connecté',
    servers: (online, total) => `serveurs en ligne : ${online}/${total}`,
    stacks: (running, total) => `stacks en marche : ${running}/${total}`,
    alerts: (n) => `alertes ouvertes : ${n}`,
  },
  de: {
    ok: 'verbunden',
    servers: (online, total) => `Server online: ${online}/${total}`,
    stacks: (running, total) => `laufende Stacks: ${running}/${total}`,
    alerts: (n) => `offene Alarme: ${n}`,
  },
  es: {
    ok: 'conectado',
    servers: (online, total) => `servidores en línea: ${online}/${total}`,
    stacks: (running, total) => `stacks en marcha: ${running}/${total}`,
    alerts: (n) => `alertas abiertas: ${n}`,
  },
};

// The alert types of Komodo the summaries name (the others keep their
// Komodo name). Same keys as the `alert_type` filter of the manifest.
export const ALERT_TEXT = {
  ServerUnreachable: {
    en: 'Server unreachable',
    fr: 'Serveur injoignable',
    de: 'Server nicht erreichbar',
    es: 'Servidor inaccesible',
  },
  ServerCpu: {
    en: 'High CPU usage',
    fr: 'Processeur très sollicité',
    de: 'Hohe CPU-Last',
    es: 'Uso de CPU elevado',
  },
  ServerMem: {
    en: 'High memory usage',
    fr: 'Mémoire presque pleine',
    de: 'Hohe Speicherauslastung',
    es: 'Uso de memoria elevado',
  },
  ServerDisk: {
    en: 'Disk almost full',
    fr: 'Disque presque plein',
    de: 'Festplatte fast voll',
    es: 'Disco casi lleno',
  },
  ServerDockerUnavailable: {
    en: 'Docker unavailable',
    fr: 'Docker indisponible',
    de: 'Docker nicht verfügbar',
    es: 'Docker no disponible',
  },
  StackStateChange: {
    en: 'Stack state changed',
    fr: 'État de stack changé',
    de: 'Stack-Zustand geändert',
    es: 'Estado de stack cambiado',
  },
  StackUnhealthy: {
    en: 'Stack unhealthy',
    fr: 'Stack en mauvaise santé',
    de: 'Stack fehlerhaft',
    es: 'Stack con mala salud',
  },
  StackImageUpdateAvailable: {
    en: 'Stack update available',
    fr: 'Mise à jour de stack disponible',
    de: 'Stack-Update verfügbar',
    es: 'Actualización de stack disponible',
  },
  StackAutoUpdated: {
    en: 'Stack updated automatically',
    fr: 'Stack mise à jour automatiquement',
    de: 'Stack automatisch aktualisiert',
    es: 'Stack actualizada automáticamente',
  },
  ContainerStateChange: {
    en: 'Container state changed',
    fr: 'État de conteneur changé',
    de: 'Container-Zustand geändert',
    es: 'Estado de contenedor cambiado',
  },
  ContainerUnhealthy: {
    en: 'Container unhealthy',
    fr: 'Conteneur en mauvaise santé',
    de: 'Container fehlerhaft',
    es: 'Contenedor con mala salud',
  },
  BuildFailed: {
    en: 'Build failed',
    fr: 'Build en échec',
    de: 'Build fehlgeschlagen',
    es: 'Build fallido',
  },
  ProcedureFailed: {
    en: 'Procedure failed',
    fr: 'Procédure en échec',
    de: 'Prozedur fehlgeschlagen',
    es: 'Procedimiento fallido',
  },
  ActionFailed: {
    en: 'Action failed',
    fr: 'Action en échec',
    de: 'Aktion fehlgeschlagen',
    es: 'Acción fallida',
  },
};

/** "High CPU usage: Local (95 %)", in a language. */
export function alertSummary(alert, language) {
  const kind = ALERT_TEXT[alert.type] ? pick(ALERT_TEXT[alert.type], language) : alert.type;
  const text = alert.name ? labelled(kind, alert.name, language) : kind;
  return alert.figure ? `${text} (${alert.figure})` : text;
}
