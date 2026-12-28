#!/usr/bin/env node
// Re-sync the LSP entries in Crush's data-dir config from the baked image
// config. Crush only seeds ~/.local/share/crush/crush.json when the file is
// missing, so a persistent home created before an LSP change keeps the stale
// entry — and that copy wins over the baked /etc/crush/crush.json. Running this
// at entrypoint makes a pulled image actually take effect without clobbering the
// runtime state Crush writes back into the same file (providers, recent models).
const fs = require("node:fs");

// Update any LSP whose command differs from the baked image; leave everything
// else (including user-added LSPs and their args) untouched.
function syncLsp(baked, copy) {
  let changed = false;
  for (const [name, bakedEntry] of Object.entries(baked.lsp ?? {})) {
    const copyEntry = copy.lsp?.[name];
    if (!copyEntry || copyEntry.command !== bakedEntry.command) {
      copy.lsp = { ...copy.lsp, [name]: bakedEntry };
      changed = true;
    }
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
