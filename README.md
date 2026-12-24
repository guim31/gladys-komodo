# Komodo for Gladys Assistant

An external integration for [Gladys Assistant](https://gladysassistant.com)
that brings **[Komodo](https://komo.do)** — the open-source manager of
servers, Docker Compose stacks and deployments — into Gladys, through the API
of Komodo Core on the local network: the servers (online, CPU, memory, disk),
the stacks (state, running, update available), scene triggers on a failing
stack or a Komodo alert, and — behind an option off by default — redeploy,
start, stop and restart a stack from scenes and the dashboard. No cloud.

> Tested against a real Komodo 2.4 (Core, Periphery and MongoDB), from the
> integration's own image run with the constraints of the Gladys sandbox.
> Developed without a real Gladys instance: feedback welcome in the
> [issues](https://github.com/guim31/gladys-komodo/issues).

## Features

- **Servers**: one device each, with Online, CPU, Memory and Disk (percent,
  as Komodo measures them).
- **Stacks**: one device each, with State (running, stopped, unhealthy, dead,
  down, unknown…), Running and Update available.
- **Scene triggers**: a stack failed (unhealthy, dead, restarting, or stopped
  on its own after running — not the operations asked by Gladys or run in
  Komodo); a new Komodo alert, or one rising to critical (filter by type and
  level, a ready-made description).
- **Scene actions** (once "Allow stack control" is on): redeploy, start, stop
  and restart a stack, waiting for Komodo to complete them; the state read
  back as an output.
- **Dashboard widget**: servers online, stacks running, open alerts, the
  stacks with the problems first, and Redeploy, Start or Stop, Restart buttons
  for a chosen stack (confirmed before they act).
- **Test the connection** on the configuration screen.
- Four languages (English, French, German, Spanish).

## Requirements

- Gladys Assistant 5.1.0 or later.
- Komodo 1.17 or later (2.4 tested), its Core reachable from Gladys.
- A Komodo API key and its secret. Read permission is enough to follow
  servers and stacks; controlling stacks needs Execute on them.

## Installation

In Gladys, **Integrations → Install from GitHub**, address
`https://github.com/guim31/gladys-komodo`. Then enter the address of Komodo
Core, the API key and its secret in the configuration, **Test the
connection**, and add the servers and stacks to follow in the **Discovery**
tab. The full guide: [English](docs/en.md), [français](docs/fr.md),
[Deutsch](docs/de.md), [español](docs/es.md).

## How it works

Komodo's API is an RPC over HTTP: each refresh (30 seconds by default) posts
`GetVersion`, `ListServers`, `ListStacks` and `ListAlerts` (the open ones,
and the latest page) to `/read/…`, with the `X-Api-Key` / `X-Api-Secret` headers. An operation posts
`DeployStack`, `StartStack`, `StopStack` or `RestartStack` to `/execute/…`,
then follows its Update (`GetUpdate`) until Komodo completes it, for 100
seconds at most. The devices are published with `should_poll: false`: the
container reads Komodo on its own timer, so that the scene triggers fire for
every stack and alert, added to Gladys or not. The last state of each stack
and the open alerts are kept in `/data/komodo-state.json`, so that a restart
of the integration neither misses nor repeats a trigger. Komodo blocks an
address for a while after five refused logins: a refused key is not retried
before the next refresh.

## Checked for real, and what was not

On 24/12/2026, the integration's image run with `--cap-drop ALL
--security-opt no-new-privileges --read-only --memory 256m --pids-limit 256`,
a `/data` volume and a bridge network, against Komodo Core 2.4.0 + Periphery
2.4.0 + MongoDB 7 in containers, Periphery driving an isolated Docker
(`docker:dind`), with test stacks of busybox, driven by the fake Gladys of the
SDK:

- the discovery of the server and the stacks, their values and the widget
  (valid content);
- stop, start, restart and deploy of a stack from scene actions and from the
  widget buttons, waiting for Komodo to complete them; no trigger for them;
- containers killed behind Komodo's back: `stack_failed` with `unhealthy`
  (a stack of two services) and `stopped` (a stack of one), after a restart
  of the integration (state kept in `/data`);
- Periphery stopped: the server offline, its stacks `unknown` and unreachable,
  `new_alert` with Komodo's `ServerUnreachable`; a stop made in the Komodo API
  itself: `new_alert` (`StackStateChange`, recorded resolved), no
  `stack_failed`;
- a wrong secret, a key of a service user with Read only (Execute refused in
  red), a deploy failing at its pull, an unknown stack, Komodo Core stopped;
- without Gladys, the image retries the connection calmly, 18 MiB of memory
  at rest.

Not checked: a real Gladys instance, Komodo 1.x, FerretDB, Swarm stacks,
"update available" (it needs a newer image published on a registry for a
followed tag).

## Limitations

- One Komodo Core per integration.
- Deployments, builds, repos and procedures are not devices (their alerts
  still reach the trigger).
- CPU, memory and disk are Komodo's own figures, every disk combined.

## Development

```bash
npm ci
npm run format:check
npm run lint
npm test
npx -y github:GladysAssistant/integration-store --skip-image-check .
```

The tests use the fake Gladys of the SDK
(`@gladysassistant/integration-sdk/testing`) and an in-memory Komodo Core
(`test/helpers/fakeKomodo.js`) serving the real Komodo 2.4.0 answers of
`test/fixtures/komodo/`. See [`CLAUDE.md`](CLAUDE.md) for the project rules.

## Credits

- [Komodo](https://github.com/moghtech/komodo) by moghtech and the Komodo
  contributors (GPL-3.0), and its
  [API documentation](https://docs.rs/komodo_client/latest/komodo_client/api/index.html).
  No code of Komodo is included here; the logo on the cover is the official
  one, from `docsite/static/img/komodo-512x512.png` of that repository.
- The architecture and the conformity tests follow
  [gladys-podman](https://github.com/guim31/gladys-podman) and
  [gladys-wled](https://github.com/guim31/gladys-wled).

## Disclaimer

This project is not affiliated with, endorsed or sponsored by the Komodo
project or its authors.

## License

Apache-2.0
