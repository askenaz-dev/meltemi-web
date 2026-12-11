## Context

The existing sign-in ends at the Identity account page with a browser cookie. Current product calls authenticate with a server-side secret. A native public client may use neither of these as a reusable application credential.

## Decisions

1. Use the system browser and authorization code with PKCE S256. Register explicit redirect targets, bind the continuation to the original transaction and native client, and consume the code atomically after successful verification. Issue revocable device credentials with an audience distinct from the web session. Keep bearer credentials in the platform credential vault.
2. Keep the grant service separate from the byte relay. A short-lived, one-use ticket binds the caller and already-authorized device to a host and endpoint role. The relay authorizes both sockets on the same ticket context and closes any active channel when its grant is revoked or expires. The host independently authenticates the selected phone using its established SSH public key, checks the session route and restricts access to the Meltemi bridge.
3. Store opaque account, device and host identifiers, aliases, opt-in and authorization state. Forward opaque encrypted traffic. Define minimal operational metadata retention before the pilot. Use the account deletion workflow to remove grants and close relay channels.
4. Test without contacting real OAuth providers using Identity's stub providers first. Real account sign-in and the transition on a physical phone are acceptance exercises with a deployed pilot. Keep the rollout off by default until they pass.

## Dependencies

Meltemi IDE change continuidad-entre-dispositivos. Its remote access amendment describes the local/remote trust boundary. The relay must be prototyped and measured on the candidate platform before committing production infrastructure.
