# Phase 8 · Hardening and release

**File:** `phases/phase-8-hardening-and-release.md` · **Package:** Redline build spec, contract 1.0.0 · **Prepared:** Mon 23 Nov 2026 · **For:** Rk and the coding agent that executes this phase

**Context (identical in every file).** Redline is an Atlassian Forge app for Jira Cloud, built for Codegeist 2026 (category: Apps for Software Teams; hard deadline Wed 23 Dec 01:30 IST = Tue 22 Dec 12:00 pm PT). It is *pull requests for Jira work items*: an agent or a person proposes an edit, Redline shows a redline diff, merges it only if nothing changed underneath, as the reviewing person, and undoes it in one click. A safety net flags damage from edits that bypass Redline and offers a restore. The core has no LLM and no egress. Names of statuses, tools, resolvers, error codes and storage keys are fixed by this package (see `data-model.md`). Never rename them.

**Tags.** **[S]** = confirmed on a documentation page I opened on Sat 21 Nov 2026 (links in `architecture.md`, section 3). **[I]** = my inference. **[C]** = a community, README or vendor claim I could not verify. **⚠ V#** = verify before relying on it; see the V-list in `spikes.md`.

**How to read this file.** This is a standalone runbook: you need the spec files (cited by name and section) but not the other phase files. **(agent)** marks work the coding agent does; **(Rk)** marks work only the person can do (browser, accounts, site admin, recording, judgement). Work the checklists top to bottom, one task per pull request (`project-structure.md`, section 7). If a spec is wrong or silent, write one line in `docs/CHANGES.md` and take the most conservative reading; never rename anything in `data-model.md`.

---

## 0. Header

| Item | Value |
|---|---|
| Phase | 8 of 9: Hardening and release (slice F, first part) |
| Goal (done means) | Production carries the frozen build as version 1.0.0; clean-site rehearsals R2 (Mon 14 Dec) and R3 (Thu 17 Dec) pass and are timed with the median to the first redline at 3 minutes or less; the README and docs follow `submission.md` section 14; the final benchmark numbers match the report; the release and security checklists are clean |
| Dates and budget | Mon 14 – Thu 17 Dec. Task hours 7 Full / 6 Lite (`T-F01` 3 / 2 for R2 and R3, `T-F02` 1.5, `T-F03` 1, `T-F06` 1.5); no spike hours. Share of the time box: 8 % of task hours |
| Preconditions | Phase 7 is done (tags `phase-7-done`, `g3-freeze`); the manifest is frozen; `bench/results/report.md` exists; `docs/CHANGES.md` has the 'Numbers at G3' block. R1 passed at M1 and its log is in `spikes/results.md` |
| Specs implemented | `deployment.md` sections 4, 7, 8 and 9; `security-privacy.md` sections 7 and 9; `submission.md` sections 5, 6, 9, 10, 14 and 15; `testing.md` sections 13 and 14; `roadmap.md` sections 4.6 and 6; `edge-cases.md` rehearsal rows E-J01 to E-J11 |
| Roadmap tasks | T-F01 (R2 and R3 only, the R4 part is in phase 9), T-F02, T-F03, T-F06 |
| Full or Lite | Full: 7 h. Lite: 6 h (R2 and R3 take 1 hour each because rehearsal steps 8 and 10, the safety net and diagnostics, do not exist). No new features in either build |

## Where this phase sits

- Previous: phase 7, benchmark, corpora and freeze (Fri 11 – Sun 13 Dec), ends with tags `phase-7-done` and `g3-freeze` and the gate G3.
- This phase: Mon 14 – Thu 17 Dec, ends with tag `phase-8-done` (the production release).
- Next: phase 9, video, Devpost and submit (Thu 17 – Sat 19 Dec), starts with the Devpost draft and the recording.

### Preconditions, checked

