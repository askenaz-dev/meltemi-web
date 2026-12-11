-- The owner of a registered host is a specific native installation.
CREATE TABLE native_hosts (
  id TEXT PRIMARY KEY NOT NULL,
  device_id TEXT NOT NULL REFERENCES native_devices(id) ON DELETE CASCADE
) STRICT;

CREATE INDEX native_hosts_device ON native_hosts(device_id);

-- A browser session or device grant is never passed into a WebSocket upgrade.
CREATE TABLE native_relay_tickets (
  digest TEXT PRIMARY KEY NOT NULL,
  host_id TEXT NOT NULL REFERENCES native_hosts(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL REFERENCES native_devices(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('host', 'phone')),
  expires_at INTEGER NOT NULL,
  UNIQUE (host_id, device_id, role)
) STRICT;

CREATE INDEX native_relay_tickets_expiry ON native_relay_tickets(expires_at);
