-- Native device authorization. Browser cookies and API credentials have separate lifecycles.
CREATE TABLE native_attempts (
  id TEXT PRIMARY KEY NOT NULL,
  user_code TEXT NOT NULL UNIQUE,
  challenge TEXT NOT NULL,
  device_name TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  consumed INTEGER NOT NULL DEFAULT 0 CHECK (consumed IN (0, 1))
) STRICT;

CREATE INDEX native_attempts_expiry ON native_attempts(expires_at);

CREATE TABLE native_devices (
  id TEXT PRIMARY KEY NOT NULL,
  attempt_id TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL
) STRICT;

CREATE INDEX native_devices_user ON native_devices(user_id);
CREATE INDEX native_devices_expiry ON native_devices(expires_at);
