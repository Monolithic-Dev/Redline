# Redline · Security and Privacy

**File:** `security-privacy.md` · **Package:** Redline build spec, contract 1.0.0 · **Prepared:** Sat 21 Nov 2026 · **For:** a coding agent (and Rk)

**Context (identical in every file).** Redline is an Atlassian Forge app for Jira Cloud, built for Codegeist 2026 (category: Apps for Software Teams; hard deadline Wed 23 Dec 01:30 IST = Tue 22 Dec 12:00 pm PT). It is *pull requests for Jira work items*: an agent or a person proposes an edit, Redline shows a redline diff, merges it only if nothing changed underneath, as the reviewing person, and undoes it in one click. A safety net flags damage from edits that bypass Redline and offers a restore. The core has no LLM and no egress. Names of statuses, tools, resolvers, error codes and storage keys are fixed by this package (see `data-model.md`). Never rename them.

**Tags.** **[S]** = confirmed on a documentation page I opened on Sat 21 Nov 2026 (links in `architecture.md`, section 3). **[I]** = my inference. **[C]** = a community, README or vendor claim I could not verify. **⚠ V#** = verify before relying on it; see the V-list in `spikes.md`.

**How to read this file.** Section 1 is the model in one page. Sections 2 and 3 list who and what is trusted and what Redline stores. Section 4 is the threat table: each threat, the control, and the test that proves it. Sections 5 to 9 cover scopes, data handling, supply chain, what is deliberately not built, and the text to publish. Open items are marked ⚠ and listed at the end.

---

## 1. The model in one page

1. **Agents do not write.** The code paths that change a Jira issue are a merge, revert or restore that a *person* triggers in the Redline panel, and one explicit exception: when a project admin chooses `auto_merge_low`, a Low-risk proposal from a person who could edit the issue themselves is merged as that person and recorded as auto-merged. That policy is off by default, never applies to Medium or High proposals, and can be undone. There is no merge tool for agents, and no trigger writes.
2. **Writes are made as the person.** Redline calls Jira with `asUser` for every write, so Jira checks that person's permission on the write itself, and Jira's history shows them. Redline never writes with `asApp` and holds no credential of its own.
3. **Reads are proved, not assumed.** KVS is shared by the whole installation, so a stored record is returned only after Jira confirms, as the caller, that the caller can see the issue. A hidden issue and a missing one give the same answer.
4. **Nothing leaves Atlassian.** No `permissions.external`, no `fetch`, no third-party service, no LLM in the app. The model that proposes edits lives in Rovo or in the user's own MCP client, outside Redline.
5. **Review is computed, not declared.** Risk tier, the preserve report and the diff come from the real change, so no proposal can describe itself as safe.
6. **Honest limits.** Redline cannot stop other tools from editing an issue. For protected issues it detects that afterwards and offers a restore. It says so wherever it is described.

---

## 2. Actors and trust

| Actor | Trust | Why it matters |
|---|---|---|
| Reviewer (person with Edit) | Trusted to decide | Their identity is `context.accountId` [S]. Jira checks their permission again on the write |
| Proposer (person) | Authenticated, not trusted with content | May only *suggest* (Browse). The suggestion is shown as a diff |
| Agent (Rovo, outside MCP client, any LLM) | **Untrusted** | Its arguments are model output: keys, ids, text and labels can be wrong or hostile |
| Author of issue text | **Untrusted** | Descriptions and titles can contain instructions meant for an agent, or markup meant for a browser |
| Project admin | Trusted for settings | Controls review mode, retention, data export and purge |
| Site admin | Trusted for install and consent | Approves scopes; enables external MCP access [S] |
| Other apps and Jira's own editor | Outside Redline | Can edit issues without passing through Redline |
| Atlassian platform | Trusted | Authentication, permission checks, storage, hosting |

---

## 3. What is stored

All storage is Forge KVS in the installation. Record shapes and keys are in `data-model.md`.

