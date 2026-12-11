# Project Rules (Template)

## Workflow
- Plan changes concisely before editing multiple files.
- Keep edits minimal and run the project test suite after every change.
- Start a fresh agent task once a subtask is merged so context stays small (<32k tokens).

## Repo Hygiene
- Never read or commit `.env`, `logs/`, `data/`, or `*.db`.
- Do not modify lockfiles unless adding or removing a dependency.
