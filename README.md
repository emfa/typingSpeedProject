# Kaif & Jabeen: reception invite

Personal invitations to Kaif and Jabeen's wedding reception, Saturday 26 December 2026, at **kaifwedsjabeen.in**.

Every guest gets a link of their own, such as `kaifwedsjabeen.in/k-arjun-7hq2xm`. Their page:
- opens as a terminal that logs them in by name;
- shows a card with a geometric lattice (a *jaali*) drawn from their name, a personal note, and the date and venue;
- takes their RSVP, with seats and veg / non-veg plates.

Replies are saved straight away. The hosts see who is coming, and the plate counts for the caterer, in a private console at `/host`.

Part of the fun, for an audience of engineers:
- **Link previews:** each guest's link shows their own lattice when pasted into WhatsApp or Slack.
- **Terminal RSVP:** `rsvp --qubool --seats 2 --veg 1` in the page's terminal really does RSVP.
- **curl:** `curl kaifwedsjabeen.in/<their code>` prints the invite as text with an ASCII lattice, and a second `curl` replies.

## How it is built

```
browser ── Cloudflare Worker (worker/) ── D1 database (migrations/)
             ├─ /<code>             a guest's invite, their data and preview baked in
             ├─ /                   redirects to /host
             ├─ anything else       “Invite not found” (404), with no guest's details
             ├─ /api/rsvp/…         save or change a reply
             ├─ /<code>/rsvp        the same, for curl
             ├─ /<code>/invite.ics  calendar file
             ├─ /og/<code>.jpg      the guest's link-preview image
             └─ /host, /api/host/…  the hosts' console, behind a passphrase
```

- **`design-system/project/`** is the Qubool design system: tokens, components, the lattice, the one-liners, and the voice.
  - Read its `README.md` before changing words or looks.
  - The same `bundle.js` runs in the browser and in the Worker, so the lattice, invite hash and P.S. line always match.
- **`src/`** has the two pages (`invite.*`, `host.*`) as plain HTML, CSS and JavaScript.
  - `scripts/build.mjs` inlines everything into `dist/invite.html` and `dist/host.html`.
  - The Worker imports those as text.
- **`worker/`** is the server:
  - `index.js` routes requests, sends plain HTTP to HTTPS, and adds security headers: HSTS, and a CSP that allows only the pages' own scripts by hash (`scripts/build.mjs` writes them to `dist/script-hashes.json`).
  - `guest.js` serves the guest pages, the curl text and the calendar file.
  - `rsvp.js` validates and stores replies.
  - `host.js` handles sign-in and the console's API.
- **`migrations/0001_init.sql`** is the database:
  - `guests` and their notes;
  - `rsvps`, the current reply per guest, and `rsvp_log`, every change;
  - `previews`, the link-preview images;
  - `settings`, the event's times and venue, and whether replies are open;
  - `throttle`, for the sign-in lockout (10 wrong passphrases per address per 15 minutes). Reply saves are limited by Cloudflare's rate limiter instead (`RSVP_LIMIT` in `wrangler.jsonc`: 5 a minute per guest link), and visits count at most once a minute per guest.
- **`static/`** holds plain files: the generic preview image, favicon and robots.txt.

**This repository is public.** Guest names, notes and replies live only in the database, and passphrases only in Cloudflare secrets. Nothing personal belongs in git, and `data/` is ignored for that reason.

## Setting it up on Cloudflare (once)

1. **Create the database.**
   - In the Cloudflare dashboard go to **Storage & databases → D1 → Create database**, and name it `kaif-jabeen`.
   - Its **Database ID** goes in `wrangler.jsonc` (done: `5bea7abe-…`). The ID is not a secret.
2. **Connect this repository.**
   - Go to **Workers & Pages → Create → Import a repository**, and pick this repository.
   - Project name: `kaif-jabeen`, which must match `name` in `wrangler.jsonc`.
   - Build command: `npm run build`.
   - Deploy command: `npm run deploy`. This applies database migrations, then deploys.
   - Production branch: the branch holding this code.
   - If the deploy fails at the migration step with a permissions error, open the D1 database's **Console** tab, paste the contents of `migrations/0001_init.sql`, run it once, and change the deploy command to `npx wrangler deploy`.
