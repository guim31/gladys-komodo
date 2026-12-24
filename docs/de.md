# Komodo

Diese Integration bringt **[Komodo](https://komo.do)** — das freie Werkzeug,
das deine Server, Docker-Compose-Stacks und Deployments verwaltet — in Gladys:
ein Gerät pro Server (online, Prozessor, Arbeitsspeicher, Festplatte) und eines
pro Stack (sein Zustand, läuft, Update verfügbar), für die Stacks und Alarme,
die du auswählst. Szenen können reagieren, wenn ein Stack fehlschlägt oder
Komodo einen Alarm öffnet, und — wenn du es erlaubst — einen Stack neu
bereitstellen, starten, stoppen oder neu starten; ein Dashboard-Widget zeigt
das ganze Homelab auf einen Blick.

Die Integration spricht mit der **API von Komodo Core** in deinem lokalen Netzwerk, mit
einem API-Schlüssel; nichts geht über die Cloud.

Getestet mit einem echten Komodo 2.4 (Core, Periphery und MongoDB in
Containern, mit Test-Stacks): die Listen, die vier Vorgänge, ein hinter dem
Rücken von Komodo beendeter Container, ein fehlschlagender Healthcheck, ein
abgeschnittener Server, ein falscher Schlüssel, ein Schlüssel ohne die
Berechtigung Execute, ein fehlschlagendes Deployment und ein gestopptes Komodo
Core. Ohne echte Gladys-Instanz entwickelt: Rückmeldungen sind willkommen in
[den Issues](https://github.com/guim31/gladys-komodo/issues).

## Was du brauchst

- Gladys Assistant 5.1.0 oder neuer.
- Komodo 1.17 oder neuer (2.x getestet), sein Core vom Gladys-Rechner aus
  erreichbar (standardmäßig Port 9120, oder hinter deinem Reverse Proxy).
- Einen API-Schlüssel eines Komodo-Benutzers. Die Berechtigung Read auf den
  Servern und Stacks reicht, um sie zu verfolgen; Stacks zu steuern braucht
  **Execute** auf ihnen.

## Erste Schritte

### 1. Einen API-Schlüssel erstellen

Öffne in Komodo deine Profilseite (dein Benutzername, oben rechts) und
erstelle einen **API key**. Komodo zeigt einen **Schlüssel** (er beginnt mit
`K_`) und ein **Secret** (es beginnt mit `S_`) — das Secret nur einmal:
kopiere beide.

Für einen Schlüssel, der nur lesen kann, erstelle einen **Service User** in
Komodo (Settings → Users), gib ihm Read auf die zu verfolgenden Server und
Stacks und erstelle dort seinen Schlüssel; füge Execute auf den Stacks hinzu,
die Gladys steuern darf.

### 2. Die Integration konfigurieren

In Gladys, **Integrationen → Komodo → Konfiguration**:

- **Adresse von Komodo Core**: die Adresse, mit der du Komodo öffnest, z. B.
  `192.168.1.20:9120` (Port 9120, wenn weggelassen) oder
  `https://komodo.example.com`;
- **API-Schlüssel** und **API-Secret**;
- **Aktualisierungsintervall**: standardmäßig 30 Sekunden;
- **Stack-Steuerung erlauben**: standardmäßig aus — Gladys liest Komodo dann
  nur. Schalte sie ein, damit Szenen und das Widget Stacks neu bereitstellen,
  starten, stoppen und neu starten können;
- **Sprache der Namen**: die Sprache der Funktionsnamen, der Stack-Zustände
  und der Meldungen.

**Verbindung testen** liest Komodo und sagt, was gefunden wurde.

### 3. Die Geräte hinzufügen

Füge im Tab **Entdecken** die zu verfolgenden Server und Stacks hinzu. Diese
werden an ihrer Komodo-ID erkannt: in Komodo umbenannt, behalten sie ihr Gerät
und ihren Verlauf. Ein gelöschter und neu erstellter Stack ist ein neues Gerät.

## Die Geräte

### Server

- **Online**: 1, solange Komodo die Periphery des Servers erreicht;
- **Prozessor**, **Arbeitsspeicher**, **Festplatte**: die Auslastung in
  Prozent, wie Komodo sie misst (alle von Periphery überwachten Festplatten
  zusammen).

### Stacks

- **Zustand**: der Zustand, den Komodo angibt — Läuft, Gestoppt, Fehlerhaft
  (ein fehlschlagender Healthcheck, oder seine Container in gemischten
  Zuständen), Tot, Startet neu, Nicht bereitgestellt, Unbekannt (sein Server
  nicht erreichbar) …
- **Läuft**: 1, wenn alle Container des Stacks laufen;
- **Update verfügbar**: 1, wenn Komodo ein neueres Image für einen seiner
  Dienste gefunden hat (nur wenn „Poll for updates“ für den Stack in Komodo
  aktiviert ist).

Ein Stack, dessen Server Komodo nicht erreicht, oder der gelöscht wurde,
erscheint als nicht erreichbar.

## Dashboard

Das Widget **Komodo** zeigt die Server online, die laufenden Stacks und die
offenen Alarme, dann die Stacks — die hinzugefügten, alle, wenn keiner
hinzugefügt ist — Probleme zuerst. Sobald **Stack-Steuerung erlauben**
aktiviert ist, wähle einen Stack in seinen Einstellungen, um die
Schaltflächen **Neu bereitstellen**, **Starten** oder **Stoppen** und
**Neu starten** zu bekommen (Gladys fragt vorher nach einer Bestätigung);
**Aktualisieren** liest Komodo neu. Die Liste und jede Schaltfläche lassen sich
ausblenden.

## Szenen

### Auslöser

- **Stack fehlgeschlagen**: ein Stack wird fehlerhaft, tot oder startet neu,
  oder ein laufender Stack stoppt von selbst (sein einziger Container ist abgestürzt). Ein von Gladys verlangter oder in Komodo selbst ausgeführter Vorgang (seine Oberfläche, eine Prozedur, ein Zeitplan) löst nichts aus. Lässt sich
  auf ein Stack-Gerät beschränken. Variablen: Stack, Zustand (das Wort von Komodo: unhealthy, dead, restarting, stopped), Server.
- **Neuer Komodo-Alarm**: Komodo meldet einen Alarm — Server nicht erreichbar, Prozessor, Speicher oder Festplatte über den Schwellen, Docker nicht verfügbar, Stack fehlerhaft oder mit geändertem Zustand, Update verfügbar, fehlgeschlagener Build, Prozedur oder Aktion … — oder ein offener Alarm steigt von Warnung auf kritisch. Lässt
  sich auf einen Typ und eine Stufe (Warnung oder kritisch) beschränken.
  Variablen: Alarmtyp, Stufe, Ressource und eine versandfertige Beschreibung.

Die Alarme sind die, die Komodo aufzeichnet, auf seiner Seite Alerts: ihre Schwellen und die Ressourcen, die
sie senden, stellst du in Komodo ein. Stacks und Alarme werden verfolgt, ob
ihre Geräte hinzugefügt sind oder nicht.

### Aktionen

Verfügbar, sobald **Stack-Steuerung erlauben** aktiviert ist:

- **Stack neu bereitstellen**: stellt ihn neu bereit (zieht seine Images, wenn
  der Stack in Komodo so eingestellt ist);
- **Stack starten**, **Stack stoppen**, **Stack neu starten**.

Die Aktion wartet, bis Komodo sie abgeschlossen hat (höchstens 100 Sekunden;
darüber hinaus läuft sie in Komodo weiter). Die Ausgaben sind der Name des
Stacks und sein Zustand danach. Ein Fehler (Komodo meldet einen Fehler,
fehlende Berechtigung Execute …) endet rot mit dem Grund.

### Szenen-Ideen

- Benachrichtige mich mit dem Namen des Stacks, wenn ein Stack fehlschlägt.
- Schick mir die Beschreibung jedes kritischen Komodo-Alarms.
- Stelle den Medien-Stack jeden Sonntagabend neu bereit, um die neuen Images
  anzuwenden.
- Starte den Stack der Hausautomations-Bridge neu, wenn sein Komodo-Alarm
  aufgeht.

## Fehlerbehebung

- **Komodo Core antwortet nicht**: prüfe die Adresse vom Gladys-Rechner aus
  (Port 9120 muss für ihn offen sein, oder nimm die Adresse deines Reverse
  Proxy).
- **API-Schlüssel oder Secret abgelehnt**: der Schlüssel wurde gelöscht, ist
  abgelaufen, oder das Secret ist falsch. Komodo sperrt eine Adresse einige
  Sekunden nach fünf abgelehnten Versuchen: die Integration versucht es erst
  bei der nächsten Aktualisierung erneut.
- **Kein Stack oder kein Server**: der Benutzer des Schlüssels hat kein Read
  auf ihnen.
- **Dem Benutzer des API-Schlüssels fehlt die Berechtigung**: gib ihm Execute
  auf dem Stack, in Komodo.
- **Komodo meldet einen Fehler**: die Ausführung lief und schlug fehl; ihr
  Protokoll steht in den Updates des Stacks in Komodo.
- **Protokolle**: setze `LOG_LEVEL=debug` für die Integration, um jeden
  Lesevorgang zu sehen.

## Grenzen

- Ein Komodo Core pro Integration.
- Deployments (einzelne Container), Builds, Repos und Prozeduren sind keine
  Geräte; ihre Alarme erreichen trotzdem den Auslöser **Neuer Komodo-Alarm**.
- Swarm-Stacks werden aufgelistet, ohne Details pro Knoten.
- Jede Aktualisierung schickt fünf kleine Anfragen an Komodo Core.
- Nicht mit dem Komodo-Projekt oder seinen Autoren verbunden.
