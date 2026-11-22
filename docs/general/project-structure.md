# Redline · Project Structure and Tooling

**File:** `project-structure.md` · **Package:** Redline build spec, contract 1.0.0 · **Prepared:** Sat 21 Nov 2026 · **For:** a coding agent (and Rk)

**Context (identical in every file).** Redline is an Atlassian Forge app for Jira Cloud, built for Codegeist 2026 (category: Apps for Software Teams; hard deadline Wed 23 Dec 01:30 IST = Tue 22 Dec 12:00 pm PT). It is *pull requests for Jira work items*: an agent or a person proposes an edit, Redline shows a redline diff, merges it only if nothing changed underneath, as the reviewing person, and undoes it in one click. A safety net flags damage from edits that bypass Redline and offers a restore. The core has no LLM and no egress. Names of statuses, tools, resolvers, error codes and storage keys are fixed by this package (see `data-model.md`). Never rename them.

**Tags.** **[S]** = confirmed on a documentation page I opened on Sat 21 Nov 2026 (links in `architecture.md`, section 3). **[I]** = my inference. **[C]** = a community, README or vendor claim I could not verify. **⚠ V#** = verify before relying on it; see the V-list in `spikes.md`.

**How to read this file.** Section 1 is the repository tree. Section 2 says what every file is for. Sections 3–6 give the config files verbatim: `package.json` scripts, TypeScript, tests, lint rules, Vite, CI and the full `manifest.yml`. Section 7 is the working agreement for a coding agent. Create files exactly at these paths so the other documents' references hold.

---

## 1. Repository tree

```
redline/                                   git repository root
├─ README.md                               submission-facing README (draft in docs/submission.md)
├─ .github/workflows/ci.yml
├─ docs/                                   this package (16 .md files), committed so the coding agent can read it
└─ app/                                    the Forge app: ONE npm package. Run every command from here
   ├─ manifest.yml
   ├─ package.json · package-lock.json · tsconfig.json · vitest.config.ts · playwright.config.ts
   ├─ .eslintrc.cjs · .prettierrc
   ├─ agent/
   │  ├─ prompts/redline-agent.txt           the Rovo agent prompt (text in agent-surface.md)
   │  └─ icons/redline.svg
   ├─ skills/redline/SKILL.md                for outside agents. NOT a Forge module (text in agent-surface.md)
   ├─ src/
   │  ├─ index.ts                            re-exports exactly the handlers named in manifest.yml
   │  ├─ core/                               PURE: no @forge/*, no fetch, no Date.now(), no Math.random()
   │  │  ├─ types.ts · api.ts · errors.ts · limits.ts · features.ts · version.ts · ports.ts · keys.ts
   │  │  ├─ adf/
   │  │  │  ├─ canonical.ts · known.ts · blocks.ts · plain.ts · readview.ts
   │  │  │  ├─ resolve.ts · apply.ts · markdown.ts
   │  │  │  ├─ diff.ts · preserve.ts · risk.ts · patches.ts
   │  │  ├─ service/
   │  │  │  ├─ propose.ts · plan.ts · view.ts · merge.ts · revert.ts · reject.ts · restore.ts
   │  │  │  ├─ lock.ts · authorize.ts · summary.ts · sample.ts · settings.ts · admin.ts
   │  │  └─ safety/
   │  │     ├─ versions.ts · damage.ts · events.ts · scan.ts
   │  ├─ adapters/
   │  │  ├─ forge-jira.ts · forge-kvs.ts · system-clock.ts · ulid-ids.ts · deps.ts
   │  ├─ resolvers/
   │  │  ├─ index.ts                         the single `resolver` export; registers all 22 resolvers
   │  │  ├─ issue.ts · changesets.ts · safety.ts · admin.ts · home.ts · guard.ts
   │  ├─ rovo/
   │  │  └─ tools.ts                         the five action handlers (also the MCP tools)
   │  └─ triggers/
   │     ├─ on-issue-updated.ts · scheduled-scan.ts
   ├─ static/
   │  ├─ panel/                              Custom UI for the issue panel AND the home page
   │  │  ├─ index.html · vite.config.ts
   │  │  └─ src/ main.tsx · api.ts · strings.ts · a11y.ts · styles.css
   │  │     ├─ routes/ IssuePanel.tsx · Home.tsx
   │  │     ├─ components/ ProposalCard.tsx · DiffView.tsx · PreservePill.tsx · RiskLozenge.tsx
   │  │     │              ConflictList.tsx · RevertDialog.tsx · HistoryTab.tsx · DamageBanner.tsx
   │  │     │              EmptyState.tsx · ErrorBanner.tsx · LimitsLink.tsx · Timeline.tsx
   │  │     └─ mock/ bridge.ts · fixtures.ts           (used when VITE_MOCK=1)
   │  └─ settings/                           Custom UI for the project settings page
   │     ├─ index.html · vite.config.ts
   │     └─ src/ main.tsx · SettingsPage.tsx · Diagnostics.tsx · api.ts · strings.ts
   ├─ test/
   │  ├─ support/ memory-store.ts · fake-jira.ts · fixtures.ts · builders.ts
   │  ├─ fixtures/adf/ F01-*.json … F14-*.json         golden ADF documents
   │  ├─ adf/ · service/ · safety/ · golden/ · property/ · interleaving/ · idempotency/ · ui/
   └─ bench/
      ├─ seed.ts · run-control.ts · run-redline.ts · rest-jira.ts · report.ts
      ├─ corpus/ · results/
```