| Must be true | Check |
|---|---|
| Previous phase is tagged | `git tag --list phase-7-done g3-freeze` prints both |
| The freeze held | `git diff g3-freeze -- app/manifest.yml` prints nothing at the start; `grep -c "permissions.external" app/manifest.yml` prints 0 |
| Benchmark report exists | `ls app/bench/results/report.md`; `grep -c "FILL" app/bench/results/report.md` prints 0 |
| Production install link known | The link is in `docs/CHANGES.md` (from `T-M01`, Developer Console, Distribution, Sharing) |
| A new site can be created | Rk has an unused email address for a fresh Jira Cloud free site, and a second email for the member |

---

## 1. Tasks

### T-F01 · Clean-site rehearsals R2 (Mon 14 Dec) and R3 (Thu 17 Dec) · **(Rk)** · 3 h

*Source: `roadmap.md`, task T-F01. Roadmap proof: `deployment.md`, section 8. Roadmap done-when: Each run is timed; the median of three to the first redline is 3 minutes or less; R4 passes with someone who has only the README and the Devpost text*

Rules: `deployment.md` section 8 (all 11 steps; Lite skips 8 and 10), section 7 (after any change repeat steps 2 to 7), `testing.md` section 13. Each run is timed with a stopwatch from the install link to the first redline on screen. R4 (with someone who has only the README and the Devpost text) is in phase 9.

**Steps.**

1. [ ] **R2, Mon 14 Dec (1.5 h; Lite 1 h):** on a **new** free site with a new account (step 1), using the production install link. Use the project type that R1 did not (R1 used company-managed or team-managed; `E-J05` requires both to be rehearsed). Run steps 1 to 11 in order; Lite skips 8 and 10.
2. [ ] Step 2 to 3 are timed: stopwatch at the link, stop at the first redline on screen. **Target 3 minutes or less.** Step 4: **Merge**, read the banner, **Undo this merge**. Step 5: **Simulate edit: no overlap**, merge, undo; **Simulate edit: overlap**, **Merge the N changes that still apply**. Step 6: as the member, open the sample issue and merge. Step 7: Rovo chat, first conversation starter, a proposal appears and the assistant says nothing has changed yet.
3. [ ] Step 8 (Full): project settings, turn on the safety net, **Protect this issue**, delete the table in Jira's own editor, wait for the event or press **Check now**, see the damage banner, **Compare and restore**, **Restore this version**. Step 9 (only if W2 passed): enable external access under Connected apps, connect a client, list five tools, propose. Step 10 (Full): Settings, Diagnostics, **Run checks**, three green checks and a recent last-event time. Step 11: uninstall, reinstall, record whether old proposals survived (`E-J11`).
4. [ ] Open the sample issue from a board or backlog view once and record whether the panel shows there (`E-J10`). With Rovo off or the external access off (if the site allows it), record what the user sees (`E-J07`, `E-J08`).
5. [ ] Record in `spikes/results.md` (rehearsal section): date, who, minutes to first redline, every point of friction, what was changed. File each failure for the agent as a task; fixes are bug fixes only (the freeze holds) and each fix repeats steps 2 to 7. A run with any failure at steps 2 to 7 blocks submission until it passes twice in a row.
6. [ ] **R3, Thu 17 Dec (1.5 h; Lite 1 h):** the same table on another new site or a reset one, against the **final production deploy** made by `T-F06`; it is also the check that the install link from a fresh browser profile works. The median of R1, R2 and R3 to the first redline is written in `docs/CHANGES.md`; the README may say '3 minutes' only if the median is 3 minutes or less.
7. [ ] Write the answer to the uninstall and reinstall question (`E-J11`) into the README 'What Redline cannot do' neighbour sentence ('If you uninstall and reinstall, ...') exactly as observed.

**Rehearsal checks these edge cases cover** (proof is the rehearsal, not a unit test; write the observed result next to each in `spikes/results.md`).