| Record (key family) | Contains | Personal data | Holds issue text | Lifetime | Removed by |
|---|---|---|---|---|---|
| `cs` changesets | ops, rationale, patches (before and after blocks), reviewer comment, event log | account ids, display names | **yes** | `retentionDays` (default `RETENTION_DAYS_DEFAULT`) | hourly purge, `purgeData` |
| `q` queue index | changeset id, issue key, time | no | no | while open | status change, purge |
| `ver` versions | tokens, actor, source, damage numbers | account id | no (tokens only) | `retentionDays`; at most `MAX_VERSIONS_PER_ISSUE` per issue | purge |
| `snap` snapshots | field values, content-addressed | no | **yes** | `retentionDays` since last reference | purge |
| `vlast`, `prot` | latest tokens; protection state and who enabled it | account id (`prot`) | no | until unprotect or purge | unprotect, purge |
| `dmg` | damage counts, actor | account id | no | until replaced or purged | dismiss (marks), purge |
| `cfg` | project settings and scan state | account id of the last editor | no | until purge | `purgeData` `all` |
| `req`, `lastwrite`, `lock` | idempotency claims, write intents, locks | no | no | 24 h, 1 h, 90 s (TTL) | expiry |
| `metrics` | counters | no | no | 35 days (TTL) | expiry |

**Not stored:** attachments, comments, issue links, custom fields, any field other than description, summary, labels and priority; API tokens; passwords; the content of Rovo or MCP conversations.

**Not logged:** issue text, titles, rationale, names. A log line is `{op, issue, cs, code, ms}` (`architecture.md`, section 11).

---

## 4. Threats, controls and proof

| # | Threat | Control | Proved by |
|---|---|---|---|
| T1 | **Prompt injection** in issue text makes an agent propose something harmful | Agents cannot write; a person sees the diff and risk; deletions and lost content raise the tier; guidance text in tool output is constant; rule text in the Rovo prompt and `SKILL.md` | agent check 4 (`agent-surface.md`, section 10); injection corpus in `test/service` |
| T2 | A rationale or agent label contains persuasion or markup aimed at the reviewer | Rendered as plain text with React's escaping; length limits `MAX_RATIONALE_CHARS`, `MAX_AGENT_NAME_CHARS`, `MAX_COMMENT_CHARS`; control characters stripped; risk tier ignores them | XSS corpus in `test/ui` |
| T3 | **Confused deputy**: a call causes a write with someone else's authority | Writes only by `mergeChangeset`, `revertChangeset`, `restoreVersion` and the opt-in `auto_merge_low` path (which calls the same merge service as the proposing person), each `asUser` as `context.accountId`; permission checked first and again by Jira on the write | authorization matrix test (section 4.1) |
| T4 | **Reading what the caller may not see**, because KVS is app-wide | Every resolver and tool calls `getIssue` as the caller first; `404` and `403` both give `ISSUE_NOT_FOUND`; the home page filters keys with one JQL search as the user; no cross-issue search tool exists | matrix test; hidden-issue test |
| T5 | Guessing or enumerating changeset ids | The id embeds the issue id and is only readable after the issue check; ULIDs are not secret, so the check is the control | matrix test |
| T6 | Replays and duplicates (retrying agents, double clicks) | `requestId` claims with `putIfAbsent`; per-issue lock for every status change; merge buttons disable while running | `test/idempotency` |
| T7 | Lost updates and torn writes (edit between review and merge, crash mid-merge) | Per-field tokens, rebase and partial merge, `STALE_VIEW`, read-back verification, interleaving flag, `reconcile` of a pending write | `test/interleaving` |
| T8 | XSS: issue content or rendered diff executes script | The panel never uses `dangerouslySetInnerHTML`; the diff is built from plain strings; no Markdown or HTML rendering of any stored text; links in text are not rendered as links; Forge's iframe sandbox and default CSP (⚠ V7) | XSS corpus (`<img src=x onerror=…>`, `javascript:` links, `</script>`) in `test/ui`; `grep` gate in section 7 |
| T9 | Oversized or hostile input (huge `changesJson`, 10,000 ops, deep Markdown) | Limits `MAX_OPS`, `MAX_FIND_CHARS`, `MAX_REPLACE_CHARS`, `MAX_MARKDOWN_CHARS`, `MAX_CHANGES_JSON_BYTES`, `FIELD_MAX_BYTES`; Markdown capped at 200 blocks and depth 5; `zod` `.strict()` | boundary tests per limit in `test/adf` and `test/service` |
| T10 | Exhausting storage quotas or the hourly scan (4,000 operations a minute [S]) | Caps `MAX_OPEN_PER_ISSUE`, `MAX_CHANGESETS_PER_ISSUE`, `MAX_VERSIONS_PER_ISSUE`; bounded scan `SCAN_BATCH`; the safety net is opt-in per project | budget assertions in `test/safety` |
| T11 | Forged attribution: an agent claims to be someone or something else | `proposedBy` comes from `context.accountId`; `via` from the adapter; `agentName` is a displayed label only. Jira shows the reviewer as the editor | resolver tests |
| T12 | Over-broad permissions | Exactly four scopes (section 5), no `external`, no `asApp` writes | `forge lint`; manifest review at G3 |
| T13 | False confidence from the safety net | It says "detects after the fact" everywhere; limits text in the UI and the submission; never "prevents" | wording check in section 9 |
| T14 | Stale data after retention or purge | Purge removes records and releases snapshots; a version whose snapshot is gone is not restorable and says so | `test/safety` |
| T15 | Supply-chain compromise (a malicious dependency) | Small dependency list, lockfile, `npm ci`, install scripts off, audit before release (section 7) | release checklist |
| T16 | Secrets leaking to the repository | No secret is needed at runtime; CI and local scripts read tokens from the environment only; pre-publish scan (section 7) | release checklist |
| T17 | Abuse of the sample button (spam issues) | Needs create permission; creates one issue per click; not rate limited ⚠ accepted risk | documented |

