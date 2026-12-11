## ADDED Requirements

### Requirement: Authenticate native installations with a bound authorization code

Identity SHALL confirm the account in a system browser and SHALL bind the native exchange to a registered redirect, client, and PKCE challenge.

#### Scenario: Reuse or incorrect verifier

- **WHEN** the app exchanges a code that was already consumed, expired or presented with an incorrect verifier
- **THEN** Identity SHALL refuse a device grant

### Requirement: Authorize a single host and device scope

The relay SHALL require scoped grants for the host and phone. The host SHALL independently authorize the phone for its bridge.

#### Scenario: Same account on an unpaired phone

- **WHEN** a valid account credential is presented on a phone that the host has not authorized
- **THEN** the phone SHALL receive no access to the session

#### Scenario: Access is revoked

- **WHEN** remote access for a device is revoked or its account is deleted
- **THEN** the service SHALL close active channels, invalidate affected grants and refuse new connections

### Requirement: Keep agent activity on the host

The relay SHALL forward the authenticated end-to-end encrypted channel. It SHALL NOT persist transcript, permissions, code, or diffs. The service SHALL document bounded retention of operational metadata.

#### Scenario: Identity is unavailable on the LAN

- **WHEN** a paired phone reaches its host locally while the Identity service is unavailable
- **THEN** the LAN route SHALL continue without credentials from the remote service
