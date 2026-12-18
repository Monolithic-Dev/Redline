# Redline · Deployment, Environments and the Clean-Site Rehearsal

**File:** `deployment.md` · **Package:** Redline build spec, contract 1.0.0 · **Prepared:** Sat 21 Nov 2026 · **For:** a coding agent (and Rk)

**Context (identical in every file).** Redline is an Atlassian Forge app for Jira Cloud, built for Codegeist 2026 (category: Apps for Software Teams; hard deadline Wed 23 Dec 01:30 IST = Tue 22 Dec 12:00 pm PT). It is *pull requests for Jira work items*: an agent or a person proposes an edit, Redline shows a redline diff, merges it only if nothing changed underneath, as the reviewing person, and undoes it in one click. A safety net flags damage from edits that bypass Redline and offers a restore. The core has no LLM and no egress. Names of statuses, tools, resolvers, error codes and storage keys are fixed by this package (see `data-model.md`). Never rename them.

**Tags.** **[S]** = confirmed on a documentation page I opened on Sat 21 Nov 2026 (links in `architecture.md`, section 3). **[I]** = my inference. **[C]** = a community, README or vendor claim I could not verify. **⚠ V#** = verify before relying on it; see the V-list in `spikes.md`.

**How to read this file.** Section 1 is what you need. Section 2 is the one-time setup. Section 3 is the daily loop. Section 4 is production and the install link. Sections 5 and 6 cover CI and secrets. Section 7 is the release checklist. **Section 8 is the clean-site rehearsal, which is never cut.** Sections 9 to 11 cover logs, troubleshooting and uninstall. Commands are best known and marked ⚠ where the CLI's help should be checked; the manifest itself is in `project-structure.md`, section 6.

---

## 1. What you need

| Need | Detail |
|---|---|
| Atlassian account | Used for the Developer Console and `forge login` |
| **Dev site** | A Jira Cloud site you administer, for daily work. Atlassian's Forge getting-started page links to a free developer site |
| **Clean site** (and a second one if you can) | A *different* Atlassian account and a new free site, so that the rehearsal is not contaminated by your developer permissions. A second user on it who is a normal member, not an admin |
| Rovo | Must be active on the site for the agent and for MCP [S]. Check by looking for the Rovo icon; if it is missing, an admin turns Rovo on ⚠ confirm on the free plan |
| Node and npm | Node 24 (22 works for tests); the runtime is `nodejs24.x` ⚠ V2 |
| Forge CLI | `npm i -g @forge/cli`, version 10.6.0 or later (needed for the agent prompt `resource:` form [S]) |
| Browser | Chrome or Chromium, plus a second profile for logged-out checks |
| GitHub | A public repository (MIT `LICENSE`), Actions enabled |
| YouTube | A channel; the video must be public [S] |
| Optional | An outside MCP client (Claude Code) for the MCP claim |

---

## 2. One-time setup (Mon 23 Nov, with the spikes)

```bash
npm i -g @forge/cli
forge login                       # asks for your Atlassian email and an API token (Account settings, Security, API tokens)
mkdir redline && cd redline && git init
# create the tree of project-structure.md; commit docs/ first
cd app && npm ci                  # after package.json exists
forge register redline            # best known: registers the app and writes `id:` into manifest.yml ⚠
forge lint                        # validate manifest.yml; fix what V1 and V2 flag
```

⚠ If your CLI has no `register`, run `forge create` in an empty folder with the Jira issue panel template, copy the `id:` line from its manifest into `app/manifest.yml`, and delete that folder.

**Freeze at G1 (Mon 23 Nov):** the `permissions` block of the manifest (four scopes, no `external`). A later scope change forces admin re-consent and a major version [S].

**Spikes** live in `spikes/` at the repository root (a throwaway Forge app, never merged into `app/`) with results in `spikes/results.md` (`spikes.md` has the procedure).

---

## 3. Daily loop and environments

Forge has `development`, `staging` and `production` environments. Use `development` every day and `production` for the submission only; the install link requires a production deploy [S].

| Task | Command (run in `app/`) |
|---|---|
| Work on the panel without Jira | `npm run dev:panel` (mock bridge, `VITE_MOCK=1`) |
| Unit and property tests | `npm test` (`npm run test:watch` while coding) |
| Full local gate | `npm run typecheck && npm run lint && npm test && npm run build` |
| Deploy to development | `npm run forge:deploy` (builds, then `forge deploy`) |
| Install on the dev site | `forge install --site <yoursite>.atlassian.net --product jira --environment development` ⚠ check `forge install --help` |
| Upgrade an existing install (new module or scope) | `forge install --upgrade` with the same options |
| Backend only, fast iteration | `forge tunnel` (functions run locally; **static UI changes need a deploy**) |
| Look at logs | `forge logs` (see section 9) |
| Validate the manifest | `npm run forge:lint` |