There are **22 resolvers**, all listed in `data-model.md`. Do not add another without changing `data-model.md` first.

---

## 2. What each file is for

### 2.1 `src/core` (pure; every file has a unit test)

| File | Responsibility | Key exports | Test |
|---|---|---|---|
| `types.ts` | All shared types (engine, persistence) | `Change`, `FieldSet`, `Changeset`, `VersionRecord`, … | type-only |
| `api.ts` | API shapes for panel and tools | `ApiResult`, `ChangesetView`, `ProposeResult`, `ReadIssueOutput` | type-only |
| `errors.ts` | `RedlineError` and per-code metadata (retryable, default hint) | `RedlineError`, `ERROR_META`, `toApiError()` | `test/service/errors.test.ts` |
| `limits.ts` | Every constant in the limits table | `MAX_OPS`, `FIELD_MAX_BYTES`, … | none |
| `features.ts` | Feature flags (Full and Lite) | `FEATURES`, `type Features` | `test/service/features.test.ts` |
| `version.ts` | Versions | `CONTRACT_VERSION = '1.0.0'`, `SCHEMA = 1` | none |
| `ports.ts` | Ports (see `architecture.md`, section 5) | `JiraPort`, `JiraClient`, `Store`, `Clock`, `IdGen`, `Logger`, `Deps` | none |
| `keys.ts` | One builder per KVS key family and a prefix helper | `keys.cs(issueId, id)`, `keys.q(...)`, `keys.lock(issueId)`, … | `test/service/keys.test.ts` |
| `adf/canonical.ts` | `canonicalJson`, `sha256hex`, `normalizeDoc`, `tokenOf(field, value)`, `VOLATILE_ATTRS` | as named | `test/adf/canonical.test.ts` |
| `adf/known.ts` | Known node and mark sets; inline atom token rules | `KNOWN_NODES`, `KNOWN_MARKS`, `atomToken(node)` | `test/adf/known.test.ts` |
| `adf/blocks.ts` | Top-level blocks, fingerprints, `blockRef` | `blocksOf`, `fp8`, `makeBlockRef`, `parseBlockRef` | `test/adf/blocks.test.ts` |
| `adf/plain.ts` | Leaves, runs, plain text, display lines, rich text | `leavesOf`, `runsOf`, `plainOf`, `displayLines`, `richOf` | `test/adf/plain.test.ts` |
| `adf/readview.ts` | The block list returned by `read_issue_for_edit` | `readViewOf(doc, budget)` | `test/adf/readview.test.ts` |
| `adf/resolve.ts` | Anchor resolution for every op | `resolveOp(state, change)` | `test/adf/resolve.test.ts` |
| `adf/apply.ts` | Apply a resolved op; splice runs; normalize text nodes | `applyResolved`, `spliceRuns` | `test/adf/apply.test.ts` |
| `adf/markdown.ts` | Markdown subset to ADF block nodes | `markdownToAdf(md)` | `test/adf/markdown.test.ts` |
| `adf/diff.ts` | Block-level then word-level diff into `FieldDiff[]` | `diffFields(before, after)` | `test/adf/diff.test.ts` |
| `adf/preserve.ts` | Counts and the preserve report | `countNodes`, `preserveReport` | `test/adf/preserve.test.ts` |
| `adf/risk.ts` | Risk tier and reasons | `assessRisk(input)` | `test/adf/risk.test.ts` |
| `adf/patches.ts` | Derive block patches; plan revert; 3-way word merge | `derivePatches`, `planRevert`, `threeWayWords` | `test/adf/patches.test.ts` |
| `service/propose.ts` | `propose()` with idempotency, caps, supersede, auto-merge hook | `propose` | `test/service/propose.test.ts` |
| `service/plan.ts` | `planMerge()`: re-resolve ops on current content, op states, result fields | `planMerge` | `test/service/plan.test.ts` |
| `service/view.ts` | `view()` builds `ChangesetView` live or from patches | `view`, `viewList` | `test/service/view.test.ts` |
| `service/merge.ts` | The write protocol for merge | `merge` | `test/service/merge.test.ts`, `test/interleaving` |
| `service/revert.ts` | Write protocol for revert | `revert` | `test/service/revert.test.ts`, `test/property` |
| `service/reject.ts` | `reject`, `withdraw`, `supersede` | as named | `test/service/reject.test.ts` |
| `service/restore.ts` | Write protocol for restore | `restore` | `test/safety/restore.test.ts` |
| `service/lock.ts` | `acquireLock`, `releaseLock`, `writeIntent`, `reconcile` | as named | `test/service/lock.test.ts` |
| `service/authorize.ts` | `needView`, `needEdit`, `needProjectAdmin` | as named | `test/service/authorize.test.ts` |
| `service/summary.ts` | `summarize(cs)` and `summaryLine(ops)` | as named | `test/service/summary.test.ts` |
| `service/sample.ts` | Sample issue content and the three scenarios | `createSample` | `test/service/sample.test.ts` |
| `service/settings.ts` | Defaults, `getSettings`, `saveSettings` | as named | `test/service/settings.test.ts` |
| `service/admin.ts` | `exportHistory`, `purgeData`, `getDiagnostics` | as named | `test/service/admin.test.ts` |
| `safety/versions.ts` | `recordVersion`, `ensureBaseline`, snapshots | as named | `test/safety/versions.test.ts` |
| `safety/damage.ts` | Damage rules between two descriptions | `detectDamage` | `test/safety/damage.test.ts` |
| `safety/events.ts` | `handleIssueUpdated(event)` | as named | `test/safety/events.test.ts` |
| `safety/scan.ts` | `scanIssue`, `scanProjects`, `backfillPage`, `purgeExpired` | as named | `test/safety/scan.test.ts` |

