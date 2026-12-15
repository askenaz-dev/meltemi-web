## 1. Native Identity

- [x] 1.1 Add a native authorization transaction with consent on the fixed Identity approval route.
- [x] 1.2 Exchange an authorization code once against the S256 challenge, issue and revoke per-installation grants, and ensure account deletion cascades.
- [ ] 1.3 Verify the existing web flow and the browser return on both native clients.

## 2. Remote service

- [x] 2.1 Register a host after opt-in and issue short-lived, single-use tickets scoped to the host and role. The host enforces the phone's SSH key.
- [x] 2.2 Verify binary pass-through, scope checks and revocation in a local Durable Object.
- [ ] 2.3 Measure channel duration, message and transfer rate, reconnect latency and cost.
- [ ] 2.4 Verify the pilot with a real host, a real sign-in and a physical Android switching Wi-Fi and cellular networks.
