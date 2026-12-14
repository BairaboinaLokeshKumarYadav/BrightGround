# After Sunset

A mobile-first community lighting site built with Cloudflare Pages Functions and D1. Residents can submit an issue without an account. Officers sign in at `/officers.html` to review private report details, update progress, and see an audit trail. The public tracker deliberately hides exact coordinates and resident notes.

The site does not include seeded reports, guessed park coordinates, lighting states, or simulated hardware readings. The map and verified lighting zones remain unconfigured until surveyed data is supplied. Solar monitoring is explicitly marked as disconnected until real hardware and a trusted feed are available. Resident-submitted reports are persisted in D1.

## What is stored

D1 stores each report's issue type, optional note, optional coordinates, status, timestamps, and status-change events. It does not collect names, phone numbers, or accounts from residents. Report text and precise locations are private to signed-in officers; the public reports endpoint only returns issue type, status, timestamp, and report ID. The public API permits up to 100 recent reports; the officer dashboard fetches the complete report history in pages.

Officer passwords are salted and hashed with PBKDF2-SHA-256. Sessions use random opaque tokens whose hashes are stored in D1, with an eight-hour `HttpOnly`, `Secure`, `SameSite=Strict` cookie. Login attempts are limited per username/network, and resident submissions are limited to 20 per network per hour. The limiter stores a keyed HMAC of the Cloudflare client address rather than the address itself; expired limiter rows are periodically cleaned up. Set a strong private `RATE_LIMIT_SECRET`. Administrators can disable accounts to immediately revoke their active sessions, but password recovery is not built in; provision a new account if a password is lost.

## Create the D1 database

Create the D1 database in the Cloudflare account connected to this Pages project, then copy its database UUID into `database_id` in `wrangler.toml` (replace the all-zero placeholder):

```sh
npx wrangler@4 d1 create after-sunset-db
```

Apply the initial schema to production after confirming the UUID and Cloudflare account:

```sh
npx wrangler@4 d1 migrations apply after-sunset-db --remote
```

The migration creates reports, report status history, officer accounts, sessions, and short-lived rate-limit tables.

## Configure and deploy Cloudflare Pages

This repository is intended to deploy from the existing Git-connected Cloudflare Pages project. Configure its production environment with:

- **Build command:** leave empty
- **Build output directory:** `.`
- **Production branch:** `main`
- **D1 binding:** `DB` bound to `after-sunset-db` (also configured in `wrangler.toml`)
- **Secrets:** `RATE_LIMIT_SECRET` and `SETUP_TOKEN`

Generate separate random secrets, for example with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`, and add them under **Workers & Pages → after-sunset → Settings → Variables and Secrets** for the Production environment. Use a separate D1 database and secrets for Preview deployments; never connect preview builds to production reports. Keep secret values out of the repository, issue tracker, screenshots, and client-side files. `wrangler.toml` contains a placeholder UUID until you replace it with the one returned by D1.

Alternatively, deploy the Pages Functions and static files from the command line:

```sh
npx wrangler@4 pages project create after-sunset --production-branch main
npx wrangler@4 pages secret put RATE_LIMIT_SECRET --project-name after-sunset
npx wrangler@4 pages secret put SETUP_TOKEN --project-name after-sunset
npx wrangler@4 pages deploy . --project-name after-sunset --branch main
```

The `secret put` commands prompt for values. The configured Git connection deploys the production branch on pushes and merges. Configure Cloudflare's edge rate limiting/WAF as an additional protection for `/api/auth/*` and `/api/reports`; application limits are not a substitute for edge abuse controls. Enable D1 backups/time travel and define who is responsible for report retention and deletion before collecting real community submissions.

## Create the first administrator

After the first production deployment, open `https://<your-pages-domain>/officers.html`. The first-time setup screen accepts the `SETUP_TOKEN` secret and creates the first administrator account. Use a unique password of at least 12 characters. The setup endpoint works only while the officer table is empty, so an already-created account cannot be recreated through it.

Immediately remove `SETUP_TOKEN` from the production Pages secrets after provisioning the initial administrator. The dashboard's **Officer access** panel lets administrators create additional officer or administrator accounts; share credentials through a secure channel. Create a second administrator for account continuity before relying on the portal. There is no public officer sign-up.

## Local development and tests

Create a private `.dev.vars` file in the project root (it is git-ignored):

```dotenv
RATE_LIMIT_SECRET=use-a-random-local-secret
SETUP_TOKEN=use-a-different-one-time-local-secret
```

Then install the local D1 schema and run Pages locally:

```sh
npx wrangler@4 d1 migrations apply after-sunset-db --local
npx wrangler@4 pages dev . --port 8788
```

Open `http://localhost:8788` and use the local setup token to create the first local administrator. Local D1 state is separate from production. If port 8788 is already in use, select another port.

## Before going live

1. Add surveyed park geometry and verified lighting zones only after confirming the location and their status.
2. Verify the privacy notice and obtain community approval for storing resident-provided location and notes. Define retention and deletion procedures.
3. Configure and test D1 backups, Cloudflare Pages production secrets, a separate Preview database, and Cloudflare edge abuse/rate controls.
4. Provision officer accounts securely and test reporting, login, logout, status changes, and sign-in denial before sharing the public URL.
5. Connect verified telemetry only after hardware is installed and the feed has been secured. Don't publish untrusted device payloads as live safety information.

The app is not an emergency service or a guarantee of safe lighting. Google Fonts is a third-party dependency and may not be available offline.

## License

MIT. See [LICENSE](./LICENSE).