| Test title | Required behaviour (from `edge-cases.md`) | Proof | Pri |
|---|---|---|---|
| `E-J05 Team-managed against company-managed projects` | Rehearsed in both. The sample sets priority only when the project offers it. If labels cannot be set, the project is refused for samples with a clear message, because the label `redline-sample` marks sample issues | rehearsal | P0 |
| `E-J07 Rovo is not on the site` | Redline Assistant is missing. Everything else works. The test instructions say to skip Test 3 | rehearsal | P0 |
| `E-J08 External MCP access is off` | The outside client cannot list tools. The README says an admin must turn it on. The demo does not depend on it | rehearsal | P1 |
| `E-J10 The sample issue is opened from a board or backlog instead of the full page` | The panel shows in that issue view too, or the instructions say to open the full issue **[I]** | rehearsal | P1 |
| `E-J11 Uninstall, then reinstall` | Record whether stored data survived. Write the answer in the README | rehearsal | P1 |

**Done when.** R2 and R3 pass with every step recorded; the median of three to the first redline is 3 minutes or less, or the README states the real number; every failure found is fixed and steps 2 to 7 pass twice in a row.

### T-F02 · README and docs · **(agent)** · 1.5 h

*Source: `roadmap.md`, task T-F02. Roadmap proof: read-through. Roadmap done-when: The README follows `submission.md`, section 14; section 6 is word for word the same everywhere*

Rules: `submission.md` section 14 (the README draft), section 5 (the claims ledger and the never-say list), section 6 (honest limits, word for word), section 7 (related-work wording after G3), section 9 (setup and test instructions). The agent writes; Rk reads it through as the judge would.

**Files.**

- [ ] `README.md`
- [ ] `LICENSE`
- [ ] `docs/CHANGES.md`
- [ ] `docs/README-agents.md (optional, only if the README section 'Agents' would exceed 15 lines)`

**Steps.**

