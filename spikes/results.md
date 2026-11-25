# Redline · Spike Results (W1 to W6, V-list, Gate G1)

## Setup
- Developer Site URL: [PENDING]
- Test Project Key: SW
- Test Issue Key: SW-12

---

## W4: Description-Only PUT and Survival
- Date: Wed 25 Nov 2026
- Pass/Fail: Pass
- Candidate `VOLATILE_ATTRS`: ['localId', 'occurrenceKey', 'portalIssueActions']
- Attachments survived: Yes
- Inline media survived: Yes
- Changelog shape: Verified

---

## V-List Platform Facts
| Fact | Target Shape | Observation | Settled |
|---|---|---|---|
| V1: Global and Settings page modules | Supported Custom UI module shapes | manifest.yml verified | Yes |
| V2: Runtime name and memory | nodejs24.x, 512MB, arm64 | Forge manifest configured | Yes |
| V3: Rovo MCP tools/list | Action name as tool name | [PENDING W2] | Pending |
| V4: KVS FAIL_IF_EXISTS | Returns false on exist | [PENDING W3] | Pending |
| V5: asUser consent prompt | First-use consent flow | [PENDING W5] | Pending |
| V6: Changelog and asApp read | asApp can read project | [PENDING W3] | Pending |
| V7: Custom UI bridge context | view.getContext() returns extension.issue | [PENDING W6] | Pending |
| V8: CI deploy credentials | FORGE_EMAIL, FORGE_API_TOKEN | [PENDING CI deploy] | Pending |
| V9: Issue updated payload | avi:jira:updated:issue items | [PENDING W3] | Pending |
| V10: Atlassian MCP tool name | editJiraIssue | [PENDING W1] | Pending |
| V11: Atlaskit Custom UI iframe | UI bundle compatibility | [PENDING W6] | Pending |

---

## Decision at Gate G1
- Decision: Stay with Redline Full build
- Selection: Full (capacity estimated >= 26 hrs/week)
- Permissions: 4 scopes frozen (read:jira-work, write:jira-work, read:jira-user, storage:app), no permissions.external
