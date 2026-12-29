#!/usr/bin/env node
// Tests for scripts/xdg-open, run with: node --test scripts/xdg-open.test.js
const test = require("node:test");
const assert = require("node:assert");

const { sanitize, parseArgs, deliver } = require("./xdg-open");

test("sanitize trims and strips control characters", () => {
  assert.equal(sanitize("  https://example.com  "), "https://example.com");
  assert.equal(sanitize("https://example.com/\u001b]52;c;pwned\u0007"), "https://example.com/]52;c;pwned");
  assert.equal(sanitize(null), "");
  assert.equal(sanitize(undefined), "");
  assert.equal(sanitize(123), "123");
});

test("parseArgs takes the first non-flag argument", () => {
  assert.equal(parseArgs(["https://example.com"]), "https://example.com");
  assert.equal(parseArgs(["--", "https://example.com"]), "https://example.com");
  assert.equal(parseArgs(["-h"]), "");
  assert.equal(parseArgs([]), "");
});

test("deliver refuses an empty URL", () => {
  assert.equal(deliver("", { inTmux: () => true, run: () => {} }), false);
});

test("deliver does nothing outside tmux", () => {
  let ran = false;
  const ok = deliver("https://example.com", {
    inTmux: () => false,
    run: () => {
      ran = true;
    },
  });
  assert.equal(ok, false);
  assert.equal(ran, false);
});

test("deliver copies to the clipboard inside tmux", () => {
  let args;
  let opts;
  const ok = deliver("https://example.com", {
    inTmux: () => true,
    clipboardSh: "/fake/clipboard.sh",
    run: (a, o) => {
      args = a;
      opts = o;
    },
  });
  assert.equal(ok, true);
  assert.equal(args, "/fake/clipboard.sh");
  assert.equal(opts.input, "https://example.com\n");
  assert.equal(opts.stdio, "ignore");
});

test("deliver returns false when the clipboard write fails", () => {
  const ok = deliver("https://example.com", {
    inTmux: () => true,
    run: () => {
      throw new Error("no tmux server");
    },
  });
  assert.equal(ok, false);
});
