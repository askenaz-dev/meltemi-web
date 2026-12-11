import { describe, expect, it } from "vitest";
import { base64url, sha256 } from "../src/crypto.js";
import type { Env } from "../src/env.js";
import { d1Store } from "../src/store/d1.js";
import { harness, signedInPerson, type Harness, type SeededPerson } from "./support/index.js";
import { formPost } from "./support/account.js";
import { openDatabase, sqliteAvailable } from "./support/sqlite.js";

const APPROVE = "/native/approve";
const ACCOUNT = "/api/native/account";
const HOST = "a".repeat(64);
const registration = `/api/native/hosts/${HOST}`;

function post(h: Harness, path: string, input: object) {
  return h.request("/api/native/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

async function start(h: Harness, letter: string) {
  const verifier = letter.repeat(43);
  const challenge = base64url(await sha256(verifier));
  const response = await post(h, "start", { challenge, deviceName: "Meltemi test" });
  expect(response.status).toBe(200);
  const result = (await response.json()) as {
    deviceCode: string;
    userCode: string;
    verificationUri: string;
  };
  const query = "?code=" + result.userCode;
  expect(new URL(result.verificationUri).pathname).toBe(APPROVE);
  return {
    ...result,
    query,
    exchange: (proof = verifier) =>
      post(h, "exchange", { deviceCode: result.deviceCode, verifier: proof }),
  };
}

function approve(h: Harness, as: SeededPerson, query: string) {
  return formPost(h, APPROVE, { as, query });
}

async function signIn(h: Harness, person: SeededPerson, letter: string) {
  const attempt = await start(h, letter);
  expect((await approve(h, person, attempt.query)).status).toBe(200);
  const response = await attempt.exchange();
  expect(response.status).toBe(200);
  const grant = (await response.json()) as { accessToken: string; deviceId: string };
  return { Authorization: "Bearer " + grant.accessToken };
}

describe.skipIf(!sqliteAvailable)("native Identity and relay authorization", () => {
  it("requires browser consent, binds the exchange to the verifier and issues a revocable grant once", async () => {
    const db = openDatabase();
    try {
      const h = await harness({
        env: { DB: db, NATIVE_REMOTE_ENABLED: "true" },
        store: d1Store(db),
      });
      const person = await signedInPerson(h);
      const attempt = await start(h, "a");

      expect((await attempt.exchange()).status).toBe(409);
      const anonymous = await h.request(attempt.verificationUri);
      expect(anonymous.status).toBe(302);
      const location = anonymous.headers.get("Location") ?? "";
      expect(new URL(location, h.env.ISSUER).searchParams.get("return_to")).toBe(
        attempt.verificationUri,
      );
      expect((await h.request(location)).status).toBe(200);
      expect(
        (await formPost(h, APPROVE, { as: person, query: attempt.query, csrf: null })).status,
      ).toBe(403);
      expect((await approve(h, person, attempt.query)).status).toBe(200);
      expect((await attempt.exchange("b".repeat(43))).status).toBe(400);

      const results = await Promise.all([attempt.exchange(), attempt.exchange()]);
      expect(results.map((result) => result.status).sort()).toEqual([200, 400]);
      const grant = (await results.find((result) => result.ok)!.json()) as {
        accessToken: string;
        deviceId: string;
      };
      const headers = { Authorization: "Bearer " + grant.accessToken };
      expect((await h.request(ACCOUNT, { headers: { Cookie: person.cookie } })).status).toBe(401);
      expect(await (await h.request(ACCOUNT, { headers })).json()).toMatchObject({
        id: grant.deviceId,
        name: person.user.name,
      });
      expect((await h.request(ACCOUNT, { method: "DELETE", headers })).status).toBe(200);
      expect((await h.request(ACCOUNT, { headers })).status).toBe(401);
    } finally {
      db.close();
    }
  });

  it("only routes a signed-in phone to its account's registered host", async () => {
    const db = openDatabase();
    try {
      const forwarded: Request[] = [];
      const relay = {
        idFromName: (name: string) => ({ name }),
        get: () => ({
          fetch: async (request: Request | string) => {
            forwarded.push(new Request(request));
            return new Response(null, { status: 204 });
          },
        }),
      } satisfies Env["NATIVE_RELAY"];
      const h = await harness({
        env: { DB: db, NATIVE_REMOTE_ENABLED: "true", NATIVE_RELAY: relay },
        store: d1Store(db),
      });
      const ana = await signedInPerson(h);
      const other = await signedInPerson(h, { email: "other@example.net" });
      const desktop = await signIn(h, ana, "a");
      const phone = await signIn(h, ana, "b");
      const stranger = await signIn(h, other, "c");
      const replacement = await signIn(h, ana, "d");
      const issue = (role: string, headers: Record<string, string>) =>
        h.request("/api/native/relay/" + HOST + "/" + role, { method: "POST", headers });
      const request = (role: string, headers: Record<string, string>) =>
        h.request("/api/native/relay/" + HOST + "/" + role, {
          headers: { ...headers, Upgrade: "websocket" },
        });
      const ticket = async (role: string, headers: Record<string, string>) => {
        const answer = await issue(role, headers);
        expect(answer.status).toBe(200);
        const { ticket } = (await answer.json()) as { ticket: string };
        return { Authorization: "Bearer " + ticket };
      };

      expect((await issue("phone", phone)).status).toBe(403);
      expect((await h.request(registration, { method: "POST", headers: desktop })).status).toBe(
        204,
      );
      expect((await h.request(registration, { method: "POST", headers: stranger })).status).toBe(
        409,
      );
      expect((await h.request(registration, { method: "DELETE", headers: stranger })).status).toBe(
        404,
      );
      expect((await issue("phone", stranger)).status).toBe(403);
      expect((await issue("host", phone)).status).toBe(403);
      expect((await request("host", desktop)).status).toBe(401);
      expect((await request("host", await ticket("host", desktop))).status).toBe(204);
      const phoneTicket = await ticket("phone", phone);
      expect((await request("host", phoneTicket)).status).toBe(401);
      const attempts = await Promise.all([
        request("phone", phoneTicket),
        request("phone", phoneTicket),
      ]);
      expect(attempts.map((answer) => answer.status).sort()).toEqual([204, 401]);
      const expired = await ticket("phone", phone);
      h.clock.advance(31_000);
      expect((await request("phone", expired)).status).toBe(401);
      expect(forwarded.map((req) => req.headers.get("X-Role"))).toEqual(["host", "phone"]);
      expect(forwarded[1]?.headers.has("Authorization")).toBe(false);

      expect((await h.request(registration, { method: "POST", headers: replacement })).status).toBe(
        204,
      );
      expect((await issue("host", desktop)).status).toBe(403);
      expect((await request("host", await ticket("host", replacement))).status).toBe(204);
      expect(
        (await h.request(registration, { method: "DELETE", headers: replacement })).status,
      ).toBe(204);
      expect((await issue("phone", phone)).status).toBe(403);
      expect(new URL(forwarded.at(-1)!.url).pathname).toBe("/disable");
    } finally {
      db.close();
    }
  });

  it("keeps the native surface disabled unless the environment opts in", async () => {
    const h = await harness();
    expect((await h.request(ACCOUNT)).status).toBe(404);
    expect((await post(h, "start", {})).status).toBe(404);
  });
});
