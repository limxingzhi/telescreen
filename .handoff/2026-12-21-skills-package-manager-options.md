# Skills package manager — decision: vercel-labs/skills

Written 2026-12-21. Every claim below was true when this was written but the
ecosystem is moving fast; re-verify versions and command surfaces before acting.

## Decision

Adopt **`skills` (vercel-labs)** — https://github.com/vercel-labs/skills · npm
`skills` · https://skills.sh — as the package manager for the vendored skills
currently in `skills/`.

- `npx skills add <owner/repo>` installs to `.agents/skills/`; `npx skills
  update`, `npx skills check`, `npx skills install --frozen-lockfile`.
- `skills-lock.json` pins each source with a commit + per-skill SHA-256 hash.
- Pure npm, Node >= 22.20 (satisfied by `node:26-bookworm`). Set
  `DISABLE_TELEMETRY=1`.

Rationale: it is the de-facto standard (44.5k★, ~20M npm downloads/month,
78-agent support) and the only option that is both JS-native and lockfile-based
with no extra runtime or registry to run.

## Migration (done)

Skills are **assets**, not repo skills: they live in `skills/` and are baked
into the image at `/etc/agents/skills/`, while `.agents/skills/` holds only the
repo-authored skills (`maintain-skills`, `check-versions`).

1. Installed the 9 vendored skills via `npx skills add` and generated
   `skills-lock.json` (source + commit + hash per skill).
2. `skills-lock.json` is committed; `skills/` stays vendored (no build-time
   network).
3. `Dockerfile` copies `skills/` to `/etc/agents/skills/`.
4. `maintain-skills` script stages via `npx skills add` into `.agents/skills/`,
   re-applies patches, then **moves** the result into `skills/`.

## Local patches (what maintain-skills re-applies)

vercel overwrites skills from upstream on update, so `maintain-skills` re-applies
these: `user-invocable: true` on manual skills, drop
`disable-model-invocation: true` on `unslop`, the `diagnose` rename, and the
`grill-me` stub guard. Content patches
(trigger-rich descriptions, `handoff` save path, date-prefixed filenames) stay
manual.

## Alternatives considered (brief)

- **skillcask** — lockfile + `audit` + `--frozen`; npm-distributed binary. Fallback if we want dependency/audit semantics.
- **Microsoft APM** — most complete (MCP + LSP + skills + policy + SBOM), but Python CLI (conflicts with the JS-only rule).
- **grimoire** — OCI-registry-backed, Rust; smallest ecosystem.
- **TanStack Intent / `skills sync`** — npm-native versioning of skills shipped with libraries.
- **SkillMD / SkillNote / skilly / ClawHub** — hosted or self-hosted registries with real publish; only worth it if we publish skills.

## Open questions

- Do we want to *publish* any skills (SkillMD/ClawHub), or only consume?
- Keep `.agents/skills/` repo-authored skills (`maintain-skills`, `check-versions`) separate from vercel-managed ones, or track them too?
- Restore at build time only, or also at runtime (entrypoint) so users can update without rebuilding?

## Suggested skills

- `maintain-skills` (drives the sync + patches)
- `crush-config` (if `CRUSH_SKILLS_DIR` / `crush.json` change)
- `handoff` (keep this doc current while migrating)
