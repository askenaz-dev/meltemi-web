## 1. Prepare the handoff

- [x] Add the lease in Web's production reconciliation queue.
- [x] Transfer the bootstrap using the legacy dispatch workflow on a dedicated branch.
- [x] Verify a transfer and compare Workspace's plan against the existing state.

## 2. Retire the legacy reconciler

- [x] Remove Terraform source, tests and its original infrastructure workflows.
- [x] Retire the old Web bootstrap environment after the first Workspace apply is verified.
