# inventory-api

## Ticket workflow

- After `/implement`, the ticket waits for the user's review. Do not mark it done.
- Mark a ticket done only when the user says the review passed. Then:
  1. Commit all uncommitted changes of the ticket.
  2. Local markdown tracker: set `Status: done` in the ticket file, commit that change, then push the commits.
  3. GitHub Issues: push the commits first, then close the issue.
- Commit messages: English, Conventional Commits (`feat:`, `fix:`, ...).
- Every commit of a ticket references it in a footer line:
  - Local markdown: the file's number and slug, e.g. `Refs: 01-register`.
  - GitHub Issues: the issue number, e.g. `Refs: #12`.

## Agent skills

### Issue tracker

Issues live as local markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

A feature is complete when every ticket in `.scratch/<feature>/issues/` has `Status: done`. Leave the spec and tickets of a complete feature unread, even when they come up in a search: for that feature, the code, `docs/adr/` and `GLOSSARY.md` are the source of truth. Read them only when the user asks for it.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
