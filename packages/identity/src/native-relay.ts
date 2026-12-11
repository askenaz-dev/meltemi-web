import type { Env } from "./env.js";

interface Link {
  role: "host" | "phone";
  deviceId: string;
  host: string;
  userId: string;
  paired: boolean;
}

interface RelaySocket extends WebSocket {
  serializeAttachment(link: Link): void;
  deserializeAttachment(): Link;
}

interface RelayState {
  acceptWebSocket(socket: RelaySocket): void;
  getWebSockets(): RelaySocket[];
  storage: { setAlarm(at: number): Promise<void> };
}

declare const WebSocketPair: new () => { 0: WebSocket; 1: RelaySocket };

const MAX_PACKET = 64 * 1024;
const AUTHORIZATION_CHECK_MS = 10_000;

export class NativeRelay {
  constructor(
    private readonly ctx: RelayState,
    private readonly env: Env,
  ) {}

  private peers(socket: RelaySocket): RelaySocket[] {
    return this.ctx
      .getWebSockets()
      .filter((candidate) => candidate !== socket && candidate.readyState === WebSocket.OPEN);
  }

  private closeAll(reason: string) {
    for (const socket of this.ctx.getWebSockets()) {
      try {
        socket.close(1008, reason);
      } catch {
        /* Already closed. */
      }
    }
  }

  async fetch(request: Request): Promise<Response> {
    if (new URL(request.url).pathname === "/disable") {
      this.closeAll("Access disabled");
      return new Response(null, { status: 204 });
    }
    const role = request.headers.get("X-Role");
    const deviceId = request.headers.get("X-Device");
    const host = request.headers.get("X-Host");
    const userId = request.headers.get("X-User");
    if ((role !== "host" && role !== "phone") || !deviceId || !host || !userId) {
      return new Response(null, { status: 403 });
    }
    const sockets = this.ctx.getWebSockets();
    const counter = sockets.find((socket) => {
      const link = socket.deserializeAttachment();
      return (
        socket.readyState === WebSocket.OPEN &&
        link.role === "host" &&
        link.userId === userId &&
        !link.paired
      );
    });
    if (role === "phone" && !counter) return new Response(null, { status: 409 });
    if (role === "host" && sockets.some((socket) => socket.readyState === WebSocket.OPEN)) {
      return new Response(null, { status: 409 });
    }

    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({
      role,
      deviceId,
      host,
      userId,
      paired: Boolean(counter),
    } satisfies Link);
    if (counter) {
      counter.serializeAttachment({
        ...counter.deserializeAttachment(),
        paired: true,
      } satisfies Link);
      counter.send("ready");
      server.send("ready");
    }
    await this.ctx.storage.setAlarm(Date.now() + AUTHORIZATION_CHECK_MS);
    const upgrade: ResponseInit & { webSocket: WebSocket } = { status: 101, webSocket: client };
    return new Response(null, upgrade);
  }

  webSocketMessage(socket: RelaySocket, message: string | ArrayBuffer): void {
    const source = socket.deserializeAttachment();
    const other = this.peers(socket)[0];
    if (
      !source.paired ||
      !other ||
      typeof message === "string" ||
      message.byteLength > MAX_PACKET
    ) {
      this.closeAll("Invalid relay message");
      return;
    }
    try {
      other.send(message);
    } catch {
      this.closeAll("Peer went away");
    }
  }

  webSocketClose(socket: RelaySocket): void {
    if (!socket.deserializeAttachment()?.paired) return;
    for (const other of this.peers(socket)) {
      const link = other.deserializeAttachment();
      if (link.paired) other.close(1000, "Peer disconnected");
    }
  }

  webSocketError(): void {
    this.closeAll("Peer unavailable");
  }

  async alarm(): Promise<void> {
    const sockets = this.ctx
      .getWebSockets()
      .filter((socket) => socket.readyState === WebSocket.OPEN);
    if (sockets.length === 0) return;
    try {
      const now = Math.floor(Date.now() / 1000);
      for (const socket of sockets) {
        const link = socket.deserializeAttachment();
        const valid = await this.env.DB.prepare(
          "SELECT d.id FROM native_devices AS d JOIN native_hosts AS h ON h.id = ?" +
            " JOIN native_devices AS o ON o.id = h.device_id AND o.user_id = d.user_id" +
            " WHERE d.id = ? AND d.user_id = ? AND d.expires_at > ? AND o.expires_at > ?" +
            " AND (h.device_id = d.id) = ?",
        )
          .bind(link.host, link.deviceId, link.userId, now, now, link.role === "host" ? 1 : 0)
          .first();
        if (!valid) {
          this.closeAll("Authorization revoked");
          return;
        }
      }
      await this.ctx.storage.setAlarm(Date.now() + AUTHORIZATION_CHECK_MS);
    } catch (error) {
      this.closeAll("Authorization unavailable");
      throw error;
    }
  }
}
