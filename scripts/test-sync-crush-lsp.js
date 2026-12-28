#!/usr/bin/env node
// Tests for crush/sync-crush-lsp.js, run with: node --test scripts/test-sync-crush-lsp.js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { syncLsp, syncFile } = require("../crush/sync-crush-lsp.js");

const BAKED = {
  lsp: {
    typescript: {
      command: "tsc",
      args: ["--lsp", "--stdio"],
      root_markers: ["tsconfig.json", "package.json"],
    },
    bash: { command: "bash-language-server", args: ["start"] },
  },
};

function workspace(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sync-crush-lsp-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

test("replaces a stale typescript command with the baked entry", () => {
  const copy = {
    lsp: { typescript: { command: "typescript-language-server", args: ["--stdio"] } },
  };
  assert.strictEqual(syncLsp(BAKED, copy), true);
  assert.deepStrictEqual(copy.lsp.typescript, BAKED.lsp.typescript);
});

test("leaves a matching command's args untouched", () => {
  const copy = {
    lsp: {
      typescript: { command: "tsc", args: ["--custom"] },
      bash: { command: "bash-language-server", args: ["start"] },
    },
  };
  assert.strictEqual(syncLsp(BAKED, copy), false);
  assert.strictEqual(copy.lsp.typescript.args[0], "--custom");
});

test("adds a missing baked lsp without dropping user-added ones", () => {
  const copy = { lsp: { go: { command: "gopls" } } };
  assert.strictEqual(syncLsp(BAKED, copy), true);
  assert.deepStrictEqual(copy.lsp.go, { command: "gopls" });
  assert.deepStrictEqual(copy.lsp.typescript, BAKED.lsp.typescript);
});

test("syncFile writes back only when changed and preserves other keys", (t) => {
  const root = workspace(t);
  const bakedPath = path.join(root, "baked.json");
  const copyPath = path.join(root, "copy.json");
  fs.writeFileSync(bakedPath, JSON.stringify(BAKED));
  fs.writeFileSync(
    copyPath,
    JSON.stringify({
      lsp: { typescript: { command: "typescript-language-server" } },
      providers: { deepseek: { api_key: "$KEY" } },
    })
  );

  assert.strictEqual(syncFile(bakedPath, copyPath), true);
  const after = JSON.parse(fs.readFileSync(copyPath, "utf8"));
  assert.strictEqual(after.lsp.typescript.command, "tsc");
  assert.deepStrictEqual(after.providers, { deepseek: { api_key: "$KEY" } });

  // Idempotent: a second run makes no change.
  assert.strictEqual(syncFile(bakedPath, copyPath), false);
});
