# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

### Added

- The servers and stacks of a Komodo Core in Gladys, through its API and an
  API key (Komodo 1.17 or later, 2.4 tested): one device per server with
  Online, CPU, Memory and Disk, one device per stack with State, Running and
  Update available.
- Scene triggers: stack failed (unhealthy, dead, restarting, or stopped on its
  own after running), new Komodo alert or one rising to critical (filter by
  type and level).
- Scene actions, behind the "Allow stack control" option (off by default):
  redeploy, start, stop and restart a stack.
- Dashboard widget: servers online, stacks running, open alerts, the stacks
  with the problems first, and Redeploy, Start or Stop, Restart buttons for a
  chosen stack.
- Test the connection, on the configuration screen.