### 2.2 Adapters, entry points, UI

| File | Responsibility |
|---|---|
| `adapters/forge-jira.ts` | `ForgeJira implements JiraPort`. Uses `api.asUser()` / `api.asApp()` with `requestJira(route\`...\`)`. Maps HTTP statuses to `RedlineError` (`404`/`403` on an issue read to `ISSUE_NOT_FOUND`, `429` to `RATE_LIMITED`, write failures to `JIRA_WRITE_FAILED`). GETs are retried twice with backoff; **a PUT is never retried automatically** |
| `adapters/forge-kvs.ts` | `ForgeKvsStore implements Store` on `@forge/kvs` (`set`, `get`, `delete`, `query().where('key', WhereConditions.beginsWith(p))`, `transact()`). `putIfAbsent` uses `keyPolicy: 'FAIL_IF_EXISTS'`. Lists use `KVS_PAGE` = 20 |
| `adapters/system-clock.ts`, `ulid-ids.ts` | `Clock` and `IdGen` |
| `adapters/deps.ts` | `makeDeps()` builds `Deps` for a request (logger tagged with the operation name) |
| `resolvers/index.ts` | `export const resolver = new Resolver()… .getDefinitions()` registering the 22 names in the resolver table. Each definition is `guard(name, schema, handler)` from `guard.ts` |
| `resolvers/guard.ts` | zod-validates the payload, builds `Deps`, resolves the actor from `context.accountId`, runs the handler, converts thrown `RedlineError` into `ApiResult`, logs one line |
| `rovo/tools.ts` | `readIssueForEdit`, `proposeChanges`, `getChangesetTool`, `listChangesetsTool`, `withdrawChangesetTool`: parse `(payload, context)`, apply the issue-key rule, call the core, return a plain JSON object |
| `triggers/*.ts` | `onIssueUpdated(event)` and `scheduledScan(request, context)` (returns `{ statusCode: 204 }`) |
| `static/panel` | Custom UI; entry `src/main.tsx` calls `view.theme.enable()` first, then `view.getContext()`, then renders `IssuePanel` or `Home` by `moduleKey`. No Jira logic in the browser |
| `static/settings` | Custom UI for the project settings page |
| `bench/` | Node scripts run on your machine with an API token (not inside Forge). `rest-jira.ts` is a third `JiraPort` for the benchmark |

