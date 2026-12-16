# Support

## Getting Help

- **Bug reports & questions:** Open an issue in the project repository describing your Jira Cloud environment, steps to reproduce, and the Redline version shown in Project Settings -> Diagnostics.
- **Security issues:** Follow [SECURITY.md](SECURITY.md) rather than filing a public issue.
- **Maintainer shared contact (for Atlassian Marketplace readiness):** Configure a dedicated team/shared support inbox or portal URL prior to Marketplace listing submission (avoid personal email addresses per Atlassian's Marketplace checklist).

## Response Targets

- **Blocking bugs / regressions:** Triage and initial response within 2 business days during active Codegeist evaluation and maintenance windows.
- **Usage & setup questions:** Answered via repository issues and documentation ([README.md](README.md), [docs/runbook.md](docs/runbook.md)).

## Known Product Scope & Limits

Redline only reviews edits routed through Redline (the Jira issue panel, Redline Assistant, or Redline's MCP tools). It cannot intercept edits made directly in Jira's built-in editor, Jira Automation, or third-party apps; instead, it supports explicit opt-in protection for issues so unexpected field drops can be flagged and restored. Full operational limits are documented identically in [README.md](README.md#what-redline-cannot-do) and in the in-app **Project Settings -> Honest limits** notice.
