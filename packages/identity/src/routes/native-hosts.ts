import type { Ctx } from "../context.js";
import { hex, randomToken, sha256 } from "../crypto.js";
import type { D1Like } from "../env.js";
import { bearer, nativeDevice } from "./native.js";

const HOST_ID = /^[a-f0-9]{64}$/;

interface HostRow {
  deviceId: string;
  userId: string;
  expiresAt: number;
}

async function owner(db: D1Like, id: string): Promise<HostRow | null> {
  return db
    .prepare(
      "SELECT device_id AS deviceId, user_id AS userId, expires_at AS expiresAt FROM native_hosts" +
        " JOIN native_devices ON native_devices.id = native_hosts.device_id WHERE native_hosts.id = ?",
    )
    .bind(id)
    .first<HostRow>();
}

export async function nativeHost(ctx: Ctx): Promise<Response> {
  const device = await nativeDevice(ctx);
  if (!device) return new Response(null, { status: 401 });
  const id = ctx.params.host ?? "";
  if (!HOST_ID.test(id)) return new Response(null, { status: 400 });
  if (ctx.request.method === "DELETE") {
    const deleted = await ctx.env.DB.prepare(
      "DELETE FROM native_hosts WHERE id = ? AND device_id = ?",
    )
      .bind(id, device.id)
      .run();
    if (deleted.meta?.changes !== 1) return new Response(null, { status: 404 });
    await ctx.env.NATIVE_RELAY?.get(ctx.env.NATIVE_RELAY.idFromName(id)).fetch(
      "https://native-relay/disable",
    );
    return new Response(null, { status: 204 });
  }
  await ctx.env.DB.prepare(
    "INSERT INTO native_hosts(id, device_id) VALUES(?, ?)" +
      " ON CONFLICT(id) DO UPDATE SET device_id = excluded.device_id" +
      " WHERE (SELECT user_id FROM native_devices WHERE id = native_hosts.device_id) = ?",
  )
    .bind(id, device.id, device.userId)
    .run();
  return new Response(null, {
    status: (await owner(ctx.env.DB, id))?.deviceId === device.id ? 204 : 409,
  });
}

const TICKET_SECONDS = 30;

export async function issueRelayTicket(ctx: Ctx): Promise<Response> {
  if (!ctx.env.NATIVE_RELAY) return new Response(null, { status: 503 });
  const device = await nativeDevice(ctx);
  if (!device) return new Response(null, { status: 401 });
  const host = ctx.params.host ?? "";
  const role = ctx.params.role;
  const now = Math.floor(ctx.deps.now().getTime() / 1000);
  const row = HOST_ID.test(host) ? await owner(ctx.env.DB, host) : null;
  if (
    !row ||
    row.expiresAt <= now ||
    row.userId !== device.userId ||
    (role === "host" ? row.deviceId !== device.id : role !== "phone" || row.deviceId === device.id)
  ) {
    return new Response(null, { status: 403 });
  }
  const ticket = randomToken(ctx.deps.randomBytes);
  await ctx.env.DB.prepare(
    "INSERT INTO native_relay_tickets(digest, host_id, device_id, role, expires_at) VALUES(?, ?, ?, ?, ?)" +
      " ON CONFLICT(host_id, device_id, role) DO UPDATE SET digest = excluded.digest, expires_at = excluded.expires_at",
  )
    .bind(hex(await sha256(ticket)), host, device.id, role, now + TICKET_SECONDS)
    .run();
  return Response.json({ ticket }, { headers: { "Cache-Control": "no-store" } });
}

/** An atomic delete gives one WebSocket upgrade the ticket, even under concurrent requests. */
export async function connectNativeRelay(ctx: Ctx): Promise<Response> {
  if (ctx.request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
    return new Response(null, { status: 426 });
  }
  const namespace = ctx.env.NATIVE_RELAY;
  if (!namespace) return new Response(null, { status: 503 });
  const ticket = bearer(ctx.request);
  const host = ctx.params.host ?? "";
  const role = ctx.params.role;
  if (!ticket || !HOST_ID.test(host) || (role !== "host" && role !== "phone")) {
    return new Response(null, { status: 401 });
  }
  const now = Math.floor(ctx.deps.now().getTime() / 1000);
  const grant = await ctx.env.DB.prepare(
    "DELETE FROM native_relay_tickets AS t WHERE digest = ? AND host_id = ? AND role = ? AND expires_at > ?" +
      " AND EXISTS (SELECT 1 FROM native_hosts AS h" +
      " JOIN native_devices AS owner ON owner.id = h.device_id" +
      " JOIN native_devices AS d ON d.id = t.device_id AND d.user_id = owner.user_id" +
      " WHERE h.id = t.host_id AND owner.expires_at > ? AND d.expires_at > ? AND (h.device_id = d.id) = ?)" +
      " RETURNING device_id AS deviceId, (SELECT user_id FROM native_devices WHERE id = device_id) AS userId",
  )
    .bind(hex(await sha256(ticket)), host, role, now, now, now, role === "host" ? 1 : 0)
    .first<{ deviceId: string; userId: string }>();
  if (!grant) return new Response(null, { status: 401 });

  const safe = new Request("https://native-relay/connect", {
    headers: {
      Upgrade: "websocket",
      "X-Role": role,
      "X-Device": grant.deviceId,
      "X-Host": host,
      "X-User": grant.userId,
    },
  });
  return namespace.get(namespace.idFromName(host)).fetch(safe);
}