### 4.1 Authorization matrix test

A table-driven test (`test/service/authz.test.ts`, run on `FakeJira`) calls **every resolver and every tool** as each of five identities and asserts the result:

| Identity | Expected |
|---|---|
| Anonymous or unknown account | `ISSUE_NOT_FOUND` on every issue-scoped call |
| Browse only | reads and `propose_changes` succeed; merge, reject, revert, restore, protect, unprotect, dismiss and `scanNow` give `PERMISSION_DENIED { needs: 'edit' }`; `withdrawChangeset` works only on their own proposals |
| Edit | everything issue-scoped; settings calls give `PERMISSION_DENIED { needs: 'project-admin' }` |
| Project admin | everything, including settings, export, purge, diagnostics, project scan |
| Browse on another issue | `ISSUE_NOT_FOUND` for this one; no key of this issue appears in the home list |

The test also asserts that no resolver response contains a changeset of an issue the caller cannot see, and that `exportHistory` and `purgeData` touch only the named project.

---

## 5. Permissions and egress

| Scope | Used for | Note |
|---|---|---|
| `read:jira-work` | Read issues, changelog, search, permissions | Required for everything |
| `write:jira-work` | Write fields on merge, revert and restore; create the sample issue | Required |
| `read:jira-user` | Display names and account type for reviewers and actors | Required. If W5 shows it is a consent problem, drop it and render names as "a colleague" (`accountId` only) |
| `storage:app` | Forge key-value storage | Required |

- **`permissions.external`: none.** No `fetch`, no outbound domains, no remote resources in the iframe (fonts and icons are bundled). ⚠ V7: confirm the Custom UI default CSP blocks external calls and that Atlaskit works without any.
- **No `asApp` writes.** The update handler and the hourly scan read with `asApp`, which is the only place the app identity is used.
- **Scope changes** after release force admin re-consent and a major version [S]. Freeze the list at G1 (Sun 22 Nov).
- **"Runs on Atlassian."** With no egress and Forge storage only, Redline may qualify for the program's badge. ⚠ Confirm the criteria before claiming it anywhere.

---

## 6. Privacy

