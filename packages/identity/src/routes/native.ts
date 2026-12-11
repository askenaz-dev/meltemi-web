import type { Ctx } from "../context.js";
import { base64url, hex, sha256, randomToken } from "../crypto.js";
import { checkAccountForm, csrfToken } from "../forms.js";
import { readBody, redirect } from "../http.js";
import { callLimits } from "../limits.js";
import { esc, renderPage } from "../pages/layout.js";
import { currentSession } from "../session.js";

const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/;
const USER_CODE = /^[A-F0-9]{16}$/;
const DEVICE_SECONDS = 7 * 24 * 3600;
const ATTEMPT_SECONDS = 600;
const MAX_BODY_BYTES = 4096;
const startLimits = callLimits(12);

export interface NativeDevice {
  id: string;
  userId: string;
  name: string;
  expiresAt: number;
}

interface Attempt {
  device_name: string;
  user_id: string | null;
}

function unix(ctx: Ctx): number {
  return Math.floor(ctx.deps.now().getTime() / 1000);
}

function json(value: unknown, status = 200): Response {
  return Response.json(value, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

async function body(request: Request): Promise<Record<string, unknown>> {
  if (!/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type") ?? "")) return {};
  try {
    const value: unknown = JSON.parse((await readBody(request, MAX_BODY_BYTES)) ?? "null");
    return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function bearer(request: Request): string | undefined {
  return request.headers.get("Authorization")?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
}

export async function nativeDevice(ctx: Ctx): Promise<NativeDevice | null> {
  const token = bearer(ctx.request);
  if (!token) return null;
  return ctx.env.DB.prepare(
    "SELECT id, user_id AS userId, name, expires_at AS expiresAt FROM native_devices WHERE token_hash = ? AND expires_at > ?",
  )
    .bind(hex(await sha256(token)), unix(ctx))
    .first<NativeDevice>();
}

export async function nativeCleanup(ctx: Pick<Ctx, "env" | "deps">): Promise<void> {
  if (ctx.env.NATIVE_REMOTE_ENABLED !== "true") return;
  const now = Math.floor(ctx.deps.now().getTime() / 1000);
  await ctx.env.DB.batch([
    ctx.env.DB.prepare("DELETE FROM native_relay_tickets WHERE expires_at <= ?").bind(now),
    ctx.env.DB.prepare("DELETE FROM native_attempts WHERE expires_at <= ?").bind(now),
    ctx.env.DB.prepare("DELETE FROM native_devices WHERE expires_at <= ?").bind(now),
  ]);
}

export async function nativeStart(ctx: Ctx): Promise<Response> {
  // Cloudflare sets this header. It is used only by the isolate's short-lived throttle.
  const ip = ctx.request.headers.get("CF-Connecting-IP") ?? "";
  if (ip && !startLimits.allow(ip, ctx.deps.now().getTime())) {
    return json({ error: "too_many_attempts" }, 429);
  }
  const { challenge, deviceName } = await body(ctx.request);
  if (
    typeof challenge !== "string" ||
    !CHALLENGE.test(challenge) ||
    typeof deviceName !== "string" ||
    !deviceName.trim() ||
    deviceName.length > 80 ||
    /[\p{Cc}\p{Cf}]/u.test(deviceName)
  ) {
    return json({ error: "invalid_request" }, 400);
  }

  const deviceCode = randomToken(ctx.deps.randomBytes);
  const userCode = hex(ctx.deps.randomBytes(8)).toUpperCase();
  const started = await ctx.env.DB.prepare(
    "INSERT INTO native_attempts (id, user_code, challenge, device_name, expires_at)" +
      " SELECT ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM native_attempts WHERE challenge = ? AND expires_at > ?) = 0",
  )
    .bind(
      hex(await sha256(deviceCode)),
      userCode,
      challenge,
      deviceName.trim(),
      unix(ctx) + ATTEMPT_SECONDS,
      challenge,
      unix(ctx),
    )
    .run();
  if (started.meta?.changes !== 1) return json({ error: "authorization_in_progress" }, 409);
  const url = new URL("/native/approve", ctx.config.issuer);
  url.searchParams.set("code", userCode);
  url.searchParams.set("lang", ctx.lang);
  return json({
    deviceCode,
    userCode,
    verificationUri: url.href,
    interval: 5,
    expiresIn: ATTEMPT_SECONDS,
  });
}

export async function nativeApprove(ctx: Ctx): Promise<Response> {
  const code = ctx.url.searchParams.get("code") ?? "";
  const words =
    ctx.lang === "es"
      ? {
          expired: "La invitación caducó. Inicia sesión de nuevo desde la app.",
          title: "Vincular una instalación de Meltemi",
          verify: "Comprueba que este código coincide con el que muestra tu app.",
          success: "Dispositivo autorizado. Vuelve a la app Meltemi.",
          button: "Autorizar dispositivo",
          account: "Cuenta",
        }
      : {
          expired: "The invitation expired. Start sign-in again from the app.",
          title: "Link a Meltemi installation",
          verify: "Check that this code matches the one in your app.",
          success: "Device authorized. Return to the Meltemi app.",
          button: "Authorize device",
          account: "Account",
        };
  const page = (content: string, status = 200) =>
    renderPage(ctx, { title: words.title, body: content, status, personal: true });
  const expired = () => page("<h1>" + esc(words.expired) + "</h1>", 410);
  if (!USER_CODE.test(code)) return expired();
  const attempt = await ctx.env.DB.prepare(
    "SELECT device_name, user_id FROM native_attempts WHERE user_code = ? AND expires_at > ? AND consumed = 0",
  )
    .bind(code, unix(ctx))
    .first<Attempt>();
  if (!attempt || attempt.user_id) return expired();

  const account = await currentSession(ctx);
  if (!account) {
    if (ctx.request.method !== "GET") return page("<h1>" + esc(words.expired) + "</h1>", 401);
    const back = new URL("/native/approve", ctx.config.issuer);
    back.searchParams.set("code", code);
    back.searchParams.set("lang", ctx.lang);
    return redirect("/login?return_to=" + encodeURIComponent(back.href) + "&lang=" + ctx.lang);
  }

  if (ctx.request.method === "POST") {
    if (
      !/^application\/x-www-form-urlencoded(?:;|$)/i.test(
        ctx.request.headers.get("Content-Type") ?? "",
      )
    ) {
      return page("<h1>" + esc(words.expired) + "</h1>", 400);
    }
    const text = await readBody(ctx.request, MAX_BODY_BYTES).catch(() => undefined);
    if (text === undefined) return page("<h1>" + esc(words.expired) + "</h1>", 400);
    const form = new FormData();
    for (const [name, value] of new URLSearchParams(text)) form.append(name, value);
    const forbidden = await checkAccountForm(ctx, account, form);
    if (forbidden) return forbidden;
    const updated = await ctx.env.DB.prepare(
      "UPDATE native_attempts SET user_id = ? WHERE user_code = ? AND expires_at > ? AND user_id IS NULL AND consumed = 0",
    )
      .bind(account.user.id, code, unix(ctx))
      .run();
    return updated.meta?.changes === 1 ? page("<h1>" + esc(words.success) + "</h1>") : expired();
  }

  const csrf = await csrfToken(ctx, account.session.sid);
  return page(
    "<h1>" +
      esc(words.title) +
      "</h1><p>" +
      esc(words.account) +
      " · " +
      esc(account.user.name) +
      "</p><p>" +
      esc(attempt.device_name) +
      "</p><p>" +
      esc(words.verify) +
      "</p><p><code>" +
      esc(code) +
      '</code></p><form method="post">' +
      '<input type="hidden" name="csrf" value="' +
      esc(csrf) +
      '"><button type="submit">' +
      esc(words.button) +
      "</button></form>",
  );
}

export async function nativeExchange(ctx: Ctx): Promise<Response> {
  const { deviceCode, verifier } = await body(ctx.request);
  if (
    typeof deviceCode !== "string" ||
    !CHALLENGE.test(deviceCode) ||
    typeof verifier !== "string" ||
    !VERIFIER.test(verifier)
  ) {
    return json({ error: "invalid_grant" }, 400);
  }
  const id = hex(await sha256(deviceCode));
  const challenge = base64url(await sha256(verifier));
  const at = unix(ctx);
  const attempt = await ctx.env.DB.prepare(
    "SELECT device_name, user_id FROM native_attempts WHERE id = ? AND challenge = ? AND expires_at > ? AND consumed = 0",
  )
    .bind(id, challenge, at)
    .first<Attempt>();
  if (!attempt) return json({ error: "invalid_grant" }, 400);
  if (!attempt.user_id) return json({ error: "authorization_pending" }, 409);

  const accessToken = randomToken(ctx.deps.randomBytes);
  const deviceId = randomToken(ctx.deps.randomBytes, 16);
  const expiresAt = at + DEVICE_SECONDS;
  const [inserted] = (await ctx.env.DB.batch([
    ctx.env.DB.prepare(
      "INSERT OR IGNORE INTO native_devices(id, attempt_id, user_id, name, token_hash, expires_at)" +
        " SELECT ?, id, user_id, device_name, ?, ? FROM native_attempts" +
        " WHERE id = ? AND challenge = ? AND expires_at > ? AND consumed = 0 AND user_id IS NOT NULL",
    ).bind(deviceId, hex(await sha256(accessToken)), expiresAt, id, challenge, at),
    ctx.env.DB.prepare(
      "UPDATE native_attempts SET consumed = 1 WHERE id = ? AND EXISTS (SELECT 1 FROM native_devices WHERE id = ? AND attempt_id = ?)",
    ).bind(id, deviceId, id),
  ])) as [{ meta?: { changes?: number } }, unknown];
  if (inserted.meta?.changes !== 1) return json({ error: "invalid_grant" }, 400);

  return json({ accessToken, deviceId, expiresAt });
}

export async function nativeAccount(ctx: Ctx): Promise<Response> {
  const device = await nativeDevice(ctx);
  if (!device) return json({ error: "invalid_token" }, 401);
  if (ctx.request.method === "DELETE") {
    await ctx.env.DB.prepare("DELETE FROM native_devices WHERE id = ?").bind(device.id).run();
    return json({ revoked: true });
  }
  const user = await ctx.deps.store.userById(device.userId);
  if (!user) return json({ error: "invalid_token" }, 401);
  return json({ id: device.id, name: user.name, expiresAt: device.expiresAt });
}
