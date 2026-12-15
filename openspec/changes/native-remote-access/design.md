## Context

The existing sign-in ends at the Identity account page with a browser cookie. Current product calls authenticate with a server-side secret. A native public client may use neither of these as a reusable application credential.

## Decisions

1. The pilot opens the fixed approval route on the configured Identity origin in the system browser. The account holder confirms the code shown by the app and completes the exchange in the app after consent. The S256 challenge binds that exchange to the original installation and Identity consumes the authorization atomically. The app stores its own revocable credential separately from the web session. Android seals it with the platform keystore. The IDE holds it in memory for this pilot.
2. Keep the grant service separate from the byte relay. A one-use ticket valid for 30 seconds binds the installation to a host and endpoint role. The Worker consumes it on upgrade and forwards the authorized role to the Durable Object. The relay checks paired installations against Identity every ten seconds. Explicit host revocation closes the sockets directly. The host independently authenticates the phone's SSH key and restricts access to the Meltemi bridge.
3. Store opaque account, device and host identifiers, aliases, opt-in and authorization state. Forward opaque encrypted traffic. Define minimal operational metadata retention before the pilot. Use the account deletion workflow to remove grants and close relay channels.
4. Test without contacting real OAuth providers using Identity's stub providers first. Real account sign-in and the transition on a physical phone are acceptance exercises with a deployed pilot. The normal deploy configuration leaves the relay unbound and its routes disabled. The private Workspace owns the separate pilot environment and its infrastructure.

## Dependencies

Meltemi IDE change continuidad-entre-dispositivos. Its remote access amendment describes the local/remote trust boundary. The relay must be prototyped and measured on the candidate platform before committing production infrastructure.
