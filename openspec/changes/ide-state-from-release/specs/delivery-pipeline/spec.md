## ADDED Requirements

### Requirement: Verified IDE capabilities are rendered before site deployment
After approved main CI, including changes in `packages/ocean`, or after an IDE
release notice with the same CI gate, `deploy.yml` SHALL verify
`capabilities.json` from the latest IDE release and render it before uploading
the site. The step SHALL use the workflow token. If the file is unavailable or
verification fails, the deploy SHALL keep the committed rows.

#### Scenario: The capability record is verified and then rendered
- **WHEN** the latest IDE release carries `capabilities.json`
- **THEN** the workflow verifies the file with `gh attestation verify --signer-workflow askenaz-dev/meltemi/.github/workflows/release.yml` before the script writes any row

#### Scenario: The capability record is missing or cannot verify
- **WHEN** the release has no `capabilities.json` or its attestation does not verify
- **THEN** the script does not run, the committed rows stay, and the deploy continues

#### Scenario: The deploy has no new secret
- **WHEN** the workflow test reads the capability step
- **THEN** it uses the read-only GitHub workflow token and introduces no secret

