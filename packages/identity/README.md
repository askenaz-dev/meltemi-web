# `@meltemi/identity`

The shared identity service of the Meltemi family, at `id.meltemi.dev`: sign-in with GitHub and
Google, a signed session every product can verify on its own, the account page, deletion events
to the products, and the reference verifier products use. A Cloudflare Worker of plain functions
with a D1 database and a cron trigger; it runs and is tested entirely on a laptop.

The decisions are in [`docs/decisions/0002`](../../docs/decisions/0002-shared-identity.md) and
[`0003`](../../docs/decisions/0003-family-web-on-cloudflare.md); the requirements are the
specifications `identity-sign-in`, `identity-session` and `identity-account` of the OpenSpec
change `identity-service`. This file is the contract for products and the guide for working on
the service.

## For products

A person signs in once at `id.meltemi.dev`; the browser then carries the cookie
`meltemi_session` to every host under `meltemi.dev`. A product never sees a password or a
provider token: it verifies the cookie, keeps its data by the user id (`sub`), and hears about
deleted accounts.

### Sign in and sign out

- **Sign in:** send the browser to
  `https://id.meltemi.dev/login?return_to=<URL-encoded address>`. `return_to` must be an address
  of the family: `https:`, a host that is `meltemi.dev` or ends in `.meltemi.dev`, no port, no
  credentials, at most 2048 characters; anything else is refused with the code
  `return_to.invalid` and nothing starts. Without it the person returns to the site. `?lang=en|es`
  chooses the language of the pages (otherwise `Accept-Language`).
- **Sign out:** post a plain form to `https://id.meltemi.dev/logout` with the field `return_to`
  (same rule). The service accepts an `Origin` of any host of the family and answers `403` to any
  other (and to a request with no `Origin`). `GET /logout?return_to=…` shows a confirmation page
  with that form, so a link works too. Posting the form is how a product ends a session: clearing
  the cookie by itself leaves the session live until the next hourly check or its expiry.

### The cookie and the token

`meltemi_session` is set with `Domain=meltemi.dev; Path=/; Max-Age=2592000; Secure; HttpOnly;
SameSite=Lax` and holds a JWT signed with ES256 (header `{ "alg": "ES256", "typ": "JWT", "kid": … }`):

| Claim             | Meaning                                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------------------------- |
| `iss`             | The service's address, `https://id.meltemi.dev`                                                         |
| `aud`             | Always `meltemi`                                                                                        |
| `sub`             | The user id: what a product keeps its data by                                                           |
| `sid`             | The session id, for the session check                                                                   |
| `name`, `picture` | Effective display name (saved override, else provider name) and provider picture; `picture` may be `""` |
| `email`           | The email of the identity used to sign in (`""` when the provider has none)                             |
| `email_verified`  | Whether that provider vouched for the email                                                             |
| `iat`, `exp`      | Seconds since the epoch; `exp` is `iat` plus thirty days                                                |

The public keys are at `https://id.meltemi.dev/.well-known/jwks.json` (`Cache-Control: public,
max-age=3600`), current key first. A key rotation publishes the new key first and keeps the old
one until its tokens expire (at most thirty days).

Saving a display name re-signs the current session with only `name` changed. Its `sid`, `iat`,
`exp` and all other claims remain intact, and cookie `Max-Age` uses only the remaining lifetime.
Other devices acquire the new name on their next sign-in; Identity's own account and navigation
views read the saved name immediately. Consumers must keep using `sub` for identity and permissions.

### Verifying a session

```ts
import { parseSessionCookie, sessionVerifier } from "@meltemi/identity";

const verifier = sessionVerifier({
  jwks: "https://id.meltemi.dev/.well-known/jwks.json",
});

export async function whoAmI(request: Request) {
  const token = parseSessionCookie(request.headers.get("Cookie"));
  return token ? verifier.verifySession(token) : undefined; // the claims, or undefined
}
```

The verifier has no Cloudflare dependency and runs in Node 22 and in Workers. Create one per
isolate or process, not per request: its caches belong to the instance. Options:

