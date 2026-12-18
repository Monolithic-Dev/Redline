# Live release handoff

This checklist covers the remaining live-only work after the repository and CI gates passed. Do not reuse the Jira token from any local `.env` file; revoke it and create a fresh Forge-capable credential first.

## Verified repository state

- Integrated branch: `development`
- Latest integrated commit: `0962c24` (PR #22, enterprise settings experience and panel accessibility hardening)
- Latest GitHub Actions run: `50353736070` — successful on the merged PR head `906dbe8`
- Local/CI gates: install, typecheck, lint, manifest/security checks, unit coverage, build, and all 39 Playwright/axe UI tests
- Current release state: repository and CI gates are green; Forge authentication, live deployment, production install URL, and public demo URL remain unverified
- Forge lint is conditional in CI and runs when `FORGE_API_TOKEN` and `FORGE_EMAIL` repository secrets are configured.

## Authenticate Forge locally

From `app/`, use a newly rotated credential supplied through a secure prompt or environment—not a committed or copied `.env` value:

```powershell
npx forge login --non-interactive --email "<rotated Atlassian email>" --token "<rotated Forge API token>"
npm run forge:lint
```

If CI should run Forge lint, configure `FORGE_EMAIL` and `FORGE_API_TOKEN` as GitHub Actions secrets, then rerun the `ci` workflow.

## Deploy and verify

```powershell
npm run forge:deploy -- -e development
forge install --product jira --environment development
```

Complete the clean-site rehearsal in `README.md` and `docs/submission.md`:

1. Create the sample issue and proposal.
2. Review and merge it; confirm the read-back banner and Jira history.
3. Undo the merge and confirm the original description returns.
4. Exercise non-overlap and overlap colleague edits.
5. Exercise the safety-net protect, damage detection, comparison, and restore path.
6. If enabled on the site, exercise Rovo and external MCP tools.

Record the site, environment, commit SHA, Node version, timestamps, and outcomes. Only then replace `[FILL]` markers in `docs/submission.md`; delete unsupported claims rather than estimating them.

## Production release

After development rehearsal passes:

```powershell
npm run forge:deploy -- -e production
forge install --product jira --environment production
```

Repeat the main-path rehearsal against production, then record the production install URL and public demo URL in the README and submission document. Never put API tokens, cookies, or raw issue snapshots in the repository or evidence artifacts.
