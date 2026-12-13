<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Shared project context

- Read `docs/CONTEXT.md` before starting significant work.
- Read `docs/PROGRESS.md` to understand current project status.
- Consult `docs/DECISIONS.md` before making architectural changes.
- Update relevant documentation after meaningful changes.
- Treat the actual codebase as the source of truth if documentation conflicts with it.
- Preserve unrelated changes made by other agents.

## Development rules

- Follow existing project conventions.
- Prefer simple, maintainable solutions over unnecessary abstractions.
- Do not upgrade dependencies without explicit user approval.
- Run relevant type checks, linting and tests after changes.
- Do not document trivial changes or temporary debugging work.
- Never store credentials or secrets in project documentation.

## Context maintenance

- Re-read relevant documentation immediately before
  updating it to preserve changes from other agents.
- Record active task ownership in docs/PROGRESS.md
  when working in parallel.
- Keep documentation concise and remove stale
  information instead of continuously appending.
- Record durable knowledge rather than conversation
  summaries or detailed implementation logs.
