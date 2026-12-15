## Why

Meltemi IDE and Android need an optional native Meltemi account to reconnect to a paired machine from mobile data. The LAN path must work during an Identity outage and before the user has an account.

## What Changes

- Authorize native desktop and Android installations from the system browser, using the established GitHub and Google account sign-in.
- Bind remote relay grants to one account, device and host. Allow a host to register presence only after opt-in.
- Enforce revocation of an active remote channel and account-deletion cleanup. The paired machine continues to authorize each device at the end of the tunnel.

## Capabilities

- New: `native-remote-access`.

## Impact

Identity gains a device grant scoped to the remote service. The service pairs outbound sockets and keeps minimal routing and authorization metadata. The app uses the host's local session log. The web JWT and the products that consume it retain their current contract.