| Option           | Default                  | Meaning                                                                                                            |
| ---------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `jwks`           | (required)               | The key set: inline `{ keys }`, the address of a JWKS, or a function that returns one                              |
| `issuer`         | `https://id.meltemi.dev` | The token's `iss` must equal it; also where the session check goes                                                 |
| `fetch`          | `globalThis.fetch`       | Used for a JWKS address and the session check                                                                      |
| `checkSession`   | `true`                   | `true` asks `GET <issuer>/sessions/<sid>`; `false` skips the check; a function `(sid) => Promise<boolean>` decides |
| `cacheMs`        | `3600000` (one hour)     | How long a key set and each session check are kept                                                                 |
| `fetchTimeoutMs` | `5000`                   | How long the verifier waits for its own requests; a request that takes longer counts as a failure                  |

`verifySession(token, now?)` returns the claims or `undefined`. It rejects, in this order and
before any key is looked up, a token whose header `alg` is not exactly `ES256` or whose `typ` is
not `JWT`; then checks the signature (only JWKS entries with `kty` `EC`, `crv` `P-256` and `use`
`sig` are used; comparisons are constant-time), `iss`, `aud`, `exp` and `iat` (sixty seconds of
leeway), and last that the session is live. Details worth knowing:

- An unknown `kid` refetches the key set at most once a minute however many arrive.
- A session check that fails, throws or times out makes the session invalid and is **not**
  cached; an answer (`204` live, `404` gone) is kept for `cacheMs`, so revocation reaches a
  product within an hour. In Workers the cache is per isolate.
- Verifications that start together share one key-set fetch and one check per `sid`.
- A product that cannot reach the service in development passes its own `checkSession`.

### What a product must do

1. **Check `Origin` on every request that changes state.** Every host under `meltemi.dev` shares
   the cookie and is the same site for `SameSite`: a form on another host posts to yours with the
   cookie attached. A cookie alone is never consent.
2. **Never serve content a person wrote or uploaded from a host under `meltemi.dev`.** Such
   content goes to a separate registrable domain, or it could set or replace the family's cookie.
3. **Keep data by `sub`**, cache `name` and `picture` from the token, and handle the deletion
   event below. The service never sends a provider token.

### Deletion events

When a person deletes their account the service posts, to every product listed in its `PRODUCTS`
setting:

```http
POST <the product's events address>
Content-Type: application/json
Meltemi-Event-Id: evt_…
Meltemi-Signature: v1=<hex HMAC-SHA256 of the body, keyed with the product's events secret>

{"id":"evt_…","type":"user.deleted","sub":"<user id>","at":"2026-10-14T12:00:00.000Z"}
```

```ts
import { verifyEventSignature } from "@meltemi/identity";

const body = await request.text();
const genuine = await verifyEventSignature(
  secret, // EVENTS_SECRET_<PRODUCT> of the service = the product's own setting
  body,
  request.headers.get("Meltemi-Signature"),
);
```

Answer any `2xx` once the data is deleted. Delivery is at least once, so keep the ids of the events
you handled. A failed delivery (non-2xx, error, or no answer in ten seconds; a redirect counts as
a failure) is retried after 1 minute, 5 minutes, 30 minutes, 2 hours and then every 6 hours, until
seven days after the account was deleted, when the service gives up and logs the event's id and
product. Deliveries run from a cron trigger every fifteen minutes, at most 100 per run.

### The account API

A product that shows the account in its own interface reads and changes it through its own Worker,
never from the browser ([decision 0005](../../docs/decisions/0005-account-api-for-products.md)):

| Call                                       | Answers                                                                         |
| ------------------------------------------ | ------------------------------------------------------------------------------- |
| `GET /api/account`                         | The account as it is now (`AccountView`)                                        |
| `POST /api/account/unlink { provider }`    | The account; `409 identity.last` for the last provider; `400 provider.unknown`  |
| `POST /api/account/sessions/revoke-others` | The account, with the current session alone                                     |
| `POST /api/account/sessions/<sid>/revoke`  | The account; `409 session.current` for the token's own; `404 session.not-found` |

