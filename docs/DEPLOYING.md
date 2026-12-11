# Deploying, step by step

The deployment ends up like this:

| Piece | Address | Hosted on |
|---|---|---|
| Website | `https://kaizo64.org` (`www.` redirects to it) | GitHub Pages (repo `MuratoreEd/sm64-kaizo-list`) |
| API | `https://api.kaizo64.org` | Cloudflare Workers |
| Database | `libsql://<db>-<org>.turso.io` | Turso |

kaizo64.org's DNS must be on Cloudflare: a Worker can only use a custom domain whose DNS Cloudflare
manages. The API also stays reachable at its free `sm64-kaizo-api.<you>.workers.dev` address.

Already running the old test deployment at `kaizo.charafest.com`? Follow
[Moving from kaizo.charafest.com to kaizo64.org](#moving-from-kaizocharafestcom-to-kaizo64org) instead
of steps 5 to 7.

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
npm run db:migrate -- --live
```

```powershell
npm run db:seed -- --live --yes
```

> Database scripts (`db:migrate`, `db:seed`, `import:*`) use the local file `apps/api/local.db` unless you
> pass `--live`; only then do they use the database named in `.env`. Scripts that replace data also need
> `--yes` there. `db:pull` is the exception: it always reads the live database, and only writes local.db.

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

4. Make sure kaizo64.org shows as **Active** in the Cloudflare dashboard (bought through Cloudflare, it
   already is). Then deploy once by hand. If this is your first Worker, Wrangler asks you to pick a
   `workers.dev` subdomain (e.g. `muratoreed`). The deploy also sets up `api.kaizo64.org` (from `routes` in
   `apps/api/wrangler.toml`), including its DNS record and certificate.

   ```powershell
   npm run deploy -w apps/api
   ```

5. Give the Worker the database credentials. Each command prompts you to paste the value:

   ```powershell
   npx -w apps/api wrangler secret put TURSO_DATABASE_URL
   ```

   ```powershell
   npx -w apps/api wrangler secret put TURSO_AUTH_TOKEN
   ```

6. Check it. Opening `https://api.kaizo64.org/health` should show `{"ok":true}`, and `/stars` should show
   the four placeholder stars. The certificate for a new custom domain can take a few minutes; until then,
   the `workers.dev` address works.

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
gh variable set VITE_API_URL --body "https://api.kaizo64.org"
```

## 5. Set up GitHub Pages and the domain

1. **Cloudflare → kaizo64.org → DNS → Records.** Add these, every one set to **DNS only** (grey cloud,
   not orange). GitHub can't issue its HTTPS certificate through Cloudflare's proxy.
   - Four `A` records, Name `@`: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
   - Four `AAAA` records, Name `@`: `2606:50c0:8000::153`, `2606:50c0:8001::153`, `2606:50c0:8002::153`,
     `2606:50c0:8003::153`
   - `CNAME`, Name `www`, Target `muratoreed.github.io`

   Leave the `api` record alone: the Worker deploy created it.
2. **GitHub → the `sm64-kaizo-list` repo → Settings → Pages:**
   - *Source*: **GitHub Actions**.
   - *Custom domain*: `kaizo64.org` → **Save**. GitHub runs a DNS check. If it complains, wait a few minutes
     and save again. With the `www` record in place, GitHub redirects `www.kaizo64.org` to it automatically.
   - Once the certificate is ready (a few minutes, occasionally up to an hour), tick **Enforce HTTPS**.

> Don't skip the custom domain. Without it this repo would be served at
> `charafest.com/sm64-kaizo-list/` (charafest.com is your user Pages site), and the site is built for the
> root of a domain.
>
> Optionally, verify kaizo64.org for your GitHub account (profile **Settings → Pages → Add a domain**). This
> stops anyone else's repo from claiming the domain if this repo's Pages setting is ever removed.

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

- [ ] `https://api.kaizo64.org/health` → `{"ok":true}`
- [ ] `https://kaizo64.org` shows the list
- [ ] `https://www.kaizo64.org` redirects to `https://kaizo64.org`
- [ ] Clicking a star opens its page, and clicking a player opens theirs
- [ ] **Deep link:** open a star, copy its address and paste it into a fresh tab. It should load that star,
      not a GitHub 404. This tests the `404.html` trick, which only matters on Pages.
- [ ] Logging in with Discord and Google works (see [Setting up login](#setting-up-login-discord--google))
- [ ] `https://charafest.com` still shows your existing site

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Site loads but says "Couldn't load: Failed to fetch" | CORS. `CORS_ORIGINS` in `apps/api/wrangler.toml` must include the site origin exactly (`https://kaizo64.org`, no trailing slash). Redeploy the API after editing. Or `VITE_API_URL` is wrong; fix it and re-run `web.yml`. |
| `/health` returns `Internal server error` | Worker secrets missing or wrong. Re-run the `wrangler secret put` commands. `npx -w apps/api wrangler tail` streams live logs. |
| Web workflow fails at "deploy" | Pages source isn't set to **GitHub Actions** (step 5). |
| API workflow fails with an auth error | `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` secrets wrong or missing. |
| `npm ci` fails in Actions complaining about the lockfile | Run `npm install` locally, commit `package-lock.json`, push. |
| Pages custom domain stuck on "DNS check in progress", or the certificate never arrives | Make sure the kaizo64.org records are **DNS only** (grey cloud). Check with `nslookup kaizo64.org`: it should list the `185.199.x.153` addresses, not Cloudflare ones. |
| API deploy fails on `api.kaizo64.org` with a permissions error | The `CLOUDFLARE_API_TOKEN` can't edit the kaizo64.org zone. Give it *Zone Resources: All zones* (step 4), or add the custom domain once by hand: Workers & Pages → `sm64-kaizo-api` → Settings → Domains & Routes → Add → Custom domain. |
| Login says the redirect is invalid | The `https://api.kaizo64.org/auth/…/callback` addresses are missing from the Discord or Google app (see below). |

## Setting up login (Discord + Google)

Login needs an "app" registered with Discord and with Google, so they know where to send people back to.
Each takes about 5 minutes. Both are free. You can do one now and the other later: the login page only shows
buttons that are configured.

Callback addresses you'll paste in below (the second is for local testing):

```
https://api.kaizo64.org/auth/discord/callback
http://localhost:8787/auth/discord/callback
https://api.kaizo64.org/auth/google/callback
http://localhost:8787/auth/google/callback
```

The API builds each callback from the address it was reached at, so a login started through the
`workers.dev` address would need that address registered too. The site only uses `api.kaizo64.org`.

### Discord

1. Go to <https://discord.com/developers/applications> → **New Application**. Name it "Kaizo64".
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
   - Under **Branding → Authorized domains**, add `kaizo64.org`.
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
  migration (`npm run db:migrate -- --live`), then deploy. A Worker deployed without the bucket still runs, but
  uploads fail with a message saying storage isn't set up.
- **Local development** keeps uploads in `apps/api/uploads/` (ignored by git). Set `IMAGES_DIR` to use
  another folder. `npm run dev` always uses this folder, even when `.env` has R2 keys, so testing an
  upload never touches the live bucket. (`npm run dev:live` uses the live database, and the live bucket
  too if the R2 keys are set.)
- **Docker/Koyeb fallback** has no Worker binding, so it reaches the same bucket through R2's S3 API.
  In the Cloudflare dashboard, go to R2 → Manage API tokens and create a token with Object Read & Write
  on `sm64-kaizo-images`, then set these on the container:
  `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET=sm64-kaizo-images`.

### Copying the live data to your machine

A pulled database refers to pictures that live in R2, so after `npm run db:pull` every header and
background picture 404s locally until you copy the bucket down too:

1. In the Cloudflare dashboard, go to **R2 → Manage API tokens → Create API token**. Choose
   **Object Read only**, limit it to the `sm64-kaizo-images` bucket, and create it. Copy the
   **Access Key ID** and **Secret Access Key** (the secret is shown once). Your **Account ID** is on the
   R2 overview page.
2. Add them to `apps/api/.env` (never commit this file):

   ```
   R2_ACCOUNT_ID=your-account-id
   R2_ACCESS_KEY_ID=...
   R2_SECRET_ACCESS_KEY=...
   R2_BUCKET=sm64-kaizo-images
   ```

3. Run both pulls from the repo root:

   ```sh
   npm run db:pull       # live database → apps/api/local.db (needs the Turso URL and token in .env)
   npm run images:pull   # live bucket → apps/api/uploads/
   ```

`images:pull` only downloads files that are missing or changed, so it's quick to run again after the
next `db:pull`. It only reads from the bucket; a read-only token is all it needs.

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

## Moving from kaizo.charafest.com to kaizo64.org

Use this for the deployment that already runs at `kaizo.charafest.com`, with the API on `workers.dev`.
kaizo64.org is registered at **Cloudflare**, so its DNS is already there. charafest.com stays at
**Porkbun**; the only thing to do there is delete one record at the very end.

Do the parts in order. The old site at `kaizo.charafest.com` keeps working right up to Part 5, so nothing
breaks while you go. Allow about an hour, most of it waiting on certificates.

### Part 1: Check Cloudflare is ready

1. Go to <https://dash.cloudflare.com> and log in.
2. On **Account home**, find **kaizo64.org** in the list of domains. Its status should say **Active**.
   (Domains bought through Cloudflare start out Active. If it says *Pending*, wait and refresh.)
3. Click **kaizo64.org**, then **DNS → Records** in the left menu. Delete any existing `A`, `AAAA` or `CNAME`
   records named `kaizo64.org`, `www` or `api` (a new Cloudflare domain usually has none). Leave `MX` and
   `TXT` records alone.
4. Check that the deploy token can manage the new domain. Click the profile icon (top right) →
   **My Profile** → **API Tokens**. Find the token you made for GitHub Actions (it was made from the
   *Edit Cloudflare Workers* template) and click **Edit** next to it.
   - If **Zone Resources** says *Include → All zones*, it's fine. Click **Cancel**.
   - If it lists specific zones, change it to **All zones**, then **Continue to summary** → **Update token**.
     (The token's value doesn't change, so there's nothing to update in GitHub.)

### Part 2: Put the API on api.kaizo64.org

The code changes for this are already made: `apps/api/wrangler.toml` now has
`routes = [{ pattern = "api.kaizo64.org", custom_domain = true }]`, and `CORS_ORIGINS` allows both the old and
the new site. Pushing them makes the API workflow deploy the Worker at the new address. It keeps answering at
its `workers.dev` address too, so the live site is unaffected.

1. In PowerShell, in `C:\Users\arthu\Code\newt120`, commit and push:

   ```powershell
   git add -A
   ```

   ```powershell
   git commit -m "Move to kaizo64.org"
   ```

   ```powershell
   git push
   ```

2. Watch the deploys finish (both workflows run, because the push touches the API and the site):

   ```powershell
   gh run watch
   ```

   Pick the **Deploy API to Cloudflare Workers** run. It should end with a green tick. If it fails with a
   permissions error, redo Part 1 step 4.
3. In Cloudflare, open **Workers & Pages** → **sm64-kaizo-api** → **Settings** → **Domains & Routes**.
   `api.kaizo64.org` should be listed as a custom domain.
4. Open <https://api.kaizo64.org/health> in your browser. It should show `{"ok":true}`.
   If the browser shows a certificate or connection error, wait 5–10 minutes and try again: Cloudflare is
   still issuing the certificate.

### Part 3: Add the new login addresses

Logins will go through `api.kaizo64.org` once the site switches, so Discord and Google have to accept it.
Add the new addresses **alongside** the old `workers.dev` ones; don't remove anything yet.

**Discord:**

1. Go to <https://discord.com/developers/applications> and click your app.
2. Click **OAuth2** in the left menu.
3. Under **Redirects**, click **Add Another** and paste:
   ```
   https://api.kaizo64.org/auth/discord/callback
   ```
4. Click **Save Changes** at the bottom of the page.

**Google:**

1. Go to <https://console.cloud.google.com/> and make sure your project is selected in the project picker
   (top left).
2. Open the menu (☰) → **APIs & Services** → **Credentials** (or **Google Auth Platform** → **Clients**).
3. Click your **Web application** client.
4. Under **Authorized redirect URIs**, click **Add URI** and paste:
   ```
   https://api.kaizo64.org/auth/google/callback
   ```
5. Click **Save**. Google says changes can take a few minutes to apply.
6. Go to **Google Auth Platform** → **Branding** (on older screens: **OAuth consent screen** → **Edit app**).
   Under **Authorized domains**, click **Add domain**, type `kaizo64.org` and click **Save**.
   If Google asks you to verify that you own the domain, follow its link to Search Console, choose the
   **Domain** option, and add the `TXT` record it gives you in Cloudflare (**kaizo64.org → DNS → Records →
   Add record**, Type `TXT`, Name `@`). Then come back and save again.

### Part 4: Add the DNS records for the website

In Cloudflare, go to **kaizo64.org → DNS → Records** and click **Add record** for each row below.
For **every** record, click the orange cloud so it turns grey and says **DNS only**, leave TTL on **Auto**,
then click **Save**. (GitHub can't issue the site's HTTPS certificate if Cloudflare's proxy sits in front.)

| Type | Name | Content |
|---|---|---|
| `A` | `@` | `185.199.108.153` |
| `A` | `@` | `185.199.109.153` |
| `A` | `@` | `185.199.110.153` |
| `A` | `@` | `185.199.111.153` |
| `AAAA` | `@` | `2606:50c0:8000::153` |
| `AAAA` | `@` | `2606:50c0:8001::153` |
| `AAAA` | `@` | `2606:50c0:8002::153` |
| `AAAA` | `@` | `2606:50c0:8003::153` |
| `CNAME` | `www` | `muratoreed.github.io` |

When you're done, the list shows those nine records, each with a grey cloud, plus the `api` record the
Worker deploy created. Leave the `api` record exactly as it is (it's meant to have an orange cloud).

Check them from PowerShell. The answer should list the four `185.199.x.153` addresses:

```powershell
nslookup kaizo64.org 1.1.1.1
```

### Part 5: Switch the site over

1. Tell the site to use the new API address:

   ```powershell
   gh variable set VITE_API_URL --body "https://api.kaizo64.org"
   ```

2. Rebuild the site with it:

   ```powershell
   gh workflow run web.yml
   ```

   ```powershell
   gh run watch
   ```

   When it finishes, the site at `kaizo.charafest.com` is already using `api.kaizo64.org`. That works
   because the API still accepts requests from the old address.
3. Go to GitHub → the **sm64-kaizo-list** repo → **Settings** → **Pages** (left menu).
4. Under **Custom domain**, replace `kaizo.charafest.com` with `kaizo64.org` and click **Save**.
   From this moment `kaizo.charafest.com` stops serving the site: a Pages site has one custom domain.
5. Wait for the green **DNS check successful** message. If it says the check failed, wait a few minutes,
   make sure the Part 4 records all have grey clouds, and click **Save** again.
6. Wait for the HTTPS certificate. The **Enforce HTTPS** box is greyed out until it's ready, usually a few
   minutes, sometimes up to an hour. Refresh the page now and then. Once you can, tick **Enforce HTTPS**.

### Part 6: Check everything

- [ ] <https://kaizo64.org> shows the list, and the browser tab says **Kaizo64**
- [ ] <https://www.kaizo64.org> ends up on `https://kaizo64.org`
- [ ] <http://kaizo64.org> (no `s`) ends up on `https://kaizo64.org`
- [ ] Open a star, copy its address from the address bar, and paste it into a new tab. The star loads,
      not a GitHub 404.
- [ ] Header pictures show on the list and on star pages
- [ ] **Log in** with Discord works. You'll have to log in again: logins are saved per site address,
      so everyone has to log in once on kaizo64.org.
- [ ] Log out, then log in with Google
- [ ] The mod tools still show (you're still admin)
- [ ] <https://charafest.com> still shows your existing site

If the site loads but says *Couldn't load: Failed to fetch*, the site was built before step 1 of Part 5.
Run `gh workflow run web.yml` again.

### Part 7: Clean up

Once Part 6 all passes:

1. **Porkbun:** remove the old subdomain record.
   1. Go to <https://porkbun.com> and log in → **Account** → **Domain Management**.
   2. Find **charafest.com**, hover over it and click **DNS**.
   3. In the list of current records, find the `CNAME` record with host `kaizo.charafest.com` pointing at
      `muratoreed.github.io`. Click the trash icon next to it and confirm.
   4. Don't touch any other record: they run your charafest.com site.
2. **Stop allowing the old address in the API.** In `apps/api/wrangler.toml`, change the `CORS_ORIGINS` line
   to the following, and delete the comment line above it that mentions `kaizo.charafest.com`:
   ```toml
   CORS_ORIGINS = "https://kaizo64.org,https://www.kaizo64.org"
   ```
3. **Optional: turn off the workers.dev address,** so the API only answers at `api.kaizo64.org`. In the same
   file, change `workers_dev = true` to `workers_dev = false`.
4. Commit and push those changes; the API redeploys by itself:

   ```powershell
   git commit -am "Stop serving the old test addresses"
   ```

   ```powershell
   git push
   ```

5. **Remove the old login addresses.** In Discord (**OAuth2 → Redirects**) delete
   `https://sm64-kaizo-api.muratoreed.workers.dev/auth/discord/callback`, and in Google (your Web client →
   **Authorized redirect URIs**) delete `https://sm64-kaizo-api.muratoreed.workers.dev/auth/google/callback`.
   Save both. Keep the `localhost` ones for local testing.
