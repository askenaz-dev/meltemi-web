# Tasks — ide-state-from-release

Commits reference `(ide-state-from-release N.M)`. Gates: `pnpm typecheck`, `pnpm lint`,
`pnpm test`. Starts after `ide-state-as-it-is` is archived and after the IDE's
`estado-que-publica-la-release` has written its `docs/capacidades.toml`; the first deploy that
paints from a release needs an IDE release that carries `capabilities.json`.

## 1. The script

- [x] 1.1 `scripts/blocks.mjs` with `escape` and `between`, and `ide-release.mjs` on it with its
  tests unchanged and green (design D3)
- [x] 1.2 `scripts/ide-capabilities.mjs`: `capabilitiesOf`, `renderRows`, `main`, with the
  fixtures of design D2 (valid, wrong version, unknown state, missing Spanish note, invalid JSON,
  page without markers) — scenarios "A published capabilities file", "A file that cannot be
  used" and "Markers missing"

## 2. The pages

- [x] 2.1 The markers around the rows of `/ide/` and `/es/ide/`; `test/fixtures/capabilities.json`
  mirroring the IDE's record, and the test that renders it into the committed pages (design D4)
  — scenarios "The rows as verified" and "The switch changes no words"

## 3. The deploy

- [x] 3.1 The step of design D1 in `deploy.yml`, before "Family site", and `packages/ocean` named
  in the requirement's paths; `test/workflows.test.ts` asserts the step's order, its
  `--signer-workflow`, that `node` runs in the body of the `if` and not in its condition, and that
  no new secret appears —
  scenarios "The capabilities are verified before they are painted", "Capabilities that are
  missing or do not verify" and "A secret command in the file"
- [x] 3.2 IDE v0.2.48 published the first attested `capabilities.json`. The Web deploy from
  approved main CI verified it, rendered both languages, and deployed the site and portal.
  Production `/ide/` and `/es/ide/` matched the four rows rendered from the downloaded file.
  [IDE release](https://github.com/askenaz-dev/meltemi/releases/tag/v0.2.48)
  [Production deploy](https://github.com/askenaz-dev/meltemi-web/actions/runs/49033819583)