`AccountView` is `{ user: { id, name, picture }, identities: [{ provider, email, emailVerified,
handle, linkedAt }], sessions: [{ sid, label, createdAt, lastSeen, expiresAt, current }],
canUnlink }`, newest session first; `current` marks the session of the token the call carried.
Every answer is JSON with `Cache-Control: no-store`; a refusal is `{ "error": "<code>" }`.

A call carries two credentials together: the person's session token, the cookie's value, as
`Authorization: Bearer`, and the product's signature, made with the product's secret (the
`EVENTS_SECRET_<PRODUCT>` that signs its events; the product's `IDENTITY_EVENTS_SECRET`):

```ts
import { signProductRequest, type AccountView } from "@meltemi/identity";

const url = "https://id.meltemi.dev/api/account/sessions/revoke-others";
const body = "{}";
const response = await fetch(url, {
  method: "POST",
  body,
  headers: {
    ...(await signProductRequest({ product: "diagrams", secret, method: "POST", url, body })),
    Authorization: `Bearer ${sessionToken}`,
    "Content-Type": "application/json",
  },
});
const account = (await response.json()) as AccountView;
```

`signProductRequest` writes `Meltemi-Product`, `Meltemi-Timestamp` (ISO 8601, UTC) and
`Meltemi-Signature: v1=<hex HMAC-SHA256>` over `"<timestamp>\n<METHOD>\n<path and query>\n<hex
SHA-256 of the body>"`. The service refuses a call with `401 product.unauthorized` when the product
is not listed, the timestamp is more than five minutes from its clock or the signature does not
verify (without saying which), with `401 session.invalid` when the token does not verify or its
session ended, with `400 request.invalid` for a body over 8 KiB or one that is not a JSON object,
and with `429 rate.limited` past sixty calls a minute for one product and person. Cookies count for
nothing under `/api` and the service never writes a CORS header: a browser cannot call the API.

Linking a provider and deleting the account are not in the API. Send the person to
`/login?provider=<p>&link=1&return_to=<your address>` or to `/account?return_to=<your address>`: the
account page then says "Back to <your host>", keeps the address through its forms, and the page
after a deletion links back to it. A product's tests mint calls with `signedProductCall` of
`@meltemi/identity/testing`, and a fake of the service checks them with `verifyProductRequest`.

### Testing a product without the service

```ts
import { signSessionToken, testJwks, testKeys } from "@meltemi/identity/testing";
import { sessionVerifier } from "@meltemi/identity";

const keys = await testKeys(); // an ES256 pair as JWKs, with a kid
const token = await signSessionToken({ sub: "u1", name: "Ana" }, keys, new Date());
const verifier = sessionVerifier({ jwks: testJwks(keys), checkSession: false });
await verifier.verifySession(token); // { sub: "u1", name: "Ana", … }
```

`signSessionToken` fills every claim it is not given (`iss` `https://id.meltemi.dev`, `aud`
`meltemi`, a random `sid`, `iat` now, `exp` thirty days later, empty `name`, `picture` and `email`,
`email_verified` false); a claim you pass overrides its default, so pass your own `iss` and a
`picture` on your own origin when you configure another issuer. The testing module is never part of
the Worker bundle (a test checks it).

### Installing the package

The verifier and the test support are published on npm as `@meltemi/identity`, with provenance,
from this repository's release workflow:

```bash
pnpm add @meltemi/identity
```

`@meltemi/identity` exports `parseSessionCookie`, `sessionVerifier`, `verifyEventSignature`,
`signProductRequest`, `verifyProductRequest` and their types, the account API's among them;
`@meltemi/identity/testing` mints sessions, test keys and signed calls for a product's own tests and
is never imported by a Worker. The package holds `dist/` only: no part of the service.

While the verifier changes, a product can work against a checkout of this repository instead of
the published version, without committing the link:

```bash
pnpm link ../meltemi-web/packages/identity
```

Run `pnpm build` here first, and again after each change: the package's `exports` point at `dist/`.

## The routes

| Route                                                                        | What                                                                                                                                                                   |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /`                                                                      | To `/account` when signed in, else `/login`                                                                                                                            |
| `GET /login`                                                                 | The chooser (links, never forms); with `provider=github\|google` the redirect to the provider; `return_to`, `link=1` (add a provider to the signed-in account), `lang` |
| `GET /callback/github`, `GET /callback/google`                               | Finishes the flow; sets the session cookie; redirects to `return_to`                                                                                                   |
| `GET /logout`, `POST /logout`                                                | Confirmation page; ends the session and redirects                                                                                                                      |
| `GET /sessions/<sid>`                                                        | `204` when the session is live (and bumps its last seen), else `404`                                                                                                   |
| `GET /.well-known/jwks.json`                                                 | The public keys                                                                                                                                                        |
| `GET /account`                                                               | Identities, sessions and the actions; `return_to` (a product's address) adds "Back to" and is kept through the forms and link flows                                    |
| `POST /account/unlink`, `/account/sessions/revoke-others`, `/account/delete` | The account's actions; each needs `Origin` = the issuer and the page's `csrf`                                                                                          |
| `POST /account/sessions/revoke`                                              | Ends one other session (`sid`), under the same protection                                                                                                              |
| `GET /api/account`, `POST /api/account/…`                                    | [The account API](#the-account-api) for products: signed calls, JSON                                                                                                   |
| `GET /identity.css`                                                          | The stylesheet of the pages                                                                                                                                            |

Pages come in English and Spanish and carry their own Content-Security-Policy. Every refusal shows a
stable code: `provider.unknown`, `return_to.invalid`, `state.mismatch`, `provider.denied`,
`provider.unavailable`, `identity.taken`, `identity.last`, `confirm.mismatch`, `request.forbidden`,
`session.current`, `session.not-found`, `not-found` and `internal`; the API answers its codes in
JSON.

## Configuration

Variables (`wrangler.jsonc`, or `.dev.vars` in development):

| Name                                   | Meaning                                                                                                                                                                                                                                                      |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ISSUER`                               | The service's address, `https://id.meltemi.dev` (the token's `iss`)                                                                                                                                                                                          |
| `COOKIE_DOMAIN`                        | `meltemi.dev`                                                                                                                                                                                                                                                |
| `SITE_URL`                             | The family's site: the default return address and home of the privacy notice and terms                                                                                                                                                                       |
| `SESSION_PUBLIC_KEYS`                  | JSON array of public JWKs, current first                                                                                                                                                                                                                     |
| `PRODUCTS`                             | JSON array of `{ "name", "events" }`; Meltemi Diagrams is `{"name":"diagrams","events":"https://diagrams.meltemi.dev/_identity/events"}` and its staging twin `{"name":"diagrams-staging","events":"https://staging.diagrams.meltemi.dev/_identity/events"}` |
| `GITHUB_CLIENT_ID`, `GOOGLE_CLIENT_ID` | The OAuth apps' ids                                                                                                                                                                                                                                          |
| `DEV`, `DEV_ORIGINS`                   | Development mode and its origins; **only in `.dev.vars`, never in `wrangler.jsonc`**                                                                                                                                                                         |