3. **Add the two secrets.** In the Worker, open **Settings → Variables and Secrets → Add**, type **Secret**:
   - `HOST_LOGINS`: who may open `/host`, as JSON, each person with their own passphrase of 12 or more characters. For example, `{"Your name": "a long passphrase of your own", "Kaif": "another long passphrase"}`.
   - `SESSION_SECRET`: any random string of 32 or more characters. One way to make one is `openssl rand -hex 32`.
   - Changing someone's passphrase signs them out everywhere; changing `SESSION_SECRET` signs out everyone.
   - Sessions are short on purpose. You are signed out after 5 minutes without a click or key press (the console's automatic refresh does not count) and when the browser closes. To change the limit, add a plain variable `HOST_IDLE_SECONDS` (default 300).
4. **Domain.** `kaifwedsjabeen.in` and `www.kaifwedsjabeen.in` are in `wrangler.jsonc` under `routes`, so the first deploy attaches them. The domain must be on the same Cloudflare account. `www` redirects to the bare domain. These are the only addresses: `workers_dev` is off, so there is no `*.workers.dev` copy of the site.
5. **First visit.**
   - Open `kaifwedsjabeen.in/host` and sign in.
   - Paste the guest list into **Add guests**: names one per line, or the JSON list exported from the old console.
   - Fill in **The day** once times and the venue are known.
   - Each guest's link-preview picture is drawn automatically while the console is open.

Before sending links, open one in a private window, and paste one into a WhatsApp chat to see the preview.

## Day to day, in the console

- **Add a guest:** type their name, choose Kaif or Jabeen, choose the **Invite**: **Work** (the original, for colleagues) or **Friends** (the same terminal, a warmer paragraph, no office jokes, and the nikah open to them), then **Add**. The choice goes back to Work after every Add, and a guest's invite can't be changed afterwards. Copy their link or the ready-made message, send it, and tick **Sent**.
- **Personal note:** use **Add note** on their row. It shows on their card and in their terminal, and nowhere else. This is the part people remember.
- **Replies:** they appear as they arrive, and the page refreshes every 30 seconds. The totals at the top are what the caterer needs.
- **Export CSV:** downloads every guest and reply.
- **Close replies:** untick **Replies are open** when the caterer needs final numbers.
- **Invite only:** there are no open links. Someone not on the list gets added in the console and sent their own link; any other address shows “Invite not found”.

## Working on it

```bash
npm install
npm run test:setup   # once: downloads Chromium and WebKit for the tests
npm test             # every suite in Chromium
npm run test:browsers  # every page at every screen size in Google Chrome and WebKit (Safari's engine)
```

`npm test` builds the pages, starts the Worker locally on a fresh, empty database, and runs about 400 checks in Chromium and over HTTP, starting with a golden check that the Work invite's text is unchanged. `tests/matrix.mjs` opens the invite (fresh and replied, Work and Friends), "Invite not found" and the signed-in console at eight sizes from 1440x900 to 320x640, phones with touch, in dark and light, and checks sideways scroll, 44px tap targets, the table fitting, the heading sizes, the terminal's contrast and the Bismillah font. `test:browsers` runs that suite in the installed Google Chrome and in WebKit over local HTTPS (WebKit keeps the console's Secure cookie only on https). Firefox is not covered: Playwright's Firefox would not start on the development Mac. The tests need access to Google Fonts. Screenshots land in `tests/out/` (`tests/out/matrix/` for every size); compare them with `tests/baseline/` after a change.

To click around locally:

```bash
npm run db:migrate:local
npx wrangler dev
```

For local sign-in, put test values in `.dev.vars`, which git ignores:

```
HOST_LOGINS={"Me":"a local passphrase"}
SESSION_SECRET=any-local-string-of-at-least-32-characters
```

After changing the look of the preview card in `src/host.js`, regenerate the generic image with `node scripts/build.mjs && node scripts/og.mjs`.

Rules that keep sent links working are in `CLAUDE.md`.
