# Vertical project instructions

## SVG & 3D Design

- Use the [SVG & 3D Design](plugin://svg-3d-design@openai-curated-remote) plugin when creating or editing SVG illustrations, custom icons, or original 3D assets.
- Read and follow the `svg-3d-design` skill before starting the asset work.

<!-- CODEXSAVER:BEGIN -->
---
version: "1.0"
project_name: "vertical"
codexsaver_profile: "full"
---

# CodexSaver Workflow

## Tool Priority

- Prefer `codexsaver.orchestrate_task` for decomposable low-risk work spanning docs, tests, explanation, or bounded implementation.
- For database/schema/import tasks, use CodexSaver only for safe preparation: readonly inspection, script drafts, validation SQL, dry-run plans, and reports.
- Prefer `codexsaver.run_specialist` for an explicit specialist task such as explanation or tests only.
- Prefer `codexsaver.delegate_work_packet` for a single bounded patch with explicit allowed files and checks.
- Fall back to direct Codex execution only when CodexSaver returns `needs_codex`, fails repeatedly, or the task touches a protected domain.

## Low-Risk Tasks That Should Usually Use CodexSaver

- unit tests
- docstrings, JSDoc, README updates
- code explanation and repository scanning
- formatting and boilerplate
- small bounded refactors with explicit file scope
- database read-only inspection and dry-run validation planning

## Do Not Route To CodexSaver By Default

- auth, security, payment, permissions, secrets
- destructive migrations or deploy logic
- direct database writes, schema migrations, destructive cleanup, or operations requiring credentials
- ambiguous architecture decisions
- final merge judgment without Codex review

## Verification Expectations

- When CodexSaver returns checks, review them before applying changes.
- Prefer allowlisted test or lint commands for generated tests and docs updates.
- If CodexSaver reports overlapping patch outputs or protected-path conflicts, keep the task in Codex.
- If CodexSaver returns a `handoff`, reuse its delegated evidence and keep listed `blocked_actions` in Codex.

## Full Profile Notes

- This project opts into the CodexSaver prompt hook for additional low-risk routing guidance.
- Keep hook-generated guidance advisory; Codex remains responsible for final judgment.
<!-- CODEXSAVER:END -->
