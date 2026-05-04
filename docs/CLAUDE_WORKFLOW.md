# Claude Workflow

> Purpose: rules for using Claude CLI on this project.

## Always Update Docs When Architecture or Features Change
- Any change that alters scope, modules, data flow, or UX must be reflected in the relevant doc under `/docs` **in the same change**
- Treat docs as part of the deliverable, not an afterthought
- If a doc becomes wrong, fix it before merging the code change

## Phased Implementation
- Follow `docs/ROADMAP.md` — do not jump phases
- Within a phase, break work into small, reviewable steps
- Do not start a new phase until the previous phase's acceptance criteria are met

## Clear, Focused Commits
- One logical change per commit
- Commit message format: `<type>: <imperative summary>` (e.g., `feat: add device preset toolbar`, `docs: update architecture for screenshot service`)
- Body explains the *why* when not obvious

## Do Not Mix Unrelated Changes
- No drive-by refactors inside feature commits
- No formatting-only changes mixed with logic changes
- If something needs cleanup, make it its own commit

## Verify After Each Phase
- Run the verification steps listed in the relevant doc / phase
- Manually exercise the happy path and known error states
- Confirm no regressions in earlier phases before moving on

## Keep Responsive Tool Isolated From Other Projects
**This project must remain isolated from other projects in the same workspace.**

- This repository is independent of any sibling projects in `/home/fvarli/Desktop/WebProjects/` (notably `lune-doc` and `techchefdelights`)
- Do not import code, share dependencies, or cross-reference docs between Responsive Tool and those projects
- Never copy configuration, build pipelines, or environment files from another project without auditing for project-specific assumptions
- Treat shared workspace tooling (linters, formatters) as project-local — configure them inside this repo, not from a workspace-level source
