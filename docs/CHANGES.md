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

---

## Phase 2 Transition
- Date: Wed 25 Nov 2026
- Status: Phase 2 Done (Slice A: Document Engine)
- Fixtures passing: 14 of 14 golden fixtures
- Document Engine: Pure ADF core implemented in `app/src/core/adf/` (canonical, known, blocks, plain, readview, resolve, apply, markdown, diff, preserve, risk, patches, merge).
- Preserve & Word-level diff: Refined `computeRemovedPct` using block pairing (`diffArrays`) and intra-block word diffs (`diffWordsWithSpace`) per adf-engine.md section 9.
- Property Tests: 1,000+ runs passing for lossless diff (P1) and valid ADF invariants (P2).
- Edge Case Coverage: E-A01 to E-A06, E-A09 to E-A12, E-A15, E-A16, E-B10, E-D04, E-D05 verified.
- Security & Invariants: Zero `@forge` imports in `src/core`, zero egress, structural sharing, fail-closed anchor resolution.
