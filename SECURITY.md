# Security policy

## Reporting a vulnerability

Please do **not** report a security problem in a public issue, pull request or
forum post.

Report it privately through GitHub instead: open the **Security** tab of this
repository, then **Report a vulnerability**.

No such button? Private reporting is not enabled yet: open an issue that only
asks the maintainers for a private contact, without any detail of the problem,
and send the report there.

Include, when you can:

- the version of the integration and of Gladys;
- what an attacker can do, and the steps to reproduce it;
- the log lines that help (remove tokens, passwords and addresses first).

The fix ships as a new version of the integration, and the advisory is
published once users can update.

## Supported versions

Only the latest release receives security fixes: update the integration from
Gladys before reporting a problem.

## Scope

In scope: the code of this repository and the Docker image it publishes.

What the integration keeps: the configuration in Gladys (the address of Komodo
Core, the API key and its secret, stored by Gladys as a secret field), and
`/data/komodo-state.json` (the last state of each stack and the ids of the
open alerts, to fire the scene triggers once). It only talks to Komodo Core,
on the local network or through your reverse proxy, and never logs the key or
its secret.

The API key acts with the permissions of its Komodo user. The documentation
advises a service user with Read only, plus Execute on the stacks Gladys may
control, and stack control stays off until the user allows it.

Out of scope: Gladys Assistant itself (see its
[security policy](https://github.com/GladysAssistant/Gladys/security/policy)),
Komodo (see its [repository](https://github.com/moghtech/komodo/security)),
and the other third-party services and devices.
