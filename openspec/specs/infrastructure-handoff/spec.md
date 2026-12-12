# infrastructure-handoff Specification

## Purpose

Coordinate Web deployments and Workspace Terraform through the shared production queue.

## Requirements

### Requirement: Web keeps production reconciliation serialized

Web SHALL share its retained production queue with the Workspace infrastructure lease.

#### Scenario: Web deploys while Terraform needs the queue

- **WHEN** Workspace asks for the lease during a deploy
- **THEN** the lease only starts after the deploy leaves the queue

#### Scenario: Workspace leaves a lease running

- **WHEN** Workspace ends without withdrawing its lease
- **THEN** the lease has a bounded lifetime and the queue resumes
