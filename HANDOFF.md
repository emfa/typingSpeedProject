# Handoff: where things stand

Last updated 22 November 2026, when work moved from a Claude Code cloud session to the owner's own machine. Read `README.md` for how the system works; this file is the current state and what is left.

The owner is the groom's sibling. They and Kaif are the two hosts.

## Live now

| What | State |
| --- | --- |
| Site | **https://kaifwedsjabeen.in**, served by the Cloudflare Worker `kaif-jabeen` (custom domain attached by deploy; `www` redirects to the bare domain) |
| Deploys | Cloudflare Workers Builds, connected to this GitHub repo. **Production branch: `claude/review-analysis-mx2n3q`**. A push to it builds and deploys in about a minute (`npm run build`, then `npm run deploy`, which applies D1 migrations, then deploys) |
| Database | D1 `kaif-jabeen` (id in `wrangler.jsonc`). Migrations `0001_init.sql` and `0002_guest_profile.sql` (7 December 2026) are applied |
| Secrets | `HOST_LOGINS` (the owner and Kaif, a passphrase each) and `SESSION_SECRET` are set on the Worker in the Cloudflare dashboard. They are not in this repo and must never be |
| Guests | 39 of Kaif's guests imported on 18 November with their P.S. line numbers kept. None from Jabeen yet |
| Guide for Kaif | A Claude doc, "kaifwedsjabeen.in: how the invite works", in the owner's claude.ai account. Update it when behaviour changes |

## Decisions made along the way

- **Cloudflare Worker + D1**, not Claude artifacts: an artifact that stores data cannot be shared publicly, so it could not save RSVPs.
- **Invite only.** No open links. `/` redirects to `/host`; any address that is not a guest's code is the 404 "Invite not found" page (`src/missing.*`).
- **Random link codes** (`k-name-xxxxxx`), minted by the Worker. The old signed codes from the artifact version were never sent and are not used.
- **Host sessions end after 5 idle minutes** (`HOST_IDLE_SECONDS`, default 300) **and when the browser closes**. The console's 30-second refresh does not count as activity.
- **Up to 4 seats per reply**, veg / non-veg as plate counts.
- **"Qubool hai, I'm in"** is the yes. The agreed fallback, if the family prefers, is "Yes, I'm in".
- **Two invite types** (December 2026), chosen in the console when a guest is added and never changed afterwards. **Work** is the original invite for Kaif's colleagues: the terminal, the P1-bridge-call paragraph and the engineering P.S. lines. **Friends** (changed 7 December at Kaif's request) has the same terminal, the owner's two-part paragraph ("Happy to share some special news with you all — I’m getting married! 💍" / "With the blessings of Allah and our families, …"), a P.S. from Jabeen's warm lines (never the "agenda" one), no `$ rsvp` line under the form, a plain "Your reply: …" line after replying, and the **nikah open**: tagged "You are invited", with their When, calendar and curl starting at the nikah time. The server decides all of it, so a Work page's source never says the nikah is open to anyone. Every guest added before this is Work. Migration `0002_guest_profile.sql` adds the `profile` column. **Once Friends guests exist, never revert past this change** (a git revert, or Cloudflare's Worker → Deployments → Rollback to an older version): their invites would turn into the Work invite.
- **"Invite not found" is plain for every visitor** (no terminal), since a friend with a cut-off link lands there too.

## Open items

1. **A test reply sits on a real guest.** The owner tested a real guest's link before launch, so one guest has a reply they never sent. Either that guest switches it from their link, or clear it (see "The live database" below), or add a "Clear reply" button to the console's rows (suggested, not built).
2. **Times and venue name** are not set yet. The hosts enter them in the console (The day). The invite shows "TBA" and "See it on the map" until then.
3. **Personal notes** for guests: none yet. Entered in the console per guest.
4. **Jabeen's guest list** has not arrived.
5. **Security checks only the owner can do** (from the security audit of 23 November; its report is outside the repository):
   - In Cloudflare, Worker → Settings → Variables and Secrets: `HOST_LOGINS` passphrases must not be any test or example value in this repository (`correct horse battery`, `kaif local passphrase`, `a local passphrase`) or reused elsewhere, and `SESSION_SECRET` must be a long random value.
   - In Cloudflare, check the Workers and D1 plan's daily limits. The site now limits reply saves and counted visits per guest, but only a Cloudflare rate-limiting rule can cap requests from the whole internet.
   - On GitHub, Settings → Code security: turn on Dependabot alerts and secret scanning (free for public repositories).
   - Use two-factor sign-in on the Cloudflare and GitHub accounts: a push to the production branch deploys the site.
6. **Two claude.ai updates were blocked on 7 December** (that session could no longer reach the owner's artifacts):
   - Republish the "Qubool" design-system artifact (link in `CLAUDE.md`) with `components/bundle.js`, `personalisation.md` (updated again on 7 December: Friends have the terminal), `design-system.json` and `components/GuestTable/README.md`. The published copy's `design-system.json` is probably invalid JSON from the 23 November security change; the repository's is fixed.
   - Add to Kaif's guide: pick **Invite: Work or Friends** before pressing Add; it goes back to Work after every Add, and a guest's invite can't be changed later (before the link is sent, Remove and add them again, which makes a new link). Friends get the same terminal (so the tricks work for them too), a warmer paragraph and the nikah.
7. **Optional tidy-ups:**
   - Merge this branch into `main`, then set the production branch back to `main` in Cloudflare (Worker, Settings, Build). `main` still holds the old Angular app.
   - Make the GitHub repo private. Nothing secret is in it, but guests' colleagues are engineers.
   - Delete the retired claude.ai invite and host-console artifacts (ids in `CLAUDE.md`) once the owner agrees.

## Working on your own machine

```bash
git clone https://github.com/emfa/typingSpeedProject.git
cd typingSpeedProject
git checkout claude/review-analysis-mx2n3q
npm install
npm run test:setup        # downloads Chromium and WebKit for the tests, once
npm test                  # about 400 checks against a local Worker; nothing touches Cloudflare
npm run test:browsers     # every page at every screen size in Google Chrome and WebKit
```

To click around locally, create `.dev.vars` (git-ignored) with test values, then:

```bash
npm run db:migrate:local
npx wrangler dev          # http://localhost:8787/host
```

```
HOST_LOGINS={"Me":"a local passphrase"}
SESSION_SECRET=any-local-string-of-at-least-32-characters
```

To ship: commit, `npm test`, push the branch. Cloudflare deploys it. Check https://kaifwedsjabeen.in afterwards.

## The live database

Read or change it from your machine with Wrangler, after `npx wrangler login` (opens a browser to your Cloudflare account):

```bash
npx wrangler d1 execute DB --remote --command "SELECT name, sender, sent_at, opens FROM guests ORDER BY position"
npx wrangler d1 execute DB --remote --command "SELECT name, coming, seats, veg, nonveg, updated_at FROM rsvps"
```

Writes are live and immediate; guests see them at once. Prefer the console for anything it can do. To remove one reply (open item 1), find the guest's code first, then `DELETE FROM rsvps WHERE id = '<code>'` (the history stays in `rsvp_log`). Never paste query results with guest names into this repository.
