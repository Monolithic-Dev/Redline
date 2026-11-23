# Phase 9 · Video, Devpost and submit

**File:** `phases/phase-9-video-devpost-submit.md` · **Package:** Redline build spec, contract 1.0.0 · **Prepared:** Mon 23 Nov 2026 · **For:** Rk and the coding agent that executes this phase

**Context (identical in every file).** Redline is an Atlassian Forge app for Jira Cloud, built for Codegeist 2026 (category: Apps for Software Teams; hard deadline Wed 23 Dec 01:30 IST = Tue 22 Dec 12:00 pm PT). It is *pull requests for Jira work items*: an agent or a person proposes an edit, Redline shows a redline diff, merges it only if nothing changed underneath, as the reviewing person, and undoes it in one click. A safety net flags damage from edits that bypass Redline and offers a restore. The core has no LLM and no egress. Names of statuses, tools, resolvers, error codes and storage keys are fixed by this package (see `data-model.md`). Never rename them.

**Tags.** **[S]** = confirmed on a documentation page I opened on Sat 21 Nov 2026 (links in `architecture.md`, section 3). **[I]** = my inference. **[C]** = a community, README or vendor claim I could not verify. **⚠ V#** = verify before relying on it; see the V-list in `spikes.md`.

**How to read this file.** This is a standalone runbook: you need the spec files (cited by name and section) but not the other phase files. **(agent)** marks work the coding agent does; **(Rk)** marks work only the person can do (browser, accounts, site admin, recording, judgement). Work the checklists top to bottom, one task per pull request (`project-structure.md`, section 7). If a spec is wrong or silent, write one line in `docs/CHANGES.md` and take the most conservative reading; never rename anything in `data-model.md`.

---

## 0. Header

| Item | Value |
|---|---|
| Phase | 9 of 9: Video, Devpost and submit (slice F, last part and the submission) |
| Goal (done means) | A public YouTube video under 5:00 that plays logged out and matches production; a complete Devpost submission with every bracket replaced; rehearsal R4 passed by someone who had only the README and the Devpost text; the submission shows **Submitted** on Sat 19 Dec and every link was clicked logged out |
| Dates and budget | Thu 17 – Sat 19 Dec. Task hours 13 Full / 12 Lite (`T-F04` 7 / 6, `T-F05` 3, `T-F01` R4 2, `T-F07` 1); no spike hours. Share of the time box: 14 % of task hours. Latest submit day Sun 20 Dec, buffer Mon 21 Dec, hard stop Wed 23 Dec 01:30 IST (Tue 22 Dec 12:00 pm PT) |
| Preconditions | Phase 8 is done (tags `v1.0.0`, `phase-8-done`); production runs `1.0.0` and the install link works; the README is final except the video link; the repository is public; `docs/CHANGES.md` has the numbers table |
| Specs implemented | `submission.md` all sections (1 to 15), especially 4 (paste-ready text), 9, 10, 11 (video), 12 (gallery) and 15 (runbook and checklist); `deployment.md` section 8 (R4); `roadmap.md` sections 1 and 4.6 |
| Roadmap tasks | T-F01 (R4 only, 2 h), T-F04, T-F05, T-F07 |
| Full or Lite | Full: 13 h. Lite: 12 h: the video has no safety-net scene (about 4:05 to 4:30 of the script is the benchmark only), Test 4 is removed from the Devpost instructions, and the gallery has five images (no damage banner) |

## Where this phase sits

- Previous: phase 8, hardening and release (Mon 14 – Thu 17 Dec), ends with tags `v1.0.0` and `phase-8-done`.
- This phase: Thu 17 – Sat 19 Dec, ends with tag `submitted`.
- Next: none. Sun 20 Dec is the latest submit day and Mon 21 Dec the buffer; no feature changes in either.

### Preconditions, checked

| Must be true | Check |
|---|---|
| Phase 8 is tagged | `git tag --list v1.0.0 phase-8-done` prints both |
| Production is unchanged | `git describe --tags` on the deployed commit shows `v1.0.0`; the Developer Console shows the same deployment date as `docs/CHANGES.md` |
| README is final but for the video | `grep -c "FILL" README.md` prints 1 or less (only the video link) |
| The numbers table exists | `docs/CHANGES.md` has the 'claim, value, source' table from `T-F03` |
| A tester is booked for R4 | Someone who has never seen the app agreed to give about 45 minutes on Fri 18 Dec (a colleague, friend or fellow intern); they get only the README and the Devpost text |
| A YouTube account is ready | The channel can upload videos longer than 15 minutes (phone verification done) and Rk can set the visibility to Public |

