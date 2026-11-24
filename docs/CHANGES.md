# Redline · Change and Decision Log

This file records architecture decisions, deviations from specs, cut order choices, and phase transitions.

---

## Phase 1 Transition
- Date: Mon 23 Nov 2026
- Status: Phase 1 Done
- Build Choice: Full
- Estimated capacity: 30 hours/week
- Contract: Version 1.0.0, Schema 1 frozen. 20 error codes, 12 key families, 7 statuses, 11 risk reasons.
- Scopes: 4 frozen scopes (`read:jira-work`, `write:jira-work`, `read:jira-user`, `storage:app`), no external egress.