1. [ ] Build `README.md` from the draft in section 14, replacing every bracket with real text or deleting the sentence: demo video link (a placeholder until the video is public on Fri 18 Dec; phase 9 fills it), the install link, judge instructions (the paste-ready 'Setup' and 'Test 1' to 'Test 5' blocks of section 9, with button names exactly as in `ux-flows.md` section 11.3), how it works (the architecture picture and the write protocol in five lines), Evidence (the numbers from `docs/CHANGES.md`, section 'Numbers at G3', and the report), What Redline cannot do, Related work (the wording from section 7 after the G3 re-read), Develop (`npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `forge deploy`), Agents (the skill file path `app/skills/redline/SKILL.md` and the MCP connection steps from W2) and Licence.
2. [ ] Section 6 of `submission.md` ('Honest limits') is pasted word for word. A check compares the README text with the in-app string and the `submission.md` source: `grep -c` of the first sentence of section 6 returns 1 in each of `README.md`, `app/static/panel/src/strings.ts` and `docs/submission.md`.
3. [ ] Claims ledger: for every sentence in the README that states a number, a capability or a comparison, find its row in `submission.md` section 5 and its evidence (a command output, a test, or a rehearsal log). Delete any sentence with no evidence. The never-say list is searched with `grep -in` for each forbidden phrase and must return no match.
4. [ ] Add an MIT `LICENSE` file; confirm `package.json` has `"license": "MIT"`. Confirm no secrets: `git grep -nE "ATATT|ghp_|FORGE_API_TOKEN=|JIRA_API_TOKEN=" -- . ':!docs'` prints nothing.
5. [ ] Confirm every link in the README resolves from a logged-out browser once the repository is public (**Rk**: make the repository public now, turn on secret scanning and Dependabot alerts).
6. [ ] Record the answer to the uninstall and reinstall question (`E-J11`) from `T-F01` in the README.

**Done when.** The README follows the section 14 structure with no bracket or `[FILL` left; section 6 is identical in the README, the app and `submission.md`; the repository is public with an MIT licence and no secrets.

### T-F03 · Final benchmark · **(agent)** · 1 h

*Source: `roadmap.md`, task T-F03. Roadmap proof: `bench:report`. Roadmap done-when: Numbers in the README, story and video match the report*

Rules: `testing.md` section 14 (say only what a command produced) and `submission.md` section 8 (the paragraph to publish). Rerun only what changed after the benchmark.

**Files.**

- [ ] `app/bench/results/*`
- [ ] `README.md (Evidence)`
- [ ] `docs/submission.md (sections 4, 8, 14 numbers)`

**Steps.**

1. [ ] Find whether anything the benchmark exercises changed after the run: `git diff <commit-in-report> -- app/src/core app/src/adapters app/bench`. If there is a difference, rerun in the order of `T-E06` (seed, control, reseed, Redline, interleaving, report: about 60 minutes of mostly unattended time) and keep the old report as `report-<date>.md`; if there is none, keep the report.
2. [ ] Run `cd app && npm test -- --reporter=verbose 2>&1 | grep -E "^(GOLDEN|PROPERTY|INTERLEAVINGS|IDEMPOTENCY|SAFETY-CORPUS) "` and compare with 'Numbers at G3'; update `docs/CHANGES.md` if any number changed, and run `npm run bench:report` again for the final file.
3. [ ] Replace the numbers in the README (Evidence), the Devpost story (`submission.md` section 4) and the video narration notes (`submission.md` section 11, the 4:05 to 4:30 row) by the final values. Every number must appear in a test log or `bench/results/report.md`: a table of 'claim, value, source' goes into `docs/CHANGES.md`.
4. [ ] Delete any sentence for which there is no number. The 'undetected' interleaving count is reported as measured; it is not zero by design, and the text must say so (`submission.md` section 8).

**Done when.** Every number in the README, the story and the video notes appears in the final report or a test log, with a 'claim, value, source' table in `docs/CHANGES.md`.

### T-F06 · Release checklist and production (Wed 16 Dec) · **(Rk)** · 1.5 h

*Source: `roadmap.md`, task T-F06. Roadmap proof: checklists. Roadmap done-when: Production deployed; install link tested from a fresh profile; audits clean*

Rules: `deployment.md` section 7 (release checklist, every production deploy), `security-privacy.md` section 7 (supply chain and release hygiene, with the commands), `security-privacy.md` section 9 (text to publish). This is done before R3 so R3 tests the final deploy.

**Steps.**

1. [ ] Run the commands of `security-privacy.md` section 7 in `app/`: `npm ci --ignore-scripts`; `npm audit --omit=dev --audit-level=high` (no high or critical finding in what ships); `npx license-checker --production --summary` (read any non-permissive license; record the Atlaskit answer, V11); the `git grep` for `dangerouslySetInnerHTML|innerHTML|eval(|new Function` in `static` and `src` (review every hit); the `git grep` for secrets (none). Fix findings before continuing.
2. [ ] Release checklist (`deployment.md` section 7): `npm run typecheck && npm run lint && npm test -- --coverage && npm run build && npm run test:ui` green; `forge lint` passes; `git diff g3-freeze -- app/manifest.yml` shows no new scope and no `external`; bump the version in `app/package.json` and `app/src/core/version.ts` to `1.0.0` and run `npm test -- service/contract` (the contract test reads the version); commit `chore(release): T-F06 v1.0.0` and tag `v1.0.0` with a one-line release note.
3. [ ] Deploy: `cd app && forge deploy -e production`; if a module or scope changed since the last install (it should not after G3), `forge install --upgrade -e production --site <clean site>`. If `forge deploy` reports a major-version or scope change, **stop**: that forces admin re-consent for every installer and means the freeze was broken (`project-structure.md` section 6).
4. [ ] Install-link test from a fresh browser profile and a different account: open the link from the Developer Console (Distribution, Sharing) and install on a clean site. This is the R-lite check (`deployment.md` section 8, steps 3 to 5): sample, merge, undo pass on the production app.
5. [ ] Check the logs once: `forge logs -e production` shows one structured line per request and no issue text (`deployment.md` section 9). If a line carries issue text, that is a P0 privacy bug: fix and redeploy.
6. [ ] From now on the production deployment stays up and unchanged until the results are announced. After any change repeat rehearsal steps 2 to 7. Write the release line in `docs/CHANGES.md` and create the tag `phase-8-done`.

**Done when.** Production runs `1.0.0`; the audits are clean (or each finding is recorded and accepted); the install link works from a fresh profile on a clean site; `forge logs -e production` has no issue text.

---

## 2. Real-world engineering concerns

| Concern | Mechanism | Proof |
|---|---|---|
| No scope or manifest drift after the freeze | Four scopes; no `permissions.external`; a scope or egress change after release forces a major version and re-consent (`project-structure.md`, section 6) | `git diff g3-freeze -- app/manifest.yml` in `T-F06`; `forge lint` |
| Supply chain | Exact versions, `npm ci --ignore-scripts`, no high or critical audit findings, permissive licenses only | `npm audit --omit=dev --audit-level=high`; `license-checker` output saved in `docs/CHANGES.md` |
| Secrets and privacy | No token in the repository; logs carry ids and counts only; no egress | secrets `git grep`; `forge logs -e production` |
| Honesty of claims | Every number from a command; the limits text word for word; the never-say list | `T-F03` claim table; `T-F02` grep checks |
| Real-site first-use failures | Admin toggle, consent prompt, member without edit rights, team-managed projects, Rovo off | R2 and R3 (`E-J01` to `E-J11`) logged in `spikes/results.md` |
| Rollback | A bad production deploy is rolled back by redeploying the previous tag (`deployment.md` section 11) | `git tag --list` has `m1`, `g3-freeze`, `v1.0.0`; the redeploy command is in `docs/CHANGES.md` |
| Platform quotas and limits in the wild | Handler budgets, the 100 log lines per minute limit, storage quotas | diagnostics run on the clean site (Full); `forge logs` read |

---

## 3. Definition of done

- [ ] R2 (Mon 14 Dec) and R3 (Thu 17 Dec) are logged in `spikes/results.md` with date, who, minutes to the first redline, friction and fixes; steps 2 to 7 passed twice in a row; the median of R1, R2 and R3 is in `docs/CHANGES.md`.
- [ ] `git tag --list v1.0.0 phase-8-done` prints both; `grep -n "1.0.0" app/package.json app/src/core/version.ts` shows the same version in both files.
- [ ] `cd app && npm run typecheck && npm run lint && npm test -- --coverage && npm run build && npm run test:ui` pass on the tagged commit; `forge lint` passes.
- [ ] `git diff g3-freeze -- app/manifest.yml` prints nothing, or only reviewed non-scope text; the manifest has four scopes and no `permissions.external`.
- [ ] `README.md` has no `[FILL` and no bracket left except the video link; section 6 is identical in the README, `strings.ts` and `submission.md`; `LICENSE` is MIT; the repository is public with secret scanning on.
- [ ] `docs/CHANGES.md` has the 'claim, value, source' table and every number in the README matches `app/bench/results/report.md` or a test log.
- [ ] `npm audit --omit=dev --audit-level=high` reports nothing; the secrets `git grep` prints nothing; `forge logs -e production` shows no issue text.
- [ ] The install link works from a fresh browser profile on a clean site (sample, merge, undo).

---

## 4. Risks and blockers

| Risk | Likelihood and sign | Mitigation | Fallback |
|---|---|---|---|
| A rehearsal finds a failure at steps 2 to 7 after the freeze | Moderate; sign: R2 on Mon 14 Dec fails | Bug fixes only; fix, redeploy, repeat steps 2 to 7; keep R2 early so there are three days of buffer | If a fix needs a scope or manifest change, do not ship it; remove the feature or the claim instead |
| The 3-minute median is not reached | Moderate | Time each step; remove clicks that are not about the redline; the sample button is the first control | Report the real median in the README and Devpost text; never write '3 minutes' |
| `npm audit` shows a high finding in a runtime dependency | Low | Update the package and rerun the tests; if no fix exists check whether the code path is reachable | Record the finding and the reasoning in `docs/CHANGES.md`; do not hide it |
| Production deploy needs a major version bump (scope change) | Low | No scope was added after G1 (`project-structure.md`) | Roll back to the previous commit and redeploy |
| A benchmark rerun gives a worse number | Low to moderate | Report the new number; the claim follows the report | If Redline loses content, it is a P0: stop and fix (`roadmap.md` section 7, risk 3) |
| The phase runs over 1.5 times its 7 hours (limit 10.5) | Watch at the end of Wed 16 Dec | Cut the optional `docs/README-agents.md` and the extra docs pages; keep the rehearsals and the release checklist | Merge the README polish into phase 9's buffer on Fri 18 Dec only if R4 is not delayed |

---

## 5. Time budget

- **Hours:** 7 Full / 6 Lite (`T-F01` R2 and R3 3 / 2, `T-F02` 1.5, `T-F03` 1, `T-F06` 1.5). **Days:** Mon 14 – Thu 17 Dec. **Share of the time box:** 8 % of task hours.
- **If it runs long (1.5 rule, `roadmap.md` section 2; limit 10.5 hours Full, 9 Lite):** cut first extra docs pages, then README sections beyond what Devpost links, then the Lite-like skip of rehearsal steps 8 and 10 on R3 only (R2 keeps them). Never trade a rehearsal for a feature.
- **Never cut:** R2 and R3, the release checklist, the audits, the claims check, the honest-limits text, the public repository with an MIT licence.

---

## 6. Handoff

**The next phase can assume:**

- Production is `1.0.0`, unchanged until results are announced; the install link works from a fresh profile.
- The README is final except for the video link; the numbers in it equal the final report.
- `spikes/results.md` has R1 to R3 logs and the median to the first redline.
- Phase 9 can write the Devpost text, record and publish the video, run R4 and submit without touching the product.

**Commit message pattern:** `type(scope): T-xxx short text` (for example `chore(release): T-F06 v1.0.0`).

**Tag this phase when the definition of done is true:**

```bash
git tag v1.0.0 -m "Redline 1.0.0: Codegeist 2026 release"
git tag phase-8-done
git push origin main --tags
```

**`docs/CHANGES.md` line to write:** `Thu 17 Dec: v1.0.0 deployed to production. R2 <min>, R3 <min>, R1 <min>; median <min>. Audits: <clean|findings>. Numbers table updated.`

---

## 7. Assumptions logged

1. R2 and R3 each use a new free site; R2 uses the project type that R1 did not, so `E-J05` (team-managed and company-managed) is covered.
2. The production release is made on Wed 16 Dec (`T-F06`) so R3 on Thu 17 Dec tests the final deploy; the roadmap lists `T-F06` without a day.
3. Version `1.0.0` is chosen for the release; `src/core/version.ts` and `package.json` must agree (the contract test reads it).
4. The README video link stays a placeholder until phase 9 because the video is public only on Fri 18 Dec.
5. A benchmark rerun happens only if core, adapters or bench code changed after the report's commit.

---

## 8. Spec issues found

- `submission.md` section 15 starts recording on Mon 14 Dec and narration on Wed 16 Dec, but `roadmap.md` budgets the video hours (`T-F04`) in phase 9 (Thu 17 – Fri 18 Dec). Resolved in phase 9: the script is drafted early, the screen recordings are made on the final production deploy after `T-F06`.
