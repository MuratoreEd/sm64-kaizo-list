# Deploying, step by step

The test deployment ends up like this:

| Piece | Address | Hosted on |
|---|---|---|
| Website | `https://kaizo.charafest.com` | GitHub Pages (repo `MuratoreEd/sm64-kaizo-list`) |
| API | `https://sm64-kaizo-api.<you>.workers.dev` | Cloudflare Workers |
| Database | `libsql://<db>-<org>.turso.io` | Turso |

The API uses the free `workers.dev` address because a Worker can only use a custom domain whose
DNS is managed by Cloudflare, and charafest.com's DNS is at Porkbun. That's fine for testing.
[Moving to the real domain](#later-moving-to-the-real-domain) covers the switch.

Every command below is run from the repo root (`C:\Users\arthu\Code\newt120`) in PowerShell unless it says otherwise.
Expect about 30–45 minutes, most of it waiting on DNS and HTTPS certificates.

---

## 1. Create the database (Turso)

1. Sign up at <https://app.turso.tech> (GitHub login is fine).
2. **Create Database**. Name it `sm64-kaizo`. Pick a location near most of your players
   (e.g. US East). The Worker runs worldwide, so DB location is what decides latency.
3. Open the database and copy its **URL**. It looks like `libsql://sm64-kaizo-<org>.turso.io`.
4. On the same page, **Create Token** with read & write access, no expiry. Copy it. You only see it once.

Put both into a local env file so you can migrate and seed from your machine:

```powershell
Copy-Item apps/api/.env.example apps/api/.env
```

Edit `apps/api/.env`:

```
TURSO_DATABASE_URL=libsql://sm64-kaizo-<org>.turso.io
TURSO_AUTH_TOKEN=<the token>
```

> `.env` is git-ignored. Never commit it. While it exists, `npm run dev` also talks to Turso instead of
> the local SQLite file; delete or rename it to go back to local.

Create the tables and load the fake test data:

```powershell
npm run db:migrate
```

```powershell
npm run db:seed
```

You should see `Seeded 4 stars, 3 players into libsql://...`. (The seed **wipes** the tables first.
Never run it against the database once real data is in it.)

## 2. Deploy the API (Cloudflare Workers)

1. Sign up at <https://dash.cloudflare.com>. Free plan, no domain needed.
2. Log Wrangler in. A browser window opens to approve it:

   ```powershell
   npx -w apps/api wrangler login
   ```

3. Create the storage bucket for uploaded header images (Cloudflare R2, free up to 10 GB). The deploy
   fails until it exists, because `wrangler.toml` binds it as `IMAGES`. R2 asks you to enable it on the
   account once (it may ask for a card even on the free tier).

   ```powershell
   npx -w apps/api wrangler r2 bucket create sm64-kaizo-images
   ```

4. Deploy once by hand. If this is your first Worker, Wrangler asks you to pick a `workers.dev` subdomain
   (e.g. `muratoreed`). That gives you `sm64-kaizo-api.muratoreed.workers.dev`.

   ```powershell
   npm run deploy -w apps/api
   ```

   Copy the `https://….workers.dev` URL it prints.

5. Give the Worker the database credentials. Each command prompts you to paste the value:

   ```powershell
   npx -w apps/api wrangler secret put TURSO_DATABASE_URL
   ```

   ```powershell
   npx -w apps/api wrangler secret put TURSO_AUTH_TOKEN
   ```

6. Check it. Opening `https://sm64-kaizo-api.<you>.workers.dev/health` should show `{"ok":true}`,
   and `/stars` should show the four placeholder stars.

## 3. Put the code on GitHub

Make the first commit and create the repo. It must be **public**, because GitHub Pages on a free account only works for public repos:

```powershell
git add -A
```

```powershell
git commit -m "Initial scaffold"
```

```powershell
gh repo create sm64-kaizo-list --public --source . --push
```

Pushing triggers both workflows. **They will fail this first time**: the secrets and Pages settings
aren't there yet. That's expected; you'll re-run them in step 6.

## 4. Give GitHub Actions its secrets

Get these first:

- **Cloudflare API token:** Cloudflare dashboard → profile icon → **My Profile** → **API Tokens** →
  **Create Token** → template **Edit Cloudflare Workers** → *Account Resources*: your account;
  *Zone Resources*: All zones → **Continue to summary** → **Create Token**. Copy it.
- **Cloudflare account ID:** run `npx -w apps/api wrangler whoami`. It's in the table.

Then set them. Each `gh secret set` prompts you to paste the value:

```powershell
gh secret set CLOUDFLARE_API_TOKEN
```

```powershell
gh secret set CLOUDFLARE_ACCOUNT_ID
```

```powershell
gh secret set TURSO_DATABASE_URL
```

```powershell
gh secret set TURSO_AUTH_TOKEN
```

Tell the website where the API lives. This is a plain variable, not a secret, and it's baked into the site at build time:

```powershell
gh variable set VITE_API_URL --body "https://sm64-kaizo-api.<you>.workers.dev"
```

## 5. Set up GitHub Pages and the subdomain

1. **Porkbun → charafest.com → DNS.** Add a record:
   - Type `CNAME`, Host `kaizo`, Answer `muratoreed.github.io`, TTL default.

   Leave your existing records for `charafest.com` and `www` alone.
2. **GitHub → the `sm64-kaizo-list` repo → Settings → Pages:**
   - *Source*: **GitHub Actions**.
   - *Custom domain*: `kaizo.charafest.com` → **Save**. GitHub runs a DNS check. If it complains, wait a
     few minutes for the Porkbun record to spread and save again.
   - Once the certificate is ready (a few minutes, occasionally up to an hour), tick **Enforce HTTPS**.

> Don't skip the custom domain. Because charafest.com is already your user Pages site, without it this
> repo would be served at `charafest.com/sm64-kaizo-list/`, and the site is built for the root of a domain.

## 6. Run the deploys

Re-run both workflows now that everything is configured:

```powershell
gh workflow run web.yml
```

```powershell
gh workflow run api.yml
```

Watch them with `gh run watch` or on the repo's **Actions** tab. From now on every push to `main` redeploys
automatically: the web workflow when `apps/web` changes, the API workflow when `apps/api` changes. The API
workflow also applies any new database migrations before deploying.

## 7. Check it all works

- [ ] `https://sm64-kaizo-api.<you>.workers.dev/health` → `{"ok":true}`
- [ ] `https://kaizo.charafest.com` shows the list with 4 placeholder stars
- [ ] Clicking a star opens its page, and clicking a player opens theirs
- [ ] **Deep link:** paste `https://kaizo.charafest.com/stars/placeholder-star-2` into a fresh tab. It should
      load that star, not a GitHub 404. This tests the `404.html` trick, which only matters on Pages.
- [ ] `https://charafest.com` still shows your existing site

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Site loads but says "Couldn't load: Failed to fetch" | CORS. `CORS_ORIGINS` in `apps/api/wrangler.toml` must exactly equal the site origin (`https://kaizo.charafest.com`, no trailing slash). Redeploy the API after editing. Or `VITE_API_URL` is wrong; fix it and re-run `web.yml`. |
| `/health` returns `Internal server error` | Worker secrets missing or wrong. Re-run the `wrangler secret put` commands. `npx -w apps/api wrangler tail` streams live logs. |
| Web workflow fails at "deploy" | Pages source isn't set to **GitHub Actions** (step 5). |
| API workflow fails with an auth error | `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` secrets wrong or missing. |
| `npm ci` fails in Actions complaining about the lockfile | Run `npm install` locally, commit `package-lock.json`, push. |
| Pages custom domain stuck on "DNS check in progress" | Wait. Check the record with `nslookup kaizo.charafest.com` (should say `muratoreed.github.io`). |

## Setting up login (Discord + Google)

Login needs an "app" registered with Discord and with Google, so they know where to send people back to.
Each takes about 5 minutes. Both are free. You can do one now and the other later: the login page only shows
buttons that are configured.

Callback addresses you'll paste in below (the second is for local testing):

```
https://sm64-kaizo-api.muratoreed.workers.dev/auth/discord/callback
http://localhost:8787/auth/discord/callback
https://sm64-kaizo-api.muratoreed.workers.dev/auth/google/callback
http://localhost:8787/auth/google/callback
```

### Discord

1. Go to <https://discord.com/developers/applications> → **New Application**. Name it e.g. "SM64 Kaizo List".
2. **OAuth2** in the left menu:
   - Copy the **Client ID**.
   - **Reset Secret** → copy the **Client Secret** (shown once).
   - **Redirects → Add Redirect**: add the two `/auth/discord/callback` addresses above. **Save Changes**.

### Google (also covers YouTube accounts)

1. Go to <https://console.cloud.google.com/> → project picker (top left) → **New Project**, name it, create, and select it.
2. **APIs & Services → OAuth consent screen** (may be called **Google Auth Platform**) → **Get started**:
   app name, your support email, Audience **External**, contact email, agree, **Create**.
3. **Audience** → **Publish app** → confirm. (Until it's published, only test users you list can log in.
   We only ask for name and profile picture, so Google doesn't need to review it.)
4. **Clients** (or **Credentials → Create credentials → OAuth client ID**) → type **Web application**:
   - **Authorized redirect URIs**: add the two `/auth/google/callback` addresses above.
   - **Create**, then copy the **Client ID** and **Client secret**.

### Make yourself admin

Discord → User Settings → Advanced → turn on **Developer Mode**. Then right-click your own name anywhere →
**Copy User ID**. Your admin entry is `discord:<that number>`.

### Give the values to the API

For the live API (each prompts you to paste the value):

```powershell
npx -w apps/api wrangler secret put DISCORD_CLIENT_ID
```

```powershell
npx -w apps/api wrangler secret put DISCORD_CLIENT_SECRET
```

```powershell
npx -w apps/api wrangler secret put GOOGLE_CLIENT_ID
```

```powershell
npx -w apps/api wrangler secret put GOOGLE_CLIENT_SECRET
```

```powershell
npx -w apps/api wrangler secret put ADMINS
```

For local testing, add the same lines to `apps/api/.env` (see `apps/api/.env.example`).

Then log in on the site with Discord. You'll be admin straight away. Promote mods from **Mod → Accounts**.

## Header images (uploads)

Mods upload header pictures from a star's page (**Header image**) and from **Mod tools → Header images**
(the list sections and the leaderboard). The site shrinks each picture to WebP before uploading; the API
stores it and serves it from `/images/…`.

- **Already deployed before uploads existed?** Create the bucket once (step 2.3 above), run the database
  migration (`npm run db:migrate`), then deploy. A Worker deployed without the bucket still runs, but
  uploads fail with a message saying storage isn't set up.
- **Local development** keeps uploads in `apps/api/uploads/` (ignored by git). Set `IMAGES_DIR` to use
  another folder.
- **Docker/Koyeb fallback** has no Worker binding, so it reaches the same bucket through R2's S3 API.
  In the Cloudflare dashboard, go to R2 → Manage API tokens and create a token with Object Read & Write
  on `sm64-kaizo-images`, then set these on the container:
  `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET=sm64-kaizo-images`.

The built-in pictures used when no header is set live in `apps/web/public/headers/`
(`main.webp`, `extended.webp`, `ultra.webp`). Replace a file to change that default.

## Usage dashboard

Admins see **Mod tools → Service usage** (`/admin/usage`), which shows how close Turso, Workers and R2
are to their free-tier limits. It needs two read-only tokens, which the API keeps as Worker secrets.
Until they're set, the page loads but shows "not set up" for that service.

**Turso** (database storage, rows read and written):

1. Install the Turso CLI and log in (`turso auth login`). Turso only documents making platform tokens
   with the CLI, not the web dashboard. Find your organization slug with `turso org list`; a personal
   account's slug is your username.
2. Make a platform API token limited to that organization:
   ```sh
   turso auth api-tokens mint usage-dashboard --org <your-org-slug>
   ```
   Always pass `--org`: tokens made without it are deprecated. This is a different token from
   `TURSO_AUTH_TOKEN`, which only opens the database.
3. Save both on the Worker:
   ```sh
   npx -w apps/api wrangler secret put TURSO_PLATFORM_TOKEN
   npx -w apps/api wrangler secret put TURSO_ORG
   ```

**Cloudflare** (Worker requests, R2 storage and operations):

1. Cloudflare dashboard → profile icon → **My Profile** → **API Tokens** → **Create Token** →
   **Create Custom Token**. Give it one permission, **Account → Account Analytics → Read**, scoped to
   your account. Don't reuse the deploy token: it can change the Worker, and this one lives inside it.
2. Copy your **Account ID** from the right-hand side of the Workers & Pages overview.
3. Save both on the Worker:
   ```sh
   npx -w apps/api wrangler secret put CF_ANALYTICS_TOKEN
   npx -w apps/api wrangler secret put CF_ACCOUNT_ID
   ```

Figures are fetched at most once every 10 minutes per Worker instance (the Refresh button skips that).
The limits are the free-plan ones, set in `LIMITS` in `apps/api/src/usage.ts`. Update them there if
you upgrade a plan.

## Later: moving to the real domain

Once you buy the real domain (say `kaizolist.com`):

1. **Add it to Cloudflare** (free plan) and change its nameservers at Porkbun to the two Cloudflare gives you.
   This lets the API live at `api.kaizolist.com`, and puts the site and API on the same domain, which
   makes login cookies simpler later.
2. In Cloudflare DNS for the new domain, add `CNAME www → muratoreed.github.io` and apex records for GitHub
   Pages (four `A` records: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`), all
   **DNS only** (grey cloud).
3. In `apps/api/wrangler.toml`: uncomment `routes` with `api.kaizolist.com`, and set
   `CORS_ORIGINS = "https://kaizolist.com,https://www.kaizolist.com"`. Push.
4. `gh variable set VITE_API_URL --body "https://api.kaizolist.com"`, then re-run `web.yml`.
5. Repo → Settings → Pages → custom domain `kaizolist.com`.
6. Remove the `kaizo` CNAME from charafest.com at Porkbun.
7. In the Discord and Google apps, add redirect addresses for `https://api.kaizolist.com/auth/…/callback`.
8. Before importing real data: re-run `npm run db:migrate` on a **fresh** Turso database (or clear the
   seed data) so the fake placeholder rows don't end up on the real list.
