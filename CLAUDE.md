# CLAUDE.md - devkit

Shared tooling for the Dustin Edwards repositories: Renovate policy, reusable workflows, the `devkit-*` checks and shared hooks. `README.md` is the reference. Public.

## Rules for this repo

- **Production.** Never deploy, tag, release or run production DDL from a session, except a table drop Dustin approved on a card with row counts; a merge deploys. Back up and restore D1 only with d1-dump.

## Commands

- `npm test`.