Code changes to an installed app are picked up by `forge deploy`; a **new module, scope or permission** needs `forge install --upgrade` and admin consent [S]. Always run `npm run build` before `forge deploy`: the manifest resource paths point at `static/panel/build` and `static/settings/build` (`project-structure.md`, section 5).

---

## 4. Production and the install link

1. `forge deploy -e production` from `app/`, after the release checklist (section 7).
2. Developer Console, your app, **Distribution**, **Edit**, **Sharing**, copy the link [S]. A listing with a paid license in the manifest, or one submitted to the Marketplace, cannot be shared by link [S]; Redline has no license block.
3. Open the link in a browser signed in to the **clean site as its admin**. **Installing users must be site admins** [S], so the Devpost instructions say "an admin of a Jira Cloud site".
4. After G3 (Sun 13 Dec) deploy to production only for fixes, and run the rehearsal again after each.
5. After you submit, do not deploy anything that changes behaviour until judging is over. Keep the install link, the video and the repository public through the judging period ⚠ confirm the exact requirement in the rules.

**Marketplace.** The default decision at G2 (Tue 1 Dec) is no: a listing needs Atlassian's review, a security self-assessment and personal-data requirements (`security-privacy.md`, section 6). The "Best Marketplace app" pool is not claimed unless G2 says yes and the time exists.

---

## 5. CI and production deploy workflow

`.github/workflows/ci.yml` (typecheck, lint, tests with coverage, build, Playwright) is in `project-structure.md`, section 6. It never deploys. Production deployment is implemented separately in `.github/workflows/forge-production-deploy.yml` and is intentionally manual.

Before using it, configure `FORGE_EMAIL` and `FORGE_API_TOKEN` as GitHub Actions secrets and create a protected GitHub `production` environment. The workflow requires the manual input `DEPLOY`, serializes production deploys, reruns the source and UI gates, runs Forge lint, and only then runs `forge deploy -e production`. It does not run until both secrets exist.

The workflow is equivalent to the following guarded job:

```yaml
name: deploy
on: workflow_dispatch
jobs:
  deploy:
    runs-on: ubuntu-latest
    environment: production            # a protected environment; add yourself as the required reviewer
    defaults: { run: { working-directory: app } }
    env:
      FORGE_EMAIL: ${{ secrets.FORGE_EMAIL }}
      FORGE_API_TOKEN: ${{ secrets.FORGE_API_TOKEN }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 24, cache: npm, cache-dependency-path: app/package-lock.json }
      - run: npm ci --ignore-scripts
      - run: npm test
      - run: npm run build
      - run: npx forge lint
      - run: npx forge deploy --non-interactive -e production   # ⚠ confirm the flag in `forge deploy --help`
```

The token acts with your account's full authority: create it on a dedicated Atlassian account if you can, store it only as a repository secret, and never print it.

---

## 6. Secrets and environment variables

Redline needs **no secret at runtime**. These exist only for tooling and are never committed (`.env` is git-ignored).

| Name | Where set | Used by |
|---|---|---|
| `FORGE_EMAIL`, `FORGE_API_TOKEN` | local shell or GitHub secrets | `forge` in CI (optional deploy job) |
| `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN` | local `.env` | the benchmark scripts in `app/bench` (REST client) |
| `BENCH_PROJECT_KEY` | local `.env` | the benchmark scripts |
| `VITE_MOCK` | `npm run dev:panel`, Playwright | the mock bridge |
| `NODE_ENV` | tooling | build mode |

---

## 7. Release checklist (every production deploy)

- [ ] `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` are green; `npm run test:ui` is green.
- [ ] `forge lint` passes. `git diff manifest.yml` shows no new scope, no `external`.
- [ ] Version bumped in `package.json` and `src/core/version.ts`; tag `vX.Y.Z` with a one-line release note.
- [ ] Security checklist of `security-privacy.md`, section 7 (final run on Sat 19 Dec).
- [ ] `forge deploy -e production`, then `forge install --upgrade -e production --site <clean site>` if a module or scope changed.
- [ ] Rehearsal R-lite (section 8, steps 3 to 5) passes on the clean site.

---

## 8. The clean-site rehearsal (never cut)

**Why.** The judge path fails in ways that never show on your own site: an admin toggle off, an empty site, first-use consent, a user without edit rights, a project that is team-managed instead of company-managed. The rehearsal finds them while there is time.

**When.** R1 on M1 (Sun 6 Dec); R2 on Mon 14 Dec (the first day after the freeze); R3 on Thu 17 Dec; **R4 on Fri 18 Dec** with someone who has never seen the app and only the README and the Devpost text. Each run is timed.

**Steps.**

