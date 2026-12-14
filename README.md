# After Sunset

A mobile-first community lighting site built as a Cloudflare Worker with Static Assets and D1. Residents can submit an issue without an account. Officers sign in at `/officers.html` to review private report details, update progress, and see an audit trail. Exact report locations appear as public map pins only when the reporter explicitly consents; resident notes remain private to signed-in officers.

The map centers only on consented report locations; it does not include seeded reports, guessed park coordinates, verified lighting zones, or simulated hardware readings. Historical coordinates submitted before public-location consent was added remain private. Solar monitoring is explicitly marked as disconnected until real hardware and a trusted feed are available. Resident-submitted reports are persisted in D1.

## What is stored

D1 stores each report's issue type, optional note, optional coordinates, whether its location was explicitly approved for public display, status, timestamps, and status-change events. It does not collect names, phone numbers, or accounts from residents. The public reports endpoint returns issue type, status, timestamp, and report ID; coordinates are included only for reports with explicit public-location consent. Notes are never returned publicly. Historical coordinates default to private when the consent column is added. The public API permits up to 100 recent reports; the officer dashboard fetches the complete report history in pages.

The public report map uses Leaflet and OpenStreetMap tiles. Exact pins are shown only after a reporter checks the public-location confirmation; reporters should use public park locations, not private addresses. Map tiles require an internet connection and are subject to OpenStreetMap availability and tile usage policy.

Officer passwords are salted and hashed with PBKDF2-SHA-256 using 100,000 iterations, within Cloudflare Workers' Web Crypto iteration limit. Sessions use random opaque tokens whose hashes are stored in D1, with an eight-hour `HttpOnly`, `Secure`, `SameSite=Strict` cookie. Login attempts are limited per username/network, and resident submissions are limited to 20 per network per hour. The limiter stores a keyed HMAC of the Cloudflare client address rather than the address itself; expired limiter rows are periodically cleaned up. Set a strong private `RATE_LIMIT_SECRET`. Administrators can disable accounts to immediately revoke their active sessions, but password recovery is not built in; provision a new account if a password is lost.

## Apply the D1 schema

The `DB` binding in `wrangler.toml` points to the production database `brightground`. Confirm that this database exists in the same Cloudflare account as the Worker before applying remote migrations:

```sh
npm run db:migrate:remote
```

The migration creates reports, report status history, officer accounts, sessions, and short-lived rate-limit tables.

## Configure and deploy the Cloudflare Worker

This repository deploys as the `brightground` Worker. `worker.js` routes `/api/*` requests to the existing API handlers, while Workers Static Assets serves the website files. `.assetsignore` prevents Worker source, migrations, and repository configuration from being published as public assets.

Connect the repository under the Worker’s **Settings → Builds** and use:

- **Build command:** leave empty
- **Deploy command:** `npm run deploy`
- **Root directory:** `.`
- **Production branch:** `main`

Workers Builds can provide its own deployment token. Do not define a custom `CLOUDFLARE_API_TOKEN` build variable unless you intentionally want to override the token selected in the Worker’s Builds settings.

Bind D1 as `DB` to the `brightground` database and configure `RATE_LIMIT_SECRET` and `SETUP_TOKEN` as encrypted Worker secrets. Generate separate random values, for example with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`, then set them using `npx wrangler secret put RATE_LIMIT_SECRET` and `npx wrangler secret put SETUP_TOKEN`. Keep secret values out of the repository, issue tracker, screenshots, and client-side files. The D1 database UUID in `wrangler.toml` is configuration, not a secret.

Use a separate D1 database and secrets for any preview Worker; never connect previews to production reports. Configure Cloudflare's edge rate limiting/WAF as an additional protection for `/api/auth/*` and `/api/reports`; application limits are not a substitute for edge abuse controls. Enable D1 backups/time travel and define who is responsible for report retention and deletion before collecting real community submissions.

## Create the first administrator

After the first production deployment, open `https://<your-worker-domain>/officers.html`. The first-time setup screen accepts the `SETUP_TOKEN` secret and creates the first administrator account. Use a unique password of at least 12 characters. The setup endpoint works only while the officer table is empty, so an already-created account cannot be recreated through it.

Immediately remove `SETUP_TOKEN` from the production Worker secrets after provisioning the initial administrator. The dashboard's **Officer access** panel lets administrators create additional officer or administrator accounts; share credentials through a secure channel. Create a second administrator for account continuity before relying on the portal. There is no public officer sign-up.

## Local development and tests

Create a private `.dev.vars` file in the project root (it is git-ignored):

```dotenv
RATE_LIMIT_SECRET=use-a-random-local-secret
SETUP_TOKEN=use-a-different-one-time-local-secret
```

Then install the local D1 schema and run the Worker locally:

```sh
npm install
npm run db:migrate:local
npm run dev -- --port 8788
```

Open `http://localhost:8788` and use the local setup token to create the first local administrator. Local D1 state is separate from production. If port 8788 is already in use, select another port.

## Before going live

1. Add surveyed park geometry and verified lighting zones only after confirming the location and their status; do not treat resident report pins as verified infrastructure.
2. Verify the privacy notice and obtain community approval for publicly displaying consented report locations and storing resident-provided notes. Define retention and deletion procedures.
3. Configure and test D1 backups, Worker production secrets, a separate Preview database, and Cloudflare edge abuse/rate controls.
4. Provision officer accounts securely and test reporting, login, logout, status changes, and sign-in denial before sharing the public URL.
5. Connect verified telemetry only after hardware is installed and the feed has been secured. Don't publish untrusted device payloads as live safety information.

The app is not an emergency service or a guarantee of safe lighting. Google Fonts is a third-party dependency and may not be available offline.

## License

MIT. See [LICENSE](./LICENSE).
