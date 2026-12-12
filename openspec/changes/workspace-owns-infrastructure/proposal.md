## Why

Move infrastructure ownership to the private Meltemi workspace. Web continues to build and deploy
the site, identity service and documentation portal.

## What changes

- Keep the existing production queue available to the workspace reconciler.
- Transfer the bootstrap directly between the two GitHub Actions environments.
- Retire the infrastructure sources and legacy workflows after the workspace verifies its plan.

## Capabilities

- `infrastructure-handoff` — collaboration between Workspace infrastructure and Web deploy.