---

## 1. Tasks

### T-F05 · Devpost draft and images (Thu 17 – Fri 18 Dec) · **(Rk)** · 3 h

*Source: `roadmap.md`, task T-F05. Roadmap proof: `submission.md`, sections 4 and 12. Roadmap done-when: Complete, every bracket replaced*

Rules: `submission.md` sections 1 (the form fields and what each one needs), 2 (theme, category and the one-sentence claim), 3 (which pools to claim), 4 (paste-ready text), 5 (claims ledger and never-say list), 9 (setup and test instructions), 10 (tech requirement), 12 (gallery and alt text), 13 (criteria map). Open the real Devpost form first and fix the table in section 1 if it differs. The agent fills the text; Rk owns the form and the screenshots.

**Steps.**

1. [ ] (Rk) Open the real Devpost form for Codegeist 2026 and compare each field with the table in `submission.md` section 1 (the unchecked items are marked [I]); write differences into `docs/CHANGES.md` and correct the text in `submission.md` section 1 only.
2. [ ] (agent) Fill section 4 (the project story: Inspiration, What it does, How we built it, Challenges, Accomplishments, What we learned, What's next, Limits) with the numbers from the `docs/CHANGES.md` table and the report, replacing every `[FILL` marker or deleting the sentence. The Limits block is section 6 word for word. Run the never-say check with `grep -in` over the final text and fix every hit.
3. [ ] (agent) Fill section 9 (setup and test instructions) with the real install link; the button names are copied from `ux-flows.md` section 11.3; Test 3 (Rovo), Test 4 (safety net) and Test 5 (MCP) stay only when their rehearsal step passed in R2 and R3 (Lite: delete Test 4; W2 failed: delete Test 5 and the MCP sentences). Fill section 10 (tech requirement) with the real module list from the deployed manifest (`jira:issuePanel`, the project settings page, the Home page, `rovo:agent`, the actions, the MCP module, the trigger and the scheduled trigger as they exist in `app/manifest.yml`).
4. [ ] (Rk) Tick the bonus pools only where the condition in section 3 holds: Best Agents if rehearsal step 7 passed and the video shows it; Best Atlassian MCP only if W2 and step 9 passed on a clean site; Best Teamwork Graph and Best Marketplace app are not ticked by default. Record the decision and the reason in `docs/CHANGES.md`.
5. [ ] (Rk) Capture the six images of section 12 as real screenshots at 3:2 (for example 1500 by 1000) on the clean site on the production app, with the alt text of the table; Lite has five (no damage banner). No mock-ups. Check each for tokens, emails and dev-site URLs before saving.
6. [ ] (Rk) Paste everything into the Devpost form as a **draft**, save, and reopen it to confirm nothing was cut; list the repository and the install link; leave the video link empty until `T-F04` finishes.

**Done when.** The Devpost draft is complete: every bracket is replaced, the six (or five) images and alt texts are uploaded, the pools are ticked by the rules, and only the video link is missing.

### T-F04 · Video (record Thu 17 Dec, public by Fri 18 Dec) · **(Rk)** · 7 h

*Source: `roadmap.md`, task T-F04. Roadmap proof: `submission.md`, section 11. Roadmap done-when: Public by Fri 18 Dec, under 5:00, plays logged out*

Rules: `submission.md` section 11 (script and timings, constraints, recording notes, checks before and after upload) and section 5 (claims). The video shows the production install on a clean site; the script was drafted during phase 8 and the screen recordings start after `T-F06`.

**Steps.**

1. [ ] Read the narration (about 520 words, aim for 4:30, never above 4:50) once through, replace the bracketed numbers with the values from the `docs/CHANGES.md` table, and cut the `[if ...]` lines whose condition failed (W1 not reproduced, W2 failed, Lite without a safety net).
2. [ ] Record on a clean second site with a clean browser profile: 1080p, 30 fps, browser zoom 125 %, notifications off. Record the screen and the voice separately. Scenes: title and one-sentence claim (0:00 to 0:45); sample proposal, diff, merge, success banner and Jira's own history with the user's name (0:45 to 1:50); both simulated edits, the out-of-date banner, the conflict and **Merge the 2 changes that still apply** (1:50 to 2:35); **Undo this merge** (2:35 to 2:55); Rovo chat and the proposal in the panel, plus the MCP terminal only if W2 passed (2:55 to 3:35); History tab, **Protect this issue**, delete the table in Jira's editor, **Check now**, the damage banner, restore (3:35 to 4:05; Full only); benchmark table, test counts, limits text and the end card with the install link (4:05 to 4:30).
3. [ ] Edit to the timings, add captions (edit the automatic ones), no third-party trademarks other than Atlassian's, no copyrighted music (re-read the rules' video clause once; the wording in `submission.md` is marked [I]). Title: 'Redline: pull requests for Jira work items (Codegeist 2026)'. The description holds the install link, the repository link and chapter timestamps.
4. [ ] Upload to YouTube as Public (not unlisted). Checks before and after upload (`submission.md` section 11): duration under 5:00; visibility Public; plays in a private window while logged out and on a phone; pause at every site switch and inspect frames for an API token, a personal email or a dev-site URL; the demo is the production install, not the dev environment. If a check fails, fix and re-upload on Fri 18 Dec before 18:00 IST so there is a night of buffer.
5. [ ] Lite: the 3:35 to 4:05 safety-net scene is removed, the narration shortens to about 450 words, and the title card still shows the same one-sentence claim.
6. [ ] Paste the public link into the README (the one remaining placeholder), the Devpost draft and `docs/CHANGES.md`.

