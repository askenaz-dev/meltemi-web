## Delivery

Web's production deploy and the temporary lease share the existing retained concurrency queue.
Workspace reserves it for each Terraform reconciliation. The lease carries no secret and expires
after a fixed time. Workspace cancels its own lease request after Terraform exits.

The temporary bootstrap transfer is dispatched from an isolated Web branch. It takes the existing values from
its infrastructure environment and submits each to the private workspace's matching environment.
The job checks the destination's visibility before writing. The old environment stays available
until the new pipeline reconciles successfully. The transfer branch is removed after the bootstrap verification.

The workspace change is `workspace-owns-infrastructure` in `askenaz-dev/meltemi-workspace`.