---

## 3. `package.json`

Install packages with `npm install <name>` so the lockfile pins what works today. Do not hand-write versions. Commit `package-lock.json`.

**Runtime dependencies:** `@forge/api`, `@forge/kvs`, `@forge/resolver`, `diff`, `node-diff3`, `markdown-it`, `zod`, `ulid`.

**Dev dependencies:** `@forge/bridge`, `@forge/cli`, `typescript`, `vitest`, `@vitest/coverage-v8`, `fast-check`, `tsx`, `vite`, `@vitejs/plugin-react`, `react`, `react-dom`, `@types/react`, `@types/react-dom`, `@types/node`, `@types/markdown-it`, `@types/diff`, `@atlaskit/button`, `@atlaskit/lozenge`, `@atlaskit/tabs`, `@atlaskit/section-message`, `@atlaskit/spinner`, `@atlaskit/textarea`, `@atlaskit/toggle`, `@playwright/test`, `@axe-core/playwright`, `eslint`, `@typescript-eslint/parser`, `@typescript-eslint/eslint-plugin`, `prettier`.

```json
{
  "name": "redline",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "typecheck": "tsc --noEmit -p tsconfig.json",
    "lint": "eslint . --ext .ts,.tsx",
    "test": "vitest run",
    "test:watch": "vitest",
    "test:ui": "playwright test",
    "build:panel": "vite build --config static/panel/vite.config.ts",
    "build:settings": "vite build --config static/settings/vite.config.ts",
    "build": "npm run build:panel && npm run build:settings",
    "dev:panel": "VITE_MOCK=1 vite --config static/panel/vite.config.ts",
    "forge:lint": "forge lint",
    "forge:deploy": "npm run build && forge deploy",
    "bench:seed": "tsx bench/seed.ts",
    "bench:control": "tsx bench/run-control.ts",
    "bench:redline": "tsx bench/run-redline.ts",
    "bench:report": "tsx bench/report.ts"
  }
}
```

`forge` commands (`forge login`, `forge create`, `forge deploy`, `forge install`, `forge tunnel`, `forge logs`) are covered in `deployment.md`.

**Environment variables** (never committed; `.env` is git-ignored):

| Name | Used by | Meaning |
|---|---|---|
| `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN` | `bench/*`, spike scripts | Your dev site and an API token |
| `BENCH_PROJECT_KEY` | `bench/*` | The project to seed |
| `FORGE_EMAIL`, `FORGE_API_TOKEN` | CI deploy job only | Forge CLI credentials ⚠ V8 |
| `VITE_MOCK` | `static/panel` | `1` replaces `@forge/bridge` with `mock/bridge.ts` for local UI work and UI tests |

---

