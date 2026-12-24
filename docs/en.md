# Komodo

This integration brings **[Komodo](https://komo.do)** — the open-source tool
that manages your servers, Docker Compose stacks and deployments — into
Gladys: one device per server (online, CPU, memory, disk) and one per stack
(its state, running, update available), the stacks and alerts you choose.
Scenes can react when a stack fails or when Komodo opens an alert, and — once
you allow it — redeploy, start, stop or restart a stack; a dashboard widget
shows the whole homelab at a glance.

It talks to the **API of Komodo Core** on your local network, with an API key;
nothing goes through the cloud.

Tested against a real Komodo 2.4 (Core, Periphery and MongoDB in containers,
with test stacks): the lists, the four operations, a container killed behind
Komodo's back, a failing healthcheck, a server cut off, a wrong key, a key
without the Execute permission, a deploy that fails and Komodo Core stopped.
Developed without a real Gladys instance: feedback welcome on
[the issues](https://github.com/guim31/gladys-komodo/issues).

## What you need

- Gladys Assistant 5.1.0 or later.
- Komodo 1.17 or later (2.x tested), its Core reachable from the Gladys
  machine (port 9120 by default, or behind your reverse proxy).
- An API key of a Komodo user. Read permission on the servers and stacks is
  enough to follow them; controlling stacks needs **Execute** on them.

## Getting started

### 1. Create an API key

In Komodo, open your profile page (your user name, top right) and create an
**API key**. Komodo shows a **key** (it starts with `K_`) and a **secret** (it
starts with `S_`) — the secret only once: copy both.

For a key that can only read, create a **service user** in Komodo (Settings →
Users), give it Read on the servers and stacks to follow, and create its key
there; add Execute on the stacks Gladys may control.

### 2. Configure the integration

In Gladys, **Integrations → Komodo → Configuration**:

- **Komodo Core address**: the address you open Komodo with, e.g.
  `192.168.1.20:9120` (port 9120 when omitted) or
  `https://komodo.example.com`;
- **API key** and **API secret**;
- **Refresh interval**: 30 seconds by default;
- **Allow stack control**: off by default — Gladys then only reads Komodo.
  Turn it on to let scenes and the widget redeploy, start, stop and restart
  stacks;
- **Language of the names**: the language of the feature names, of the stack
  states and of the messages.

**Test the connection** reads Komodo and says what it found.

### 3. Add the devices

In the **Discovery** tab, add the servers and the stacks to follow. They are
identified by their Komodo id: renamed in Komodo, they keep their device and
their history. A stack deleted and created again is a new device.

## The devices

### Servers

- **Online**: 1 while Komodo reaches the Periphery of the server;
- **CPU**, **Memory**, **Disk**: the usage in percent, as Komodo measures it
  (every disk Periphery watches combined).

### Stacks

- **State**: the state Komodo gives — Running, Stopped, Unhealthy (a
  healthcheck failing, or its containers in a mix of states), Dead,
  Restarting, Down (not deployed), Unknown (its server unreachable)…
- **Running**: 1 when every container of the stack runs;
- **Update available**: 1 when Komodo found a newer image for one of its
  services (only when "Poll for updates" is on for the stack in Komodo).

A stack whose server Komodo cannot reach, or that was deleted, shows as
unreachable.

## Dashboard

The **Komodo** widget shows the servers online, the stacks running and the
open alerts, then the stacks — the added ones, all of them when none is added
— with the problems first. Once **Allow stack control** is on, choose a stack
in its settings to get **Redeploy**, **Start** or **Stop**, and **Restart**
buttons for it (Gladys asks for a confirmation first); **Refresh** reads Komodo
again. The list and each button can be hidden.

## Scenes

### Triggers

- **Stack failed**: a stack turns unhealthy, dead or restarting, or a running
  stack stops on its own (its only container crashed). An operation asked by Gladys, or run in Komodo itself (its interface, a procedure, a schedule), fires nothing. Can be limited to one stack device. Variables: stack, state (Komodo's own word: unhealthy, dead, restarting, stopped), server.
- **New Komodo alert**: Komodo raises an alert — server unreachable, CPU, memory or disk above its thresholds, Docker unavailable, stack unhealthy or changing state, update available, failed build, procedure or action… — or an open alert rises from warning to critical. Can be limited to one type and one level
  (warning or critical). Variables: alert type, level, resource and a ready
  to send description.

The alerts are the ones Komodo records, in its Alerts page: their thresholds and the resources that
send them are set in Komodo. The stacks and alerts are followed whether their
devices are added or not.

### Actions

Available once **Allow stack control** is on:

- **Redeploy a stack**: deploys it again (pulls its images when the stack is
  set so in Komodo);
- **Start a stack**, **Stop a stack**, **Restart a stack**.

The action waits until Komodo completes it (100 seconds at most; beyond, it
goes on in Komodo). The outputs are the stack name and its state afterwards.
A failure (Komodo reports an error, missing Execute permission…) stops in red
with the reason.

### Scene ideas

- Notify me with the stack name when a stack fails.
- Send me the description of every critical Komodo alert.
- Redeploy the media stack every Sunday night, to apply the new images.
- Restart the stack of the home automation bridge when its Komodo alert opens.

## Troubleshooting

- **Komodo Core does not answer**: check the address from the Gladys machine
  (the port 9120 must be open to it, or use the address of your reverse
  proxy).
- **API key or secret refused**: the key was deleted, has expired, or the
  secret is wrong. Komodo blocks an address for a few seconds after five
  refused attempts: the integration does not retry before the next refresh.
- **No stack or no server**: the user of the key does not have Read on them.
- **The user of the API key lacks the permission**: give it Execute on the
  stack, in Komodo.
- **Komodo reports a failure**: the execution ran and failed; its log is in
  the Updates of the stack in Komodo.
- **Logs**: set `LOG_LEVEL=debug` on the integration to see every read.

## Limits

- One Komodo Core per integration.
- Deployments (single containers), builds, repos and procedures are not
  devices; their alerts still reach the **New Komodo alert** trigger.
- Swarm stacks are listed, without per-node details.
- Each refresh sends five small requests to Komodo Core.
- Not affiliated with the Komodo project or its authors.