Secrets (never in a file that is committed). In production each one is a secret of the family's
Secrets Store, declared and given its value by Terraform (`packages/infra`), and bound in
`wrangler.jsonc` under `secrets_store_secrets` as `<NAME>_STORE`; the Worker's entry
(`src/secrets.ts`) reads every such binding once per isolate into `<NAME>`, so the handlers read a
string. In development `.dev.vars` gives the strings, and a string always wins over a binding.
Nobody runs `wrangler secret put`. A service with no `SESSION_PRIVATE_KEY` or no `STATE_SECRET`
answers `500` and names the setting in the log, never on the page.

| Name                                           | Meaning                                                                                                                                                                                                                                                    |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GITHUB_CLIENT_SECRET`, `GOOGLE_CLIENT_SECRET` | The OAuth apps' secrets                                                                                                                                                                                                                                    |
| `SESSION_PRIVATE_KEY`                          | The private JWK (with `kid`) that signs sessions                                                                                                                                                                                                           |
| `STATE_SECRET`                                 | Signs the `meltemi_oauth` cookie and the account forms' `csrf`                                                                                                                                                                                             |
| `ADMIN_SUBS`                                   | The existing family owner allowlist, by exact identity `sub`; only those owners control documentation AI. Empty or absent means nobody.                                                                                                                    |
| `EVENTS_SECRET_<PRODUCT>`                      | The product's secret: signs its events and checks its calls to the account API; the name upper-cased, hyphens as underscores (`EVENTS_SECRET_DIAGRAMS`, `EVENTS_SECRET_DIAGRAMS_STAGING`). The product's own `IDENTITY_EVENTS_SECRET` holds the same value |

`pnpm identity:keys` prints a new signing pair and writes nothing to a file. To rotate, set the new
private key as `SESSION_PRIVATE_KEY` and put its public key **first** in `SESSION_PUBLIC_KEYS`,
keeping the old public key there for thirty days.

## Native device access pilot

Use a separate Identity pilot Worker with an HTTPS origin and OAuth callbacks
registered for that environment. The private Workspace owns that environment.
Apply the two native D1 migrations to the pilot database, bind the
`NativeRelay` Durable Object there, then set `NATIVE_REMOTE_ENABLED=true` on the
pilot Worker. Build both clients with the pilot origin in
`MELTEMI_REMOTE_ORIGIN`. The production deploy configuration keeps the pilot
routes disabled and leaves the relay unbound.

The account holder approves each installation in the browser. Identity holds
authorization attempts for ten minutes and native grants for up to seven days.
D1 stores token digests, installation names, account and device identifiers,
expiry times and the enrolled host identifier derived from the desktop's
public SSH key. It only stores digests of the single-use relay tickets, each
valid for 30 seconds. Expired records are pruned by the next scheduled cleanup.
Deleting an account cascades to its native authorizations and devices.

The relay pairs two installations on the same account. It retains connection
attachments while a WebSocket is active and forwards binary frames carrying
the encrypted SSH stream. Events, files and agent credentials remain on the
user's equipment. For a local test, enable the flag in the development
environment and apply the migrations with Wrangler's local D1 database.

## Working on the service

Nothing here needs the cloud. From `C:\meltemi\repositories\web`:

```bash
pnpm install
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