## 4. TypeScript, tests and lint

`tsconfig.json` (no path aliases: the Forge bundler may not resolve them, so use relative imports):

```json
{
  "compilerOptions": {
    "target": "ES2022", "module": "ESNext", "moduleResolution": "Bundler",
    "strict": true, "noUncheckedIndexedAccess": true,
    "esModuleInterop": true, "skipLibCheck": true, "resolveJsonModule": true,
    "jsx": "react-jsx", "lib": ["ES2022", "DOM"], "types": ["node"], "noEmit": true
  },
  "include": ["src", "static", "test", "bench"]
}
```

`vitest.config.ts`:

```ts
import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    coverage: { provider: 'v8', include: ['src/core/**'],
                thresholds: { lines: 85, functions: 85, branches: 75 } },
  },
});
```

`.eslintrc.cjs` (the rules that matter; add your style preferences freely):

```js
module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  plugins: ['@typescript-eslint'],
  extends: ['eslint:recommended', 'plugin:@typescript-eslint/recommended'],
  rules: { '@typescript-eslint/no-explicit-any': 'error' },
  overrides: [
    {
      files: ['src/core/**/*.ts'],
      rules: {
        'no-restricted-imports': ['error', { patterns: [
          '@forge/*', '**/adapters/*', '**/resolvers/*', '**/rovo/*', '**/triggers/*', '**/static/*', '**/test/*'] }],
        'no-restricted-properties': ['error',
          { object: 'Date', property: 'now', message: 'Use Clock' },
          { object: 'Math', property: 'random', message: 'Use IdGen' },
          { object: 'crypto', property: 'randomUUID', message: 'Use IdGen' }],
        'no-restricted-syntax': ['error',
          { selector: "NewExpression[callee.name='Date'][arguments.length=0]", message: 'Use Clock' }],
      },
    },
    {
      files: ['static/**/*.{ts,tsx}'],
      rules: {
        'no-restricted-imports': 'off',
        '@typescript-eslint/no-restricted-imports': ['error', { patterns: [
          { group: ['**/src/core/*'], allowTypeImports: true, message: 'Type-only imports from core' }] }],
      },
    },
  ],
};
```

---

## 5. Vite (panel and settings)

`static/panel/vite.config.ts` (the settings config is identical with its own folder):

```ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const mock = process.env.VITE_MOCK === '1';
export default defineConfig({
  root: 'static/panel',
  base: './',                                  // Custom UI needs relative asset paths ⚠ V7
  plugins: [react()],
  build: { outDir: 'build', emptyOutDir: true, sourcemap: false, target: 'es2020' },
  resolve: { alias: mock ? { '@forge/bridge': fileURLToPath(new URL('./src/mock/bridge.ts', import.meta.url)) } : {} },
});
```