**Done when.** The video is public, under 5:00, plays logged out and on a phone, shows the production app, and its link is in the README and the Devpost draft.

### T-F01 · Rehearsal R4 with someone who has only the README and the Devpost text (Fri 18 Dec) · **(Rk)** · 2 h

*Source: `roadmap.md`, task T-F01. Roadmap proof: `deployment.md`, section 8. Roadmap done-when: Each run is timed; the median of three to the first redline is 3 minutes or less; R4 passes with someone who has only the README and the Devpost text*

Rules: `deployment.md` section 8 (R4), `submission.md` section 15 (Fri 18 Dec). The tester follows the README and the Devpost text with no help from Rk. Rk watches, times and writes down, and does not speak except to say a step was reached.

**Steps.**

1. [ ] Give the tester the public README and the Devpost draft text only (no spoken instructions, no screen share of the app before they start). They install from the production link on a site they own, or on a clean site Rk created for them.
2. [ ] Time from the install link to the first redline on screen; target 3 minutes or less. Then they follow Test 1 and Test 2 of the instructions (the main path and a colleague edit while reviewing) and, if they have Rovo, Test 3. Note every hesitation, every wrong click and every sentence they did not understand.
3. [ ] Every point of friction becomes an edit to the README or Devpost text (not to the product: the freeze holds). A product bug at steps 2 to 7 is a stop: fix as a bug, redeploy, repeat steps 2 to 7 (`deployment.md` section 7), and rerun R4 on Sat 19 Dec morning.
4. [ ] Record in `spikes/results.md`: date, who, minutes to first redline, friction, edits. R4 must pass for submission; two runs in a row at steps 2 to 7 (R3 and R4 count).

**Rehearsal checks these edge cases cover** (proof is the rehearsal, not a unit test; write the observed result next to each in `spikes/results.md`).

| Test title | Required behaviour (from `edge-cases.md`) | Proof | Pri |
|---|---|---|---|
| `E-J01 The installer is not a site admin` | Forge refuses. The instructions say "site admin" | rehearsal | P0 |
| `E-J06 The first use of asUser shows a permission prompt` | The flow continues after **Accept**. If the person declines, the panel shows a short message and a retry | rehearsal | P0 |
| `E-J07 Rovo is not on the site` | Redline Assistant is missing. Everything else works. The test instructions say to skip Test 3 | rehearsal | P0 |
| `E-J09 A second user who is a normal member` | The panel is visible and merge works. A user with view-only access sees no panel [S] | rehearsal | P0 |

**Done when.** R4 passes: a person who had only the README and the Devpost text reached the first redline in 3 minutes or less (or the real number is stated) and completed Tests 1 and 2; every friction point is fixed in the text.

### T-F07 · Submit (Sat 19 Dec) · **(Rk)** · 1 h

*Source: `roadmap.md`, task T-F07. Roadmap proof: `submission.md`, section 15. Roadmap done-when: Devpost shows **Submitted**; every link clicked logged out*