Every test runs in Node with an in-memory store (and the D1 store over `node:sqlite`), generated
keys, a fake clock and stub providers; none opens a network connection.

### Signing in with GitHub and Google on this machine

This is the manual check before archiving the change (tasks 2.6, 2.8 and 5.2):

1. **Register two development OAuth apps** (the owner's accounts): at GitHub, _Settings › Developer
   settings › OAuth Apps_, with the callback `http://localhost:8787/callback/github`; at Google
   Cloud, _APIs & Services › Credentials › OAuth client ID_ (web application) with the authorized
   redirect URI `http://localhost:8787/callback/google` and a consent screen whose scopes are
   `openid`, `email` and `profile`.
2. `cp packages/identity/.dev.vars.example packages/identity/.dev.vars` and fill it in: the two
   client ids and secrets; `pnpm identity:keys` for `SESSION_PRIVATE_KEY` and
   `SESSION_PUBLIC_KEYS`; any long random text for `STATE_SECRET` and `EVENTS_SECRET_DIAGRAMS`.
   `.dev.vars` is ignored by Git.
3. `pnpm identity:migrate --local` (answer `y`): creates the local D1 under
   `packages/identity/.wrangler/state`.
4. `pnpm identity:dev` serves `http://localhost:8787`.
5. In Edge or Chrome open
   `http://localhost:8787/login?return_to=http://localhost:8787/account`, choose a provider and
   approve. You land on the account page; the developer tools show the cookie `meltemi_session`
   (`HttpOnly`, `SameSite=Lax`, no `Domain` in development).
6. Sign in with the other provider too, and from the account page link and unlink it; check
   _Sign out of other devices_ in a second browser.
7. Open `http://localhost:8787/logout?return_to=http://localhost:8787/login`, confirm, and check
   that you land on `/login` with the cookie gone.
8. To watch a deletion event arrive, serve something on `http://localhost:8788/_identity/events`
   (Meltemi Diagrams will), delete an account, restart the service as
   `pnpm identity:dev --test-scheduled` and visit
   `http://localhost:8787/__scheduled?cron=*/15+*+*+*+*`: that runs the cron trigger, which
   posts the signed event.

In development mode (`DEV=true`) cookies have no `Domain` and no `Secure` on `http:`, the origins
of `DEV_ORIGINS` and the service's own origin are accepted as return addresses and `Origin`s, and
the pages' `form-action` lists them.

## Documentation AI control

The service owners listed by identity `sub` in the family's existing `ADMIN_SUBS` secret can
open `/admin/docs-ai?lang=en` or `?lang=es`, also linked from their account page. Other accounts
have no administration link and receive `404`. Sign-in returns an anonymous visitor directly
to this page. No API bearer token authorizes an administration action.

The two forms explicitly enable or pause **Ask the docs**. Each POST checks the live session
and user rows, the owner's `sub`, the identity service's own `Origin` and a session-bound CSRF
token. A revoked session loses access immediately. The setting is saved before the action is
acknowledged and survives deployments; its migration seeds enabled only when the row does not
already exist. It is independent of an account, so deleting one does not turn AI back on.

`GET /api/docs-ai` publicly returns only `{ "enabled": true }` or `{ "enabled": false }`, with
`Cache-Control: no-store`. A missing or unreadable setting returns a non-200 response, never an enabled default.
The documentation Worker and its embedding build check this control before new AI calls; the
guides and page search stay available. An already running AI request may finish after a pause.
This switch is an operating control, not a spending budget.

## What the service holds

Six tables (`migrations/0001_identity.sql` through `0003_account_preferences.sql`), all `STRICT`:

| Table              | Columns                                                                                                    |
| ------------------ | ---------------------------------------------------------------------------------------------------------- |
| `users`            | `id`, `name`, `picture`, `created_at`                                                                      |
| `identities`       | `provider`, `provider_id`, `user_id`, `email`, `email_verified`, `verified_at`, `handle`, `linked_at`      |
| `sessions`         | `sid`, `user_id`, `created_at`, `last_seen`, `expires_at`, `label`, `revoked_at`                           |
| `outbox`           | `id`, `product`, `body`, `created_at`, `attempts`, `next_at`, `delivered_at`, `failed_at`                  |
| `docs_ai_settings` | `id` (the single row `1`), `enabled` (`0` or `1`)                                                          |
| `user_preferences` | `user_id`, nullable `display_name`, `theme` (`system`, `light`, `dark`), `language` (`system`, `en`, `es`) |

`verified_at` is the time the provider last reported the email verified (`NULL` while it is not);
an email only joins two identities into one account when it was verified within the last ninety
days. A session `label` is a coarse family such as `Edge on Windows`.

The service **never** stores a provider token (an access token is used once to read the profile and
dropped), a raw `User-Agent` (only the label above), a password (there are none), or an analytics
record. Deleting an account removes its user, preferences, identities and sessions in one step and queues the
deletion events; the outbox keeps its events until they are delivered or given up. Sessions that
ended more than seven days ago are removed by the scheduled run.

## Layout

```
packages/identity/
├── wrangler.jsonc          main, D1 binding DB, cron */15, vars (no DEV, no secrets)
├── .dev.vars.example       every name of Env with development values; copy to .dev.vars (ignored)
├── migrations/             account tables and the persistent documentation AI switch
├── scripts/keys.mjs        pnpm identity:keys: an ES256 pair as JWKs (prints, writes nothing)
├── tsconfig.build.json     pnpm build: dist/ (verify.js, testing.js and their .d.ts), what exports point at
├── src/
│   ├── worker.ts           the Cloudflare entry (fetch, scheduled)
│   ├── handler.ts          identity(request, env, deps): the routes
│   ├── routes/             one module per route; providers/ github.ts, google.ts
│   ├── resolve.ts  session.ts  jwt.ts  events.ts  forms.ts  return-to.ts  config.ts
│   ├── store/              types.ts, memory.ts, d1.ts
│   ├── pages/  messages/   HTML pages and the en/es catalogs
│   ├── verify.ts           the reference verifier (package main export, no Cloudflare dependency)
│   └── testing.ts          @meltemi/identity/testing: keys and a signer for products' tests
└── test/                   vitest, in-memory and node:sqlite stores, stub providers, generated keys
```
