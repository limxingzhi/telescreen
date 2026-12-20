---
name: cleanup-crush-sessions
description: Declutter crush session history — group sessions by what they actually did, retain the relevant representative in each group, delete the rest (including orphaned sub-agent sessions), and retitle the survivors so the resume menu is navigable. Use when the user asks to clean up, group, prune, or delete crush sessions, purge subagents, or retitle/rename sessions.
user-invocable: true
disable-model-invocation: true
argument-hint: "Cleanup scope: moderate | conservative | aggressive"
---

Run when the user asks to clean up crush sessions (group them, keep the relevant ones, discard the rest).

Sessions live per project in a SQLite DB at the crush data directory (from `crush_info` → `data_directory`, e.g. `<project>/.crush/crush.db`). All inspection below is read-only.

**Scope: the current working directory's project only.** Every command here (`crush session list/delete/rename/vacuum` and `session-summary.ts`) must resolve to the project that contains the cwd — the same scope the agent is running in. The script finds the DB by walking up from cwd to the nearest `.crush/crush.db`; it rejects explicit DB paths and never touches another project's history. Confirm `crush_info` → `data_directory` lives inside the cwd before starting; if it points elsewhere, stop and ask the user.

## Concepts

- **Top-level sessions**: rows with an empty `parent_session_id`. These are what `crush session list` shows — the resume menu. Titles are auto-generated from the first prompt and unreliable; group by message content, not title.
- **Sub-agent sessions**: rows with a non-empty `parent_session_id`. Their stored id is composite (`<uuid>$$call_<NN>_<suffix>`, e.g. `0c73eabe-e312-4e88-b42e-834fa640f596$$call_00_8xOpJ1d8PRpIFSaD8J9E0868`). They never appear in `crush session list` and cannot be deleted by hash prefix (the hash resolver only scans top-level sessions) — delete one by its exact stored id. Deleting a top-level session now deletes its sub-agents too (cascade), so only *orphans* whose parent was removed by an older crush survive and need a manual delete (step 6).
- **Active session**: the top row of `crush session list` (most recently updated, its first user message is the current request). Never delete it.
- **Menu order**: `crush session list` sorts by `updated_at` DESC (newest first). Renaming bumps a session's `updated_at` to now, so retitling reorders the menu — restore the original order by retitling oldest-first (step 7).
- Deleting a session cascades to its messages, files, read_files, and sub-agent child sessions. Deletion is irreversible — always confirm the keep/delete plan with the user first.

## Procedure

1. Snapshot the current list for this project (run from the project root or any subdirectory inside it):
   ```
   crush session list
   ```
   It reads the cwd project's DB, not a global one. Cross-check that it matches `crush_info` → `data_directory` for the cwd. Each row's leading id is a 7-hex-char hash prefix; `crush session list --json` adds the full `id` hash, `uuid`, and RFC3339 timestamps if you need them. `crush session last` prints the active (most recently updated) session.

2. Print per-session summaries to group by actual topic (title alone is misleading):
   ```
   tsx /etc/agents/skills/cleanup-crush-sessions/session-summary.ts
   ```
   Shows, for every top-level session: the same short hash id `crush session list` prints, date, message count, first/last user message, and last assistant reply. Requires Node ≥ 22 (`node:sqlite`). It resolves the same cwd-scoped DB as `crush session list`, and shells out to `crush session list --json` for the hash ids so they always match the installed crush; it takes no DB path and refuses one, so it cannot summarize another project.

3. Group sessions by theme — typical groups seen in this repo: repeated check-versions maintenance runs, one-off "do a commit" chores, distinct feature/config work (skill adds, config tweaks), throwaway command runs. Completed duplicates are discardable; keep the active session plus recent or still-relevant representatives (e.g. the newest config/skill work, the latest recurring maintenance run). For each keeper, draft a concise human title describing the work (e.g. `maintenance: check-versions 2026-09-01`, `feature: add cleanup-crush-sessions skill`) — the auto-generated `New Session`/`Untitled Session` names are useless in the resume menu. Note each keeper's current position in the menu; step 7 restores that order.

4. Present the groups with a concrete keep/delete list and confirm the scope. Show the proposed retitle next to each keeper so the user can veto or adjust wording. Common scopes:
   - `moderate`: active session + newest session of each distinct piece of work (recommended)
   - `conservative`: newest session of every group
   - `aggressive`: only the active session

5. Delete top-level sessions by their short hash id:
   ```
   crush session delete <short-id>
   ```
   `<short-id>` is the 7-hex-char hash prefix shown by `crush session list` and by `session-summary.ts` (not a UUID prefix). One call per session. Skip the active session. Resolve ids only from the values listed for the cwd project; never pass `--data-dir` or run this from another project's directory.

6. Purge leftover sub-agent sessions. Deleting a parent already removes its sub-agents, so this step only covers *orphans* (parents deleted by an older crush). Run:
   ```
   tsx /etc/agents/skills/cleanup-crush-sessions/session-summary.ts --children
   ```
   It lists every sub-agent's exact stored id from the same cwd-scoped DB and marks orphans `(orphan)`. Delete the orphans with their full stored id — quote it, the `$$` is literal:
   ```
   crush session delete '<uuid>$$call_<NN>_<suffix>'
   ```
   Sub-agents whose parent is still present are handled automatically by the parent's delete in step 5, so leave them.

7. Rename the kept sessions so the resume menu actually describes them:
   ```
   crush session rename <short-id> '<title>'
   ```
   One call per keeper, using the agreed titles from step 4. Quote the title; keep it short and specific enough to distinguish sessions of the same group. The active session needs no rename — it keeps the newest `updated_at` on its own.

   **Retitle oldest-first to preserve order.** Renaming sets `updated_at` to now and the menu sorts newest-first, so the last rename lands on top. Rename from the oldest keeper to the newest so the final menu matches the original order noted in step 3. A session that already carries a good title still needs a rename (to the same title) if it is part of the sequence. `updated_at` has one-second granularity, so separate renames by at least ~1 second (`sleep 1`) or same-second renames can tie:
   ```
   crush session rename <oldest-id> '<title>'
   sleep 1
   crush session rename <next-id>   '<title>'
   sleep 1
   ...
   crush session rename <newest-id> '<title>'
   ```

8. Verify: `crush session list` shows only the intended sessions, in their original order, with their new titles. Optionally confirm the DB row counts — `sessions`, `messages`, `files`, `read_files` tables in the data-dir `crush.db`.

9. Reclaim the disk space the deletions freed:
   ```
   crush session vacuum
   ```
   This rewrites the DB once so future deletes free space, and needs free disk space for a copy and no other Crush using the project. It is optional but worth running after a large cleanup.