Rules: `submission.md` section 15 (the dates, the pre-submit checklist and the submission runbook). The judges' first pass is pass or fail on Stage One viability, so the checklist is run line by line.

**Steps.**

1. [ ] Run the pre-submit checklist of `submission.md` section 15, ticking each box with the evidence: the install link works from a fresh browser profile and a different account on a clean site; the judge path (Tests 1 and 2) works with no help in 3 minutes or less; the video is public, under 5:00, plays logged out and matches production; the testing and setup instructions are pasted and every button name matches the app; the tech-requirement text lists real modules from the deployed manifest; the repository is public with the README and an MIT `LICENSE` and no secrets (`security-privacy.md` section 7); every number appears in the report or a test log; section 6 is word for word the same in the README and the in-app link; bonus pools are ticked only where the condition holds; production is unchanged.
2. [ ] Click **Submit** on the Devpost project. Confirm the page shows **Submitted** (not draft). Save a screenshot of the confirmation and the submission URL in `docs/CHANGES.md`.
3. [ ] Open the submission page in a private window while logged out and click every link: video, install link, repository, README, images. Open the install link once more as a different account. Any failure is fixed in the text or on the repository the same day; the form can be edited until the hard stop.
4. [ ] Tag the commit that is deployed: `git tag submitted` and push. Do not change production after submitting; after any change repeat rehearsal steps 2 to 7.
5. [ ] Fallback: if Sat 19 Dec fails for any reason, Sun 20 Dec is the latest day to submit and Mon 21 Dec is the buffer (fixes only, for a blocking bug, then steps 2 to 7). The hard stop is Wed 23 Dec 01:30 IST (Tue 22 Dec 12:00 pm PT); never plan to use it.

**Done when.** Devpost shows **Submitted**; every link was clicked logged out; the tag `submitted` exists.

---

## 2. Real-world engineering concerns

| Concern | Mechanism | Proof |
|---|---|---|
| Deadline discipline | Public video Fri 18 Dec, submit Sat 19 Dec, latest Sun 20 Dec, buffer Mon 21 Dec; hard stop Wed 23 Dec 01:30 IST | the dated checklist in `submission.md` section 15; the `submitted` tag and the Submitted page |
| Honesty of claims | Only numbers a command produced; the limits text word for word; the never-say list; pools only where evidence exists | `grep -in` over the Devpost text and the README; the claim table in `docs/CHANGES.md` |
| Privacy in media | No token, personal email or dev-site URL in the video, screenshots or README; the video shows a clean site | frame-by-frame check at every site switch; screenshot review |
| Judge path under first use | Admin toggle, consent prompt, first-use empty states, member rights | R4 with a stranger plus the logged-out link check |
| Production stability | No deploy after the release unless a blocking bug; each change repeats steps 2 to 7 | `git describe --tags` matches the deployed version; `docs/CHANGES.md` lists every post-release change |
| Accessibility of the video | Captions edited, chapter timestamps, plain narration | the YouTube captions panel; the description check |
| Platform and rules drift | The Devpost form fields may differ from the draft; the rules' video clause is marked [I] | the first step of `T-F05` and the recheck on Sat 19 Dec |

---

## 3. Definition of done

- [ ] The YouTube video is Public, shorter than 5:00, plays in a private window while logged out and on a phone, and shows the production app (`submission.md` section 11 checks 1 to 5 all ticked).
- [ ] `grep -c "FILL" README.md docs/submission.md` prints 0 for both; the README contains the public video link.
- [ ] The Devpost project has every field filled, the six images (Lite five) with alt text, the pool choices recorded in `docs/CHANGES.md`, the setup and test instructions pasted, and the tech-requirement text with real modules.
- [ ] R4 is logged in `spikes/results.md`: the tester had only the README and the Devpost text; the first redline took 3 minutes or less (or the README states the real number); Tests 1 and 2 were completed.
- [ ] The 10-line pre-submit checklist of `submission.md` section 15 is ticked with evidence in `docs/CHANGES.md`.
- [ ] Devpost shows **Submitted** on Sat 19 Dec (or Sun 20 Dec with the reason recorded); the screenshot and URL are in `docs/CHANGES.md`.
- [ ] Logged out, every link on the submission page works: video, install link, repository, README, images.
- [ ] `git tag --list submitted` prints the tag; `git describe --tags` of the deployed commit shows `v1.0.0` (or a later fix tag recorded in `docs/CHANGES.md`).

---

## 4. Risks and blockers