The manifest resource path is `static/panel/build` (Vite's `outDir` is relative to `root`). Always run `npm run build` before `forge deploy`.

---

## 6. CI and the manifest

`.github/workflows/ci.yml` (tests only; deploys stay manual):

```yaml
name: ci
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    defaults: { run: { working-directory: app } }
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 24, cache: npm, cache-dependency-path: app/package-lock.json }
      - run: npm ci
      - run: npm run typecheck
      - run: npm run lint
      - run: npm test -- --coverage
      - run: npm run build
      - run: npx playwright install --with-deps chromium
      - run: npm run test:ui
```

If Node 24 is not available on the runner image, use 22. The tests do not depend on the Forge runtime version. `forge lint` needs a login, so it is run locally and listed in the release checklist.

`app/manifest.yml` (target shape; lines marked ⚠ are verified by `forge lint` on day 1: V1, V2):

```yaml
modules:
  jira:issuePanel:
    - key: redline-issue-panel
      title: Redline
      resource: panel
      resolver:
        function: resolver
      icon: resource:panel;icon.svg            # ⚠ V1: or an absolute https URL
  jira:globalPage:
    - key: redline-home
      title: Redline
      resource: panel
      resolver:
        function: resolver
      route: redline                           # ⚠ V1
  jira:projectSettingsPage:
    - key: redline-project-settings            # ⚠ V1
      title: Redline
      resource: settings
      resolver:
        function: resolver
  trigger:
    - key: redline-issue-updated
      function: on-issue-updated
      events:
        - avi:jira:updated:issue
  scheduledTrigger:
    - key: redline-hourly-scan
      function: scheduled-scan
      interval: hour
  rovo:agent:
    - key: redline-assistant
      name: Redline Assistant
      description: Proposes edits to Jira work items for a person to review. It never changes an issue directly.
      icon: resource:agent-files;icons/redline.svg
      prompt: resource:agent-files;prompts/redline-agent.txt
      conversationStarters:
        - Tighten the repro steps on this issue and add acceptance criteria
        - Show the Redline proposals waiting on this issue
        - What happened to my last proposal?
      actions:
        - read_issue_for_edit
        - propose_changes
        - get_changeset
        - list_changesets
        - withdraw_changeset
  rovo:mcp:
    - key: redline-mcp
      name: Redline
      tools:
        - read_issue_for_edit
        - propose_changes
        - get_changeset
        - list_changesets
        - withdraw_changeset
  action:
    - key: read_issue_for_edit
      name: read_issue_for_edit
      function: tool-read-issue-for-edit
      actionVerb: GET
      description: >-
        Read a Jira work item in the form needed to edit it safely. Call this before
        propose_changes. Returns summary, labels, priority and the description as numbered blocks.
        Each block has a ref (for example b3-1a2b3c4d), its type and its text lines. Copy text
        exactly from these lines when you write find, afterText or blockText. Also lists open
        Redline proposals on the issue. It changes nothing.
      inputs:
        issueKey:
          title: Issue key
          type: string
          required: true
          description: The Jira issue key, for example SW-12
    - key: propose_changes
      name: propose_changes
      function: tool-propose-changes
      actionVerb: CREATE
      description: >-
        Propose edits to a Jira work item for a person to review. This never changes the work item:
        Redline saves the proposal, shows a redline diff, and a person merges it in the Redline
        panel. Use this instead of editing the issue directly. changesJson is a JSON array of
        changes. Allowed changes: {field:description, op:replace_text, find, replace};
        {field:description, op:insert_block_after, markdown, and one of afterText, afterBlockRef,
        position:start|end}; {field:description, op:delete_block, blockText or blockRef};
        {field:summary, op:set, value}; {field:priority, op:set, value}; {field:labels,
        op:add|remove, value}. Each find, afterText and blockText must match exactly one place in
        the current text. Returns the changeset id, risk tier and next step, or an error with a
        hint.
      inputs:
        issueKey:
          title: Issue key
          type: string
          required: true
          description: The Jira issue key, for example SW-12
        rationale:
          title: Rationale
          type: string
          required: true
          description: One or two sentences saying why. Shown to the reviewer
        changesJson:
          title: Changes (JSON)
          type: string
          required: true
          description: JSON array of changes. See the action description for the allowed shapes
        agent:
          title: Agent label
          type: string
          required: false
          description: A short label for the calling agent, for example planner
        requestId:
          title: Request id
          type: string
          required: false
          description: A unique id for this request. Resending the same id and payload returns the same proposal instead of creating a second one
        baseTokensJson:
          title: Base tokens (JSON)
          type: string
          required: false
          description: JSON object of field tokens returned by read_issue_for_edit. Lets Redline report that the issue changed since you read it
    - key: get_changeset
      name: get_changeset
      function: tool-get-changeset
      actionVerb: GET
      description: >-
        Get the status of a Redline proposal by its id: proposed, merged, rejected, withdrawn,
        superseded, reverted or failed. If it was rejected, returns the reviewer's comment so you
        can revise. Also says whether the proposal is stale or conflicts with newer edits. Use after
        propose_changes and before proposing again.
      inputs:
        changesetId:
          title: Changeset id
          type: string
          required: true
          description: The id returned by propose_changes, starting with cs_
    - key: list_changesets
      name: list_changesets
      function: tool-list-changesets
      actionVerb: GET
      description: >-
        List Redline proposals for a Jira work item, newest first, optionally filtered by status.
        Use it to see what is waiting for review or what happened to earlier proposals on this
        issue.
      inputs:
        issueKey:
          title: Issue key
          type: string
          required: true
          description: The Jira issue key, for example SW-12
        status:
          title: Status
          type: string
          required: false
          description: "Optional filter: proposed, merged, rejected, withdrawn, superseded, reverted or failed"
        limit:
          title: Limit
          type: integer
          required: false
          description: How many to return, 1 to 20. Default 10
    - key: withdraw_changeset
      name: withdraw_changeset
      function: tool-withdraw-changeset
      actionVerb: UPDATE
      description: >-
        Cancel a proposal that you or the current user made, while it is still waiting for review.
        It does not undo anything in Jira, because proposals never change Jira.
      inputs:
        changesetId:
          title: Changeset id
          type: string
          required: true
          description: The id returned by propose_changes
  function:
    - key: resolver
      handler: index.resolver
    - key: on-issue-updated
      handler: index.onIssueUpdated
    - key: scheduled-scan
      handler: index.scheduledScan
    - key: tool-read-issue-for-edit
      handler: index.readIssueForEdit
    - key: tool-propose-changes
      handler: index.proposeChanges
    - key: tool-get-changeset
      handler: index.getChangesetTool
    - key: tool-list-changesets
      handler: index.listChangesetsTool
    - key: tool-withdraw-changeset
      handler: index.withdrawChangesetTool
resources:
  - key: panel
    path: static/panel/build
  - key: settings
    path: static/settings/build
  - key: agent-files
    path: agent
permissions:
  scopes:
    - read:jira-work
    - write:jira-work
    - read:jira-user
    - storage:app
app:
  runtime:
    name: nodejs24.x                           # ⚠ V2
    memoryMB: 512
    architecture: arm64
  id: ari:cloud:ecosystem::app/REPLACE-WITH-THE-ID-forge-create-WRITES
```

Notes:
- **No `permissions.external`** (no egress) and no other scopes. Freeze this block at G1 (Sun 22 Nov): a scope or egress change after release forces a major version and admin re-consent [S].
- `src/index.ts` must export `resolver`, `onIssueUpdated`, `scheduledScan`, `readIssueForEdit`, `proposeChanges`, `getChangesetTool`, `listChangesetsTool`, `withdrawChangesetTool` and nothing else.
- Everything the agent sees (descriptions, input titles) is generated from the same text as `agent-surface.md`; do not edit one without the other.
- The `read:jira-user` scope is the one addition to the three earlier mentioned. It is used for display names and account type only. If W5 shows it hurts the consent flow, drop it and show "a colleague".

---

## 7. Working agreement for a coding agent

1. **Read first.** `readme.md` (this package), then the file for the task. The names in `data-model.md` are frozen: statuses, error codes, resolver names, tool names, storage keys, op names. Never rename; never add one without changing `data-model.md` and every file that lists it.
2. **One task at a time.** Work from `roadmap.md` (tasks `T-A01` onwards). Each task lists files, the tests that prove it and the definition of done.
3. **Tests first** for `src/core`. A task is done when `npm run typecheck`, `npm run lint` and `npm test` pass.
4. **Core stays pure.** No Forge imports, no clock, no randomness in `src/core`. Use the ports.
5. **No new scopes, no egress, no new dependencies** without writing it in the pull request and updating this file.
6. **Never log content.** No issue text, names or rationale in logs. One structured line per request.
7. **Never write a whole description.** Only ops. Never write with `asApp`.
8. **If a document is wrong or silent,** write the question in `docs/CHANGES.md` (date, file, question, what you assumed) and continue with the most conservative reading. Do not edit the contract silently.
9. **Conventions.** Files `kebab-case.ts`; types `PascalCase`; functions `camelCase`; constants and error codes `SCREAMING_SNAKE`. Commit subjects `type(scope): T-A04 short text` (for example `feat(core): T-A04 anchor resolution`). Keep pull requests to one task.
10. **No TODO without a task id.** Cut features are removed behind flags in `core/features.ts`, not deleted.
