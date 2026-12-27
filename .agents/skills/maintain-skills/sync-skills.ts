import { execSync } from "node:child_process";
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const REPO_ROOT = "/root/telescreen";
// vercel-labs/skills installs into .agents/skills/; we stage there, then move
// into skills/ (the assets dir baked into the image).
const STAGE_DIR = join(REPO_ROOT, ".agents", "skills");
const ASSETS_DIR = join(REPO_ROOT, "skills");

interface Upstream {
  repo: string;
}

// Where each vendored skill comes from. Kept in sync with SKILL.md.
const UPSTREAMS: Record<string, Upstream> = {
  bun: { repo: "terminalskills/skills" },
  wayfinder: { repo: "mattpocock/skills" },
  tdd: { repo: "mattpocock/skills" },
  prototype: { repo: "mattpocock/skills" },
  diagnose: { repo: "mattpocock/skills" },
  teach: { repo: "mattpocock/skills" },
  handoff: { repo: "mattpocock/skills" },
  "grill-me": { repo: "mattpocock/skills" },
  "git-advanced-workflows": { repo: "wshobson/agents" },
  unslop: { repo: "cursor/plugins" },
};

// Upstream names that differ from local names; installed with `--rename`.
const RENAMES: Record<string, string> = {
  diagnose: "diagnosing-bugs",
};

// Upstream SKILL.md is a stub (content moved to packaging); skip unless --force.
const STUB_SKILLS = ["grill-me"];

// Knowledge skills Crush should auto-apply: drop disable-model-invocation.
const AUTO_APPLY = ["unslop"];

// Manually-invoked skills: ensure user-invocable: true.
const MANUAL = [
  "wayfinder", "tdd", "prototype", "diagnose", "teach", "handoff",
  "grill-me", "git-advanced-workflows",
];

function run(cmd: string): void {
  execSync(cmd, { stdio: "inherit", cwd: REPO_ROOT });
}

// Re-apply the repo's local conventions to a freshly synced skill.
function patchSkill(name: string): void {
  const skillMd = join(STAGE_DIR, name, "SKILL.md");
  if (!existsSync(skillMd)) return;
  let content = readFileSync(skillMd, "utf-8");

  const fm = content.match(/^---\n[\s\S]*?\n---/);
  if (fm) {
    let inner = fm[0].replace(/^---\n/, "").replace(/\n---$/, "");
    if (AUTO_APPLY.includes(name)) {
      inner = inner
        .split("\n")
        .filter((line) => !/^disable-model-invocation:/.test(line.trim()))
        .join("\n");
    }
    if (MANUAL.includes(name) && !/^user-invocable:/.test(inner)) {
      if (inner && !inner.endsWith("\n")) inner += "\n";
      inner += "user-invocable: true";
    }
    content = `---\n${inner}\n---${content.slice(fm[0].length)}`;
  }

  writeFileSync(skillMd, content);
}

function lockedCommit(name: string): string {
  const lockPath = join(REPO_ROOT, "skills-lock.json");
  if (!existsSync(lockPath)) return "";
  try {
    const lock = JSON.parse(readFileSync(lockPath, "utf-8"));
    return lock.skills?.[name]?.commit?.slice(0, 8) ?? "";
  } catch {
    return "";
  }
}

function main(): void {
  const args = process.argv.slice(2);
  const filter = args.find((arg) => !arg.startsWith("--")) ?? "all";
  const apply = args.includes("--apply");
  const force = args.includes("--force");

  const vendored = Object.keys(UPSTREAMS);
  const targets = filter === "all" ? vendored : [filter];
  const unknown = targets.filter((name) => !vendored.includes(name));
  if (unknown.length > 0) {
    console.error(`unknown skill: ${unknown.join(", ")}`);
    console.error(`vendored skills: ${vendored.join(", ")}`);
    process.exit(1);
  }

  if (!apply) {
    console.log("Vendored skills (assets baked into the image):");
    for (const name of vendored) {
      const upstream = UPSTREAMS[name];
      const commit = lockedCommit(name);
      const present = existsSync(join(ASSETS_DIR, name, "SKILL.md"));
      const status = present ? "" : "  [MISSING from skills/]";
      console.log(`  ${name.padEnd(22)} ${upstream.repo}${commit ? ` @ ${commit}` : ""}${status}`);
    }
    return;
  }

  for (const name of targets) {
    if (STUB_SKILLS.includes(name) && !force) {
      console.log(`skipped ${name}: upstream SKILL.md is a stub (content moved to packaging); pass --force to override`);
      continue;
    }
    const upstream = UPSTREAMS[name];
    const upstreamName = RENAMES[name] ?? name;
    const renameFlag = RENAMES[name] ? ` --rename ${name}` : "";
    console.log(`syncing ${name} from ${upstream.repo}`);
    run(`npx skills add ${upstream.repo} --skill ${upstreamName}${renameFlag} -y --no-gitignore`);
    patchSkill(name);
    rmSync(join(STAGE_DIR, name, "agents"), { recursive: true, force: true });

    const src = join(STAGE_DIR, name);
    const dst = join(ASSETS_DIR, name);
    if (existsSync(src)) {
      rmSync(dst, { recursive: true, force: true });
      renameSync(src, dst);
      console.log(`    moved to skills/${name}`);
    }
  }

  console.log("\ncontent patches still need manual review: descriptions, handoff save path, date-prefixed filenames (see SKILL.md)");
}

main();
