# Backend: sign-in and sync transport

The Worker in `worker/` answers `/api/*`. It holds Google sign-in and Sign in with Apple, sessions, account linking and deletion, and a sync transport that stores record versions. `wrangler.jsonc` switches them with `AUTH_ENABLED` and `SYNC_ENABLED`. While one is `"false"`, its endpoints answer 503, except that sign-in starts and callbacks send the browser back to the app (303). The app's Account group in Settings (`src/auth/`, `src/app/settings/Account.tsx`) asks `GET /api/health` and, while accounts are off, says they are not available yet and offers nothing to press. The sync client (`src/sync/`) makes no request while they are off. Nothing here is a backup of the records in a browser.

The sign-in screens are the Account group in Settings: sign in with Google or Apple, linking and unlinking, sessions, sign-out, and account deletion against the endpoints below (see [Screens and flows](flows.md#account)). They make no request beyond these endpoints and need no CSP change. The sync client follows the merge rules in [Sync](sync.md). A device syncs only after the diver, signed in, starts it there. Sync, section 11, was the gate before sync was turned on, the security and safety review that `AGENTS.md` sets out included.

## Layout

| Path | What it holds |
| --- | --- |
| `worker/index.ts` | Entry: `/api/health`, then the auth and sync routes; any other path goes to the static assets |
| `worker/auth.ts` | Sign-in start and callbacks, linking, sessions, account deletion |
| `worker/providers.ts` | Google and Apple endpoints, authorize URLs, the Google code exchange |
| `worker/idToken.ts` | ID token verification (RS256 against the provider's key set) |
| `worker/sessions.ts` | Session creation and lookup |
| `worker/sync.ts` | `POST /api/sync` |
| `worker/settings.ts` | The settings shared by the three apps |
| `worker/email.ts` | The account's email address and the choice about being emailed |
| `worker/env.ts` | Bindings and configuration, and the subset of the D1 API the Worker uses |
| `migrations/` | D1 schema, applied with Wrangler; a released migration is never edited |
| `worker/testing/` | A D1 stand-in over Node's built-in SQLite and a test identity provider |

`wrangler.jsonc` runs the Worker first only for `/api/*` (`assets.run_worker_first`); every other path is served as a static asset exactly as before. The service worker never answers a navigation under `/api/` with the app shell (`navigateFallbackDenylist` in `vite.config.ts`).

## Endpoints

| Method and path | What it does |
| --- | --- |
| `GET /api/health` | `{ ok, accounts, sync }`: whether each switch is on |
| `GET /api/auth/google/start`, `GET /api/auth/apple/start` | Redirects to the provider. `?link=1&session=<id>` links the provider to the signed-in account instead of signing in, when `id` is the session the browser carries. `?confirm=1&session=<id>` has the person sign in again for that session ([A fresh sign-in](#a-fresh-sign-in)) |
| `GET /api/auth/google/callback` | Google returns here with a code |
| `POST /api/auth/apple/callback` | Apple posts its ID token here (`response_mode=form_post`) |
| `GET /api/auth/session` | `{ signedIn, sessionId, accountId, confirmed, providers }`. `confirmed` is whether the last sign-in is recent enough to link a method or delete the account. `accountId` is the account's random ID, which the sync client names in every call |
| `POST /api/auth/signout` | Ends this session |
| `GET /api/account/sessions` | This account's sessions in every Barefoot app, each with its `app`, and which one is current |
| `DELETE /api/account/sessions/:id` | Ends one session (another device's, or this one) |
| `DELETE /api/account/identities/:provider` | Unlinks a provider. The last one cannot be unlinked; deleting the account is the way out |
| `GET /api/account/email` | `{ addresses, used, wanted }`: the address each linked provider gave, which one is used, and whether the diver wants emails (`null`: never asked) |
| `POST /api/account/email/choice` | Records `{ wanted, chosen, wording, signIn? }`. One made beside the sign-in buttons (`signIn`) gives way to any choice made since that sign-in, so sending it late or twice changes nothing. A sign-in's redirect names its session (`/?account=signed-in&session=<id>`), and the app sends that choice to this session only |
| `POST /api/account/email/provider` | Picks which linked provider's address is used |
| `DELETE /api/account` | Deletes the account for all three Barefoot apps: its identities, its sessions, and every synced record version, the other apps' included (see [One account, three apps](#one-account-three-apps)). Needs [a fresh sign-in](#a-fresh-sign-in) |
| `POST /api/sync` | Pushes a device's changes and pulls other devices' changes after a cursor |

A callback ends with a 303 back to the app at `/?account=<outcome>`, where the outcome is one of `signed-in`, `linked`, `confirmed`, `confirm-other`, `cancelled`, `expired`, `failed`, `uncertain`, `identity-in-use`, `provider-already-linked`, `signed-out`, `session-changed`, or `rate-limited`.

A start is a full-page navigation, so it never answers with JSON either. A start that cannot go to the provider sends the browser back the same way: `unavailable` when the provider is not configured, `rate-limited` past the limit, `signed-out` for a link with no session, and `session-changed` for a link that names no session or another than the cookie carries, and `confirm-first` for a link without a fresh sign-in. A refused start stores no transaction. It leaves the transaction cookie alone, because that may belong to a sign-in another tab has under way (see "Cookies are never cleared" below).

Starts and callbacks send the browser back whatever goes wrong, so a person never lands on a page of JSON. While `AUTH_ENABLED` is off they go to `/?account=unavailable`, on the address the browser is on, and every other account endpoint answers 503. When something fails unexpectedly, the outcome says what is known: `failed` when the failure came before the account was touched, so nothing changed, and `uncertain` when it came while the sign-in or link was being stored. A database write can be stored although its answer was lost, so the app then says that the result is not known and shows the account as the server now reports it.

Every write that ends or changes a session or the account (sign-out, ending a session, unlinking, deleting the account) carries the `X-Choptima-Session` header: the session ID the app showed when the person chose the action. When the cookie now carries another session, as after another tab signed in to another account, the Worker refuses the write with 409 `session-changed` and changes nothing; the app reads the account again and asks for the action, and for a deletion its confirmation, again. A link is a navigation, which cannot carry a header, so its start names the session in the `session` query parameter under the same rule. A sign-out with no session needs no header. With no session, the other writes answer 401 before the header is read.

The app reads an account in two requests, `GET /api/auth/session` and then `GET /api/account/sessions`, and another tab can replace the cookie between them. The app shows the two together only when the list's current session is the session the first answer named. Otherwise it shows neither, says that the sign-in changed, and offers to read again. A session time past the range of a JavaScript Date is an answer the app cannot read, and an answer whose body has not arrived in full within the app's 10 second limit counts as no answer.

## A fresh sign-in

Linking a sign-in method and deleting the account need a sign-in from the last 10 minutes (`FRESH_SIGN_IN_MS` in `worker/sessions.ts`), so that a session alone, which lasts 90 days, is not enough for either.

- A session counts as fresh for 10 minutes from its sign-in (`created_at`), or from the last time the person signed in again for it (`confirmed_at`, migration `0004`).
- Without one, a link start ends as `confirm-first`, and `DELETE /api/account` answers 403 `confirm-first`. Nothing changes.
- `GET /api/auth/<provider>/start?confirm=1&session=<id>` starts a confirmation: an ordinary trip to the provider, held to the same transaction, cookie, and token checks as a sign-in. When the identity that comes back is linked to the session's account, the session is marked and the outcome is `confirmed`. Any other identity ends as `confirm-other` and changes nothing. It makes no account and no session, sets no cookie but the start's transaction cookie, and links and deletes nothing: the person chooses the action again.
- The transaction names the session in `confirm_session_id`, apart from a link's `link_session_id`, so a Worker from before this, during a deploy or after a rollback, takes the answer for an ordinary sign-in: it links nothing, and signs the browser in to that identity's own account, new or not.
- The Worker holds the rule, so a rollback to a Worker from before it takes the rule away. The app then finds no `confirmed` in the session's answer, reads that as not fresh, and offers neither action until the newer Worker is back.
- A link checks at its start. The provider's answer is due within ten minutes of it.
- Unlinking a method and ending a session need no fresh sign-in.
- **What it does not do.** The provider decides whether it asks for a password or a passkey. In a browser where the person is still signed in to Google or Apple, a confirmation can be a tap or two.

## One account, three apps

The owner decided on December 22, 2026 that one account serves Barefoot Choptima, Barefoot Blender, and Barefoot Planner. Each app has its own Worker, session cookie, and sync table, and all of them bind the D1 database `barefoot`.

- This repository owns `users`, `identities`, `sessions`, `oauth_transactions`, `account_settings`, and `email_choices`. A change to one of them must keep the other two apps' Workers working. Each of them keeps its own migration history, in its own `migrations_table`.
- `account_settings`, `email_choices`, and the email columns of `identities` (migration `0006`) hold the settings the three apps share ([Sync](sync.md), section 13), the email address each sign-in method gave, and each choice about being emailed, newest last. No row in `email_choices` means: do not email. A row's `wording` names the text the diver was shown; every version stays in `src/auth/emailWording.ts`.
- No Worker names another app's sync table. Each of those tables references `users (id) ON DELETE CASCADE`, and D1 enforces foreign keys, so deleting the account from any of the apps deletes what all of them synced. The delete confirmation and the privacy page promise this. `worker/worker.test.ts` holds it, with stand-ins for the other apps' tables.

### The move to `barefoot`

The database was named `barefoot-choptima` first. D1 cannot rename one, so `barefoot` is a new database that starts empty, and nothing is copied into it.

- Choptima's migrations go in first, through Wrangler, since the other apps' tables reference `users`. Tables made by hand leave no migration history, and the next deploy would then try to make them again and fail.
- A sign-in on `barefoot` makes a new account with a new ID. A device that synced before keeps its records, stops, and asks. Once its diver adds its records to the new account, it sends everything it holds, deletions included. `worker/devices.test.ts` holds this.
- Never copy the accounts without their records. A device whose account ID is still known takes what it sent before as still on the server, and does not send it again.
- The device's own database, in IndexedDB, is also named `barefoot-choptima` ([Storage](storage.md)). It keeps that name: under another one the app would open an empty database.

## Trust boundary

- **What the account holds.** A random user ID, the provider and subject ID of each linked sign-in, sessions, synced record versions, the shared settings (the name the diver typed among them), the email address each provider gave, and the email choices. Google is asked for `openid email` and Apple for `email`; neither is asked for a name or a profile. An address never finds or joins an account: only the provider's subject ID does. A sign-in that brings no address keeps the stored one, unlinking a method deletes its address, and deleting the account deletes all of it.
- **Sign-in transactions.** Each start stores a single-use row with a random `state`, a random `nonce`, and for Google a PKCE verifier. The browser holds a random value in `__Host-choptima_oauth` (Secure, HttpOnly, SameSite=Lax for Google, and None for Apple, which returns with a cross-site POST), and D1 stores only its SHA-256 hash. A callback must carry that cookie and the matching `state`, for the same provider, within ten minutes, once: the row is taken by a single delete that returns it, so two racing callbacks cannot both use it. The provider and `state` are checked before anything is deleted (for Apple, after its form is read, because the `state` is in it). A callback refused before that point, by the rate limit, by its form, or because its `state` is not the one the cookie's transaction holds, uses nothing up: the cookie may name a newer sign-in from another tab, which can still complete. The cookie holds one transaction, so of two sign-ins started in one browser only the newer can complete, and the older one's callback ends as `failed` or `expired`. A link records the session that started it, and is dropped if that session has ended by the time the provider answers.
- **ID tokens.** Verified in `worker/idToken.ts`: RS256 only (refuses `none` and any other algorithm), a key from the provider's key set by `kid`, issuer, an audience that is the configured client ID and no other, an authorized party (`azp`), when there is one, that is the same client ID, expiry and issue time with 60 seconds of skew, and the nonce this Worker issued. The Google token is verified even though it arrives from Google's token endpoint. Key sets are cached by their `Cache-Control` max-age and fetched again early for an unknown key ID at most once a minute after a fetch that succeeded. A provider that has not answered in full within 5 seconds is given up, and the sign-in ends as `failed`.
- **Sessions.** 32 random bytes in `__Host-choptima_session` (Secure, HttpOnly, SameSite=Lax), 90 days from sign-in; D1 stores only the SHA-256 hash. A session ends when its row is deleted (sign-out, ending the session, deleting the account) or its 90 days pass.
- **Cookies are never cleared.** The tabs of a browser share both cookies, and an answer can arrive after another tab has replaced the cookie its request carried. A `Set-Cookie` acts on a name, never on "this value only", so an answer that cleared a cookie could sign out an account the person has just signed in to, or lose a sign-in under way. The `X-Choptima-Session` check cannot prevent that, because it runs before the answer travels. So the Worker deletes the row and leaves the cookie. That holds for a read as well: one that finds a session cookie with no session answers signed out and does not clear it, because its answer can be late in the same way. The only answers that set a cookie are a start that goes to the provider and a completed sign-in, and each replaces the cookie of the same name.
  - **What it costs.** After sign-out the browser keeps a value that no longer authenticates anything, until the next sign-in replaces it or its own time runs out: 90 days from sign-in for a session, ten minutes for a transaction. It is still sent with requests to this site, and each account request that carries it costs one database lookup. Someone who can read the browser's cookie store can tell that a sign-in happened there. They cannot use the value: its row is gone, and a token is never issued twice. Every endpoint that needs a session treats such a cookie as no session at all.
  - **What it rests on.** Signing out is the deletion of the row. If the deletion fails, the request answers 500 and the app says that whether it was done is unconfirmed.
- **Cross-site writes.** Every cookie-authenticated write (sign-out, session and identity changes, account deletion, sync) needs the `Origin` header to equal `APP_ORIGIN`.
- **The account a write is for.** The browser shares one session cookie across its tabs, so an account write also names the session it was meant for (`X-Choptima-Session`, above). A deletion confirmed for one account never deletes another that a second tab signed in to, and a link chosen for one account never starts for another. Once started, a link belongs to the session that chose it, also when another tab signs in before the provider answers.
- **The session ID in an address.** A link start carries the session ID in its URL, as `DELETE /api/account/sessions/:id` does in its path. The ID is a random UUID, separate from the session token: no lookup turns it into a session, the token cannot be derived from it, and every endpoint that reads it also needs the cookie of a session on the same account. The start's redirect is `no-store` and `no-referrer`, the address sent to the provider does not hold the ID, and invocation logs are off (below). A copy can still remain in the browser's own history, but every answer to a start is a redirect, so it does not stay in the address bar. So the ID alone reads nothing, signs nobody in, and changes nothing. One use is left: another site that knew it could send the signed-in browser to the start of a link, which any site could do when `?link=1` alone was enough, and the link would add whichever sign-in that browser then completes at the provider. Other sites cannot read the ID from this API, which sends no CORS headers.
- **One address.** Accounts and sync answer only on `APP_ORIGIN`. On any other address the Worker answers on, such as a preview's, they are off, as when `AUTH_ENABLED` is off, and `GET /api/health` says so.
- **One app.** The three Barefoot apps share one account, and Blender and Planner keep their sessions in this database's `sessions` table. A session's `app` column names its app (`choptima`, `blender`, or `planner`), and this Worker accepts only `choptima` sessions, and sessions that name no app, so the token of a session that another app has named opens nothing here. The account's list shows the sessions of every app, and any of them can be ended here. A session stored without naming its app (from before migration `0003`, or by a Worker that does not name itself yet) is named `choptima` the first time it is used here. Until Blender and Planner name theirs, a token of one of those is still accepted here.
- **Rate limits.** `AUTH_LIMITER` (20 a minute per client IP) on sign-in starts and callbacks; `ACCOUNT_LIMITER` (300 a minute per client IP) on every other account request and on sync, before the session is looked up; `SYNC_LIMITER` (60 a minute per account) on sync.
- **Request bodies.** Read as a stream and cut off at the limit: 16 KiB for Apple's form post, which must be URL-encoded, and 1 MiB for sync.
- **Races.** Inserts of identities ignore a conflict and read the outcome back, so two first sign-ins with one new identity end in one account, and unlinking checks the remaining count in the same statement, so the last sign-in method cannot be removed.
- **Logs.** Invocation logs are off in `wrangler.jsonc`, because they would record request URLs and a Google callback URL carries the code and state. An unexpected error logs only its message, never a request, a cookie, or a token.

## Sync transport

`POST /api/sync` takes `{ deviceId, cursor, changes }`, where each change is `{ kind, id, hlc, deleted, body }`, with `parent`, the ID of its run or cell, for an event and for nothing else, and returns `{ accepted, cursor, more, changes }`: `accepted` is the number of changes pushed, and each returned change is `{ seq, kind, id, hlc, deviceId, deleted, body }`, with the device that pushed it and its place in the account's sequence. `deviceId` is the id the device's clock stamps carry. A page leaves out the versions the request itself carries and no others, so a device can be sent a version it pushed in an earlier call. Two installations with one id, as a restored backup makes, thus receive each other's work (Sync, section 9.5). `src/sync/transport.ts` holds the kinds, limits, and shapes both sides use.

- The server stores every version it is sent and resolves nothing. Which version wins is the merge rules' decision, made on the device ([Sync](sync.md)), not the transport's.
- `body` is a string the device serialized. The server stores and returns it byte for byte and never parses it, so no reading inside can be rounded or reformatted. A tombstone (`deleted: true`) carries no body.
- `kind` is one of `runRecord`, `runEvent`, `cellRecord`, `cellEvent`, `settings`, `reminder`. Drafts and the device record stay on the device.
- **The account a call is for.** Every call names it in the `X-Choptima-Account` header. The Worker reads the session once and, when its account is another or the header is missing, answers 409 `account-changed` before it reads the body: it stores nothing and returns nothing of either account.
- **What an account may hold.** 50 MB of Choptima's records (`MAX_ACCOUNT_BYTES` in `src/sync/transport.ts`), about 800 full diving days of all four lists. Each stored version counts its body in bytes and 512 more for its row. `record_usage` (migration `0005`) keeps the total for each account, changed in the same transaction as the versions, so a retry adds nothing and a deletion gives back what it removes. A push that would leave the account past the limit and larger than before is answered 507 `storage-full`, and nothing of it is stored. A push that makes the account smaller, or leaves it as it was, always goes in, and one of deletions alone may pass the limit by 1 MB. A pull is never refused. The first push for an account counts everything it holds. A Worker from before the count, live again after a rollback, stores and deletes without counting, so the Worker counts everything again before it refuses a push, and tries once more. Until then such an account can hold somewhat more than the limit. The limit is for each account and for this app's records only: Blender and Planner count their own.
- **Limits.** 200 changes and 1 MiB a call; a body of up to 64 KiB, or 256 KiB for a run event. When one entry cannot be stored, the answer is 422 `entry-refused` with its kind, ID, stamp, and the reason (`too-large` or `invalid`), and nothing of the push is stored. The device then sets that entry aside and sends the rest.
- **Deletions reach the server.** Storing a tombstone deletes that record's earlier versions and every event of that run or cell. After it, a live version of that record or an event of it is counted as accepted and not stored.
- A push is idempotent: a version is unique by account, kind, record ID, clock stamp, and device, so a retried push stores nothing twice. A version that reuses a stored key with other content is a device bug: the whole push is refused with 409 and the conflicting keys, and nothing from it is stored, also when the same key arrives twice in one push or a racing request stores it first (the insert batch is one transaction that rolls back on such a key).
- Every response is a page, a push's included: the Worker stores the push first, then returns other devices' versions after the cursor, 100 at a time, with `more` when another page waits, and the cursor to continue from. A push response's page is not an acknowledgement to set aside: its cursor has moved past the versions it returns, so the client applies it as it applies any page (Sync, section 9.2). The cursor never skips a version another device commits during the call: the page is bounded by the newest version at the moment it is read, so a version stored later comes in a later call.
- **The cost of a call.** A push takes a fixed number of statements whatever its size, and every lookup goes by the table's key or an index, never by a scan of what the account holds, except when the account is counted: at its first push, and before a push is refused for its size. SQLite has no statistics to plan with here, so the statements fix the order (`CROSS JOIN`), and `worker/worker.test.ts` checks each plan. The test runs on Node's SQLite, and D1's own plans are to be read once on the real database when sync is turned on (`EXPLAIN QUERY PLAN`).

## Configuration

| Name | Kind | Value or source |
| --- | --- | --- |
| `DB` | D1 binding | `barefoot` |
| `AUTH_LIMITER`, `SYNC_LIMITER`, `ACCOUNT_LIMITER` | Rate-limit bindings | Namespaces 1001, 1002, and 1011. A namespace is shared by every Worker in the Cloudflare account |
| `APP_ORIGIN` | Variable | `https://choptima.barefootdive.app`; redirect URIs derive from it |
| `AUTH_ENABLED`, `SYNC_ENABLED` | Variables | `"true"`, which turns each on; any other value turns it off, and sync also needs sign-in on |
| `GOOGLE_CLIENT_ID` | Variable | The "Choptima web" OAuth client in the `barefoot-choptima` Google Cloud project |
| `APPLE_SERVICES_ID` | Variable | `com.trimixblender.barefootchoptima.web` |
| `GOOGLE_CLIENT_SECRET` | Secret | Set by the owner: `npx wrangler secret put GOOGLE_CLIENT_SECRET` |

Sign in with Apple on the web needs no secret: the ID token arrives in Apple's form post, and the code is not exchanged. The Sign in with Apple key is needed once Apple token revocation is added (see below).

## Turning it on

These steps are the owner's. Each changes production.

1. Apply the schema: `npx wrangler d1 migrations apply DB --remote`, and change the Workers Builds deploy command to the one in [deployment.md](deployment.md) so later migrations apply on deploy. Done on December 22, 2026.
2. Google Cloud, "Choptima web" client: add the authorized redirect URI `https://choptima.barefootdive.app/api/auth/google/callback`. Done on December 22, 2026. The Google app can stay in "Testing": the sign-in asks only for `openid` and `email`, and Google lets any account sign in to such an app.
3. Apple, Services ID `com.trimixblender.barefootchoptima.web`: turn on Sign in with Apple, add the domain `choptima.barefootdive.app` and the return URL `https://choptima.barefootdive.app/api/auth/apple/callback`. Done on December 22, 2026.
4. `npx wrangler secret put GOOGLE_CLIENT_SECRET`, or add it as a secret in the Cloudflare dashboard. Done on December 22, 2026.
5. Update the privacy policy, [permissions.md](permissions.md), and the store privacy labels for what an account holds, before anyone can sign in. The website's part was done on December 22, 2026. The store labels wait for the native apps.
6. Set `AUTH_ENABLED` and `SYNC_ENABLED` to `"true"`, once everything in Sync, section 11, holds. The owner turned both on on December 22, 2026.

For local development, put `APP_ORIGIN=http://localhost:8787` and the other values in a git-ignored `.dev.vars`, run `npx wrangler d1 migrations apply DB --local`, and register the localhost redirect URI with Google. Start it with `npx wrangler dev --host localhost:8787`: without `--host`, Wrangler gives the Worker the live address from `routes`, which is not `APP_ORIGIN`, and accounts read as off. Apple accepts only HTTPS return URLs.

## Open items

- Apple token revocation on account deletion. The web flow holds no Apple token today, because the code is never exchanged; whether Apple's account deletion requirement still calls for an exchange and a revoke needs settling before store review.
- Native sign-in (phase 4): an endpoint that takes the ID token from the iOS and Android SDKs, with their client IDs added as accepted audiences, and a bearer session for the native apps.
- Expired session and transaction rows are deleted when they are next touched; a scheduled cleanup can follow if the tables grow.
