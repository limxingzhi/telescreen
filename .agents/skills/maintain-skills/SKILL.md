---
name: maintain-skills
description: Sync the vendored skills in skills/ from their upstream repos via vercel-labs/skills (npx skills), re-apply the repo's local patches, and move them back into the assets dir. Use when the user asks to sync, update, or refresh skills, check which vendored skills are outdated, or maintain skills against upstream.
user-invocable: true
argument-hint: "Skill to sync (e.g. tdd) or 'all'"
---

# Maintain Skills

Vendored skills live in `skills/` (assets baked into the image at `/etc/agents/skills/`), not in `.agents/skills/` (which holds only repo-authored skills: `maintain-skills`, `check-versions`).

The `sync-skills.ts` script drives vercel-labs/skills (`npx skills`): it installs a skill into `.agents/skills/` as a staging area, re-applies the repo's local patches, then moves the result into `skills/`. `skills-lock.json` records each skill's source, commit, and hash.

## Upstream sources

| Local skill | Upstream repo | Upstream skill name |
|---|---|---|
| bun | terminalskills/skills | (same) |
| wayfinder, tdd, prototype, teach, handoff, grill-me | mattpocock/skills | (same) |
| diagnose | mattpocock/skills | diagnosing-bugs |
| git-advanced-workflows | wshobson/agents | git-advanced-workflows |
| unslop | cursor/plugins | unslop |

(`calm-ui`, `cleanup-crush-sessions`, and `hacky-scripting` in `skills/` are repo-authored and have no upstream.)

## Procedure

1. Report status:
   ```
   tsx .agents/skills/maintain-skills/sync-skills.ts all
   ```
   Lists each vendored skill, its source, the locked commit, and flags any missing from `skills/`.

2. Update a skill and move it back into the assets dir:
   ```
   tsx .agents/skills/maintain-skills/sync-skills.ts tdd --apply
   ```
   Runs `npx skills add <repo> --skill <name>`, re-applies the mechanical patches below, then moves `.agents/skills/<name>` → `skills/<name>`.

3. Re-run the report and confirm the remaining diffs are only the documented local deviations.

4. Verify with `docker build -t telescreen .` when Docker is available.

## Patches (applied by sync-skills.ts)

The script re-applies these to the freshly synced skill before moving it:

- **Frontmatter**: adds `user-invocable: true` to manually-invoked skills; drops `disable-model-invocation: true` on knowledge-only skills that should auto-apply (`unslop`).
- **Names**: `diagnose` is installed from upstream's `diagnosing-bugs` via `--rename`; keep the local name.
- **Stub guard**: `grill-me` is skipped unless `--force` (upstream SKILL.md is a one-line stub).
- **Packaging**: strips the upstream `agents/` dir (never vendored).

Patches that still need manual review (content, not flags):

- **Descriptions**: keep the repo's trigger-rich descriptions; upstream rewrites often shorten them.
- **bun**: strip the upstream `license`/`compatibility`/`metadata` frontmatter keys down to `name` + `description`; the repo vendors plain frontmatter.
- **handoff**: keep the local save path `./.handoff/` in the working directory and the "Keep handoffs current" section.
- **Date prefixes**: keep `YYYY-MM-DD-<slug>.md` for standalone markdown artifacts.

## Special cases

- **grill-me**: upstream SKILL.md is a one-line stub; its content moved to packaging this repo does not vendor. Keep the local full version and skip updates.
- **handoff**: local save path and "Keep handoffs current" section are deliberate; re-add after any update.
- **diagnose**: local name and H1 intentionally differ from the upstream dir name (`diagnosing-bugs`).