- **What the app sees:** the description, title, labels and priority of issues a user opens in the panel, asks an agent about, or protects; and the account id and display name of the people who propose, review and edit.
- **Where it goes:** only to Jira's own API (to read and, on a person's click, write) and to Forge storage in the installation. There is no analytics, telemetry or third-party processor.
- **Retention:** 90 days by default, 7 to 365 by project setting. Expired data is deleted hourly in bounded batches. A project admin can export a project's history (JSON) and delete it (`purgeData`).
- **Erasure of one person:** not built. Records name people by account id; deleting a project's data removes them. ⚠ If the Marketplace go decision at G2 is yes, Atlassian's personal data reporting requirements must be read and met first.
- **Uninstall:** Forge removes an uninstalled app's storage according to its own policy. ⚠ Verify on the clean site (uninstall, reinstall, look for old proposals) and write the observed answer in the README.
- **Data location and encryption:** Redline adds none of its own; both follow the platform. ⚠ Quote Atlassian's wording only after reading it.
- **Children, health or financial data:** not collected on purpose; the app stores whatever teams write in issues, in their own Jira site.

---

## 7. Supply chain and release hygiene

**Dependencies** are the list in `project-structure.md`, section 3: runtime `@forge/api`, `@forge/kvs`, `@forge/resolver`, `diff`, `node-diff3`, `markdown-it`, `zod`, `ulid`. Rules: exact versions in `package-lock.json`; `npm ci` only; add a package only if the engine or UI cannot do without it.

**Pre-release checklist** (run on Sat 19 Dec before submitting, and again after any dependency change):

```bash
cd app
npm ci --ignore-scripts                              # install without running dependency scripts (if the build then complains about esbuild: npm rebuild esbuild)
npm audit --omit=dev --audit-level=high              # no high or critical findings in what ships
npx license-checker --production --summary           # every license is permissive; read any other (⚠ V11 for the Atlaskit packages)
git grep -nE "dangerouslySetInnerHTML|innerHTML|eval\(|new Function" -- static src && echo "REVIEW THE ABOVE" || echo "none"
git grep -nE "ATATT|ghp_|FORGE_API_TOKEN=|JIRA_API_TOKEN=" -- . ':!docs' && echo "SECRET FOUND" || echo "no secrets"
```

- `.env` is git-ignored; CI uses repository secrets only if a deploy job is added (`deployment.md`).
- The repository carries an MIT `LICENSE`; third-party code keeps its own license.
- Turn on GitHub secret scanning and Dependabot alerts for the repository (a few clicks, free for public repositories).

---

## 8. Deliberately not built

Per-person erasure; a global kill switch (a project admin can switch review mode, turn the safety net off, or uninstall); per-agent allow lists and spend caps; rate limiting of the sample button; audit export to an external system; encryption beyond the platform's; a security review by a third party. Each is a sentence in the README's "what's next", not a hidden gap.

---

## 9. Text to publish

**Security, in four sentences (README and Devpost).** "Agents can only propose; a person merges, and the write is made as that person, so Jira's own permissions apply and Jira's history shows them. Redline makes no outbound calls and has no secrets, and it stores proposals and the versions of protected issues in Atlassian's Forge storage on your site. Every stored record is returned only after Jira confirms the caller can see the issue. Redline cannot stop other tools from editing an issue; for issues you protect it detects losses afterwards and lets you restore."

**Words not to use:** "prevents", "blocks all", "secure by design", "guarantees", "enterprise-grade". Use what was tested.

---

## 10. Open items (⚠)

| Item | Resolved by |
|---|---|
| Custom UI default CSP and iframe sandbox behaviour (V7) | W5 on the clean site; read the console |
| First-use `asUser` consent and the `read:jira-user` scope (V5) | W5 |
| Whether `asApp` can read the test project (V6) | W3 |
| Atlaskit licenses and Vite build (V11) | `license-checker` run, day 1 of slice C |
| Uninstall behaviour of Forge storage | Clean-site rehearsal |
| "Runs on Atlassian" criteria; data location and encryption wording | Read Atlassian's pages before quoting |
| Marketplace personal-data requirements | Only if G2 says go |