| Risk | Likelihood and sign | Mitigation | Fallback |
|---|---|---|---|
| The video runs over 5:00 or cannot be made public in time | Moderate; sign: first cut over 4:50 on Thu 17 Dec | Cut the benchmark scene to ten seconds and the Rovo scene to 30; aim for 4:30 | Publish a shorter video with the safety-net scene removed (as in Lite); never above 5:00 |
| R4 finds a product bug at steps 2 to 7 | Moderate | Fix as a bug, redeploy, repeat steps 2 to 7, rerun R4 on Sat morning | Submit Sun 20 Dec (latest) after two passes in a row; use Mon 21 Dec as buffer |
| The Devpost form differs from `submission.md` section 1 | Moderate; sign: an unexpected required field | Open the real form first (first step of `T-F05`) | Answer the new field honestly and short; update `submission.md` section 1 |
| YouTube processing, a copyright claim or an upload limit delays publication | Low to moderate | Upload by 18:00 IST Fri 18 Dec; use no music | Re-upload a muted version; keep the link text identical |
| A bonus pool is ticked without evidence | Low | Only the rows of `submission.md` section 3 whose condition holds | Untick and note it in `docs/CHANGES.md` |
| A stranger is not available for R4 | Moderate | Book the tester on Mon 14 Dec | Use a person who has not seen the product, even a non-engineer; or run steps as a person with a new account who reads only the README |
| The phase runs over 1.5 times its 13 hours (limit 19.5) | Watch on Fri 18 Dec at noon | Cut the sixth image, the chapter timestamps beyond the five scenes and the captions polish; keep the video, R4 and the submit | Submit on Sun 20 Dec with the video public; do not record a second take |

---

## 5. Time budget

- **Hours:** 13 Full / 12 Lite (`T-F05` 3, `T-F04` 7 / 6, `T-F01` R4 2, `T-F07` 1). **Days:** Thu 17 – Sat 19 Dec. **Share of the time box:** 14 % of task hours.
- **If it runs long (1.5 rule, `roadmap.md` section 2; limit 19.5 hours Full, 18 Lite):** cut first the sixth gallery image, then caption polish and chapter timestamps, then the Rovo scene length (keep one proposal appearing). Cut order of features is closed: nothing in the product changes.
- **Never cut:** the public video, R4, the Devpost instructions, the honest-limits text, the logged-out link check, the **Submit** click.

---

## 6. Handoff

**The next phase can assume:**

- There is no next phase. The submission is `Submitted`; the production deployment stays up and unchanged until results are announced.
- Sun 20 Dec is the latest submit day and Mon 21 Dec the buffer; use them only if Sat 19 Dec failed, and make fixes only for blocking bugs followed by rehearsal steps 2 to 7.
- After submission, write the lessons that would help the next build in `docs/CHANGES.md` (hours used against the plan per phase, which spikes mattered).

**Commit message pattern:** `type(scope): T-xxx short text` (for example `docs(submit): T-F07 final README link and submission notes`).

**Tag this phase when the definition of done is true:**

```bash
git tag submitted
git push origin main --tags
```

**`docs/CHANGES.md` line to write:** `Sat 19 Dec: submitted. Video <url>. R4 <min>. Pools: <list>. Hours used per phase: <list>.`

---

## 7. Assumptions logged

1. The roadmap schedules `T-F04` (7 hours) in Thu 17 – Fri 18 Dec, while `submission.md` section 15 starts recording on Mon 14 Dec. Script drafting and a rough cut may start earlier, but the screen recordings are made after `T-F06` on the final production app, so the 7 hours stay in this phase.
2. R4's tester is an unpaid acquaintance who agrees to follow only the README and the Devpost text; a non-engineer is acceptable and more useful than another developer.
3. The video is uploaded by 18:00 IST on Fri 18 Dec so a night of buffer remains before the Sat 19 Dec submit.
4. The Lite video omits the safety-net scene and the Lite Devpost text omits Test 4; the gallery has five images.
5. The `submitted` tag marks the commit that is deployed, not the commit of the last README edit.

---

## 8. Spec issues found

- `submission.md` section 3 and section 15 both mention 'Mon 14 Dec: open the real Devpost form', while `roadmap.md` budgets the Devpost draft (`T-F05`) in phase 9. Resolved by opening the form on Mon 14 Dec (5 minutes inside `T-F01` R2's day) and doing the filling in `T-F05`.
