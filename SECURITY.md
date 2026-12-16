# Security Policy

Redline is built as a Forge-hosted Jira Cloud app with a deterministic TypeScript core (`app/src/core/`) and zero external network egress.

## Reporting a Vulnerability

Do **not** open a public GitHub issue for suspected security vulnerabilities.

- Use GitHub **Security Advisories** ("Report a vulnerability") on this repository, or contact the repository maintainers privately before disclosing details.
- Include the affected module or resolver name, reproduction steps, and impact assessment. We acknowledge reports within 2 business days and prioritize fixes ahead of feature work.

## Trust & Authorization Boundaries

- **Minimal Forge scopes (4):** `read:jira-work`, `write:jira-work`, `read:jira-user`, and `storage:app` in [app/manifest.yml](app/manifest.yml).
- **Zero external egress:** `permissions.external` is absent from `app/manifest.yml`. Redline makes no outbound HTTP calls and embeds no third-party LLM inside the app core.
- **User-attributed writes (`asUser`):** Every Jira field mutation (`putFields`, `createIssue` in [app/src/adapters/forge-jira.ts](app/src/adapters/forge-jira.ts)) executes strictly as the reviewing human (`asUser`). Calling mutation methods through the app client throws `SECURITY VIOLATION`.
- **Per-handler authorization:** Every user-facing resolver and agent tool authenticates `context.accountId` from the Forge invocation context (never trusting caller-supplied account fields) and verifies Jira `Browse`, `Edit`, or `Admin` permissions on the target issue/project in the handler/service execution path before returning stored records or mutating Jira fields.
- **Background app-context reads (`asApp`):** App-context reads are restricted to the Jira issue-updated trigger and scheduled safety-net scan (`src/core/safety/events.ts`, `src/core/safety/scan.ts`, and `useAppClient` lock reads in `src/core/service/lock.ts`) for opted-in protected issues only.
- **Agent separation:** There is no autonomous `merge` tool exposed to Rovo or MCP agents. Agents can only read and propose (`read_issue_for_edit`, `propose_changes`, `get_changeset`, `list_changesets`, `withdraw_changeset`). Issue text is treated strictly as untrusted data.

## Data Stored (12 Key Families)

All persistent state resides exclusively in Atlassian Forge Storage (`storage:app`) on the customer's site across the 12 frozen key families defined in [app/src/core/keys.ts](app/src/core/keys.ts) and [docs/data-model.md](docs/data-model.md):

`cs`, `q`, `snap`, `ver`, `vlast`, `prot`, `cfg`, `req`, `metrics`, `lastwrite`, `dmg`, `lock`.

## Supply-Chain & XSS Controls

- **Static UI safety:** CI enforces zero `dangerouslySetInnerHTML`, `.innerHTML`, `eval(...)`, or `new Function(...)` across `app/src` and `app/static`.
- **Hostile-text rendering:** Hostile ADF strings, markdown links (`javascript:`/`data:`), and XSS-bearing agent names are escaped/rendered as text and verified in Vitest and Chromium Playwright suites.
- **Structured logging without issue text:** Production logs emit only structured request metadata (handler, durations, IDs, counts) — never Jira issue descriptions or snapshot bodies.
- **Dependency hygiene:** Production dependencies are checked in CI with `npm audit --omit=dev --audit-level=high`.
