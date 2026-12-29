#!/usr/bin/env node
// Strip the baked image LSP definitions from Crush's data-dir config.
// Crush loads both /etc/crush/crush.json and ~/.local/share/crush/crush.json
// and merges them, and JSON arrays concatenate: an LSP defined in both files
// gets its args twice (e.g. `--lsp --stdio --lsp --stdio`), which tsc rejects.
// The baked config is the single source for its LSPs, so remove only those
// names from the data-dir copy and leave user-added LSPs and runtime state
// (providers, recent models) alone. Running this at entrypoint also removes
// stale copies from homes created before an LSP change.
const fs = require("node:fs");

function syncLsp(baked, copy) {
  let changed = false;
  for (const name of Object.keys(baked.lsp ?? {})) {
    if (copy.lsp && Object.hasOwn(copy.lsp, name)) {
      delete copy.lsp[name];
      changed = true;
    }
  }
  if (changed && copy.lsp && Object.keys(copy.lsp).length === 0) {
    delete copy.lsp;
  }
  return changed;
}

function syncFile(bakedPath, copyPath) {
  const baked = JSON.parse(fs.readFileSync(bakedPath, "utf8"));
  const copy = JSON.parse(fs.readFileSync(copyPath, "utf8"));
  if (!syncLsp(baked, copy)) return false;
  fs.writeFileSync(copyPath, JSON.stringify(copy, null, 2) + "\n");
  return true;
}

module.exports = { syncLsp, syncFile };

if (require.main === module) {
  const [bakedPath, copyPath] = process.argv.slice(2);
  if (!bakedPath || !copyPath) {
    console.error(
      "usage: sync-crush-lsp.js <baked-crush.json> <data-dir-crush.json>"
    );
    process.exit(2);
  }
  syncFile(bakedPath, copyPath);
}