| # | As | Action | Expected |
|---|---|---|---|
| 1 | You | Create a new free Jira site with a new account (not your developer account). Invite a second user as a normal member. Confirm Rovo is active | Site ready |
| 2 | Clean-site admin | Open the production install link and install | Consent screen lists the four scopes; install succeeds. Start the stopwatch at the link |
| 3 | Admin | Open Redline from the apps menu; pick the project; **Create sample issue and proposal**; open the issue | The panel shows one waiting proposal, Medium risk, with the redline. Stop the stopwatch at the first redline on screen. **Target: 3 minutes or less** (`prd.md`, success metrics) |
| 4 | Admin | **Merge**; read the result banner; **Undo this merge** | Merged and confirmed; then undone |
| 5 | Admin | Simulate a colleague edit with no overlap; merge; undo; then simulate one with overlap; **Merge the changes that still apply** | Banner for each; partial merge works; the skipped change is listed |
| 6 | Member (not admin) | Open the sample issue | The panel is visible (members can edit); merge works; a user with view-only access sees no panel [S] |
| 7 | Admin | Rovo chat: choose Redline Assistant; run the first conversation starter on the sample issue | A proposal appears in the panel; the assistant says nothing has changed yet |
| 8 | Admin | Project settings: turn on the safety net; **Protect this issue**; in Jira's own editor delete the table; wait for the event or press **Check now** | Damage banner naming the lost table; **Compare and restore** shows the preview; restore works |
| 9 | Admin | MCP (only if W2 passed): enable external access under Connected apps; connect a client; list tools; propose | Five tools; the proposal appears in the panel |
| 10 | Admin | Settings, Diagnostics, **Run checks** | Three green checks; a recent last-event time |
| 11 | Admin | Uninstall, reinstall | Record whether old proposals are still there. Write the answer in the README (`security-privacy.md`, section 6) |

**Record** for each run: date, who, minutes to first redline, every point of friction, and what you changed. Keep the log in `spikes/results.md` (rehearsal section). A run with any failure at steps 2 to 7 blocks submission until it passes twice in a row.

---

## 9. Logs and diagnostics

- **Where.** `forge logs` for the CLI (⚠ check `forge logs --help` for the environment and time-window options) and the Developer Console's logs and metrics pages. Each Redline log line is `{op, issue, cs, code, ms}`, so to follow a changeset search for its `cs_` id.
- **In the app.** Project settings, Diagnostics: three self-checks, today's counters, the last update event and the last scan. Use it first.
- **Limits to remember.** Log output is capped at about 100 lines per runtime-minute [S]; functions time out at 25 seconds [S].
- **Debug recipe for a failed merge.** Find the `cs_` id in the panel's timeline, search the logs for it, read the `code`, then look it up in `data-model.md`, section 1.3.

---

## 10. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Panel is blank | Vite `base` is not `'./'`, or the resource path does not point to the build folder | Fix `vite.config.ts`, `npm run build`, `forge deploy`; open the iframe's console (⚠ V7) |
| `forge deploy` says the resource path is missing | UI not built | `npm run build` first |
| `forge lint` rejects the manifest | A ⚠ line of the manifest (V1, V2) | Read the message; fix; update `project-structure.md` too |
| Jira says the app needs an upgrade | New scope or module | `forge install --upgrade`; admin approves |
| A 401 or a consent error in the panel | First use of `asUser` (⚠ V5) | Approve access when prompted, then reload |
| No update events arrive | App not installed in that environment, or events delayed [C] | `forge install --upgrade`; check logs; use **Check now**; the hourly scan is the fallback |
| Rovo agent missing | New module not installed, or Rovo not active | Upgrade the install; activate Rovo; look in the Rovo agents list |
| MCP client lists nothing, or cannot connect | External access not enabled; wrong `<appId>`; preview limits | Enable it under Connected apps; check the UUID; follow `agent-surface.md`, section 5 |
| Install link asks for admin | Installers must be site admins [S] | Use an admin account |
| Many `RATE_LIMITED` | Quota or lock contention | Wait; look at `reason` in `details`; reduce scan batches |
| CI fails, local passes | Node version or Playwright browsers | Use Node 24 (or 22 consistently); `npx playwright install --with-deps chromium` |

---

## 11. Uninstall, rollback and shutdown

- **Uninstall** (site admin, Jira apps settings, or `forge uninstall`): Forge removes the app's storage according to its own policy ⚠ verified in rehearsal step 11. Before uninstalling, a project admin can export history (`exportHistory`).
- **Rollback.** Check out the previous tag, `npm run forge:deploy`, then `forge deploy -e production`. Records carry `schema: 1`, and Redline never rewrites records in bulk, so older code reads newer data of the same schema.
- **Emergency off** (no global kill switch is built): a project admin sets the review mode to "Review every proposal", turns the safety net off, or the site admin uninstalls. Redline writes nothing on its own, so turning it off cannot leave an issue half-changed.
