# FLOW-001 · Review and confirmation

[Roadmap](../ROADMAP.md) · Secretariat workflows

**Status** Backlog

**Depends on** None

**Implementation PR** —

## Goal

Give staff a shared preview and confirmation step for changes across modules.

## Acceptance criteria

- [ ] Show old and proposed values, optional steps, missing information and affected records before confirmation.
- [ ] Recheck permissions and conflicts at confirmation. Roll back linked database changes together on failure.
- [ ] Prevent duplicate submissions and record the outcome. Surface failed document generation separately for safe retry.
