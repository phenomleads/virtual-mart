#!/usr/bin/env node
// rules-review: scripted rules RULES-1..RULES-5 (see ../SKILL.md).
// Usage: node check.mjs [repo root] [write-up path]   (defaults: . and .kiro/questionnaire/submission.md)
// Stdout: JSON report (../references/report-schema.json). Stderr: summary.
// Exit: 0 no errors, 1 errors found, 2 usage error or a rule anchor missing from hard-rules.md. No dependencies.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2] ?? ".";
const writeUpPath = process.argv[3] ?? ".kiro/questionnaire/submission.md";
const rulesPath = "scratchpad/hard-rules.md";

const FIX = {
  "RULES-1": "Add an open source LICENSE file at the repository root",
  "RULES-2": "Remove the .kiro entry from .gitignore and keep .kiro/ at the repository root",
  "RULES-3": "Keep the specs, hooks and steering files in .kiro/",
  "RULES-4": "Add a README.md with how to open and use the project",
  "RULES-5": "Add a section that answers this Kiro question in the write-up",
};

function fail(message) {
  process.stderr.write(`rules-review: ${message}\n`);
  process.exit(2);
}

if (!existsSync(join(root, rulesPath))) fail(`${rulesPath} not found under ${root}`);
const ruleLines = readFileSync(join(root, rulesPath), "utf8").split("\n");

// Finds the rule line by an anchor phrase, so reported line numbers follow the rules file.
function anchor(phrase) {
  const i = ruleLines.findIndex((l) => l.includes(phrase));
  if (i === -1) fail(`anchor not found in ${rulesPath}: "${phrase}"`);
  return { ruleLine: i + 1, quote: ruleLines[i].trim().slice(0, 200) };
}

const LICENCE = anchor("open source by including an open source license file");
const KIRO_DIR = anchor("Your repo must contain the /.kiro directory");
const INSTRUCTIONS = anchor("all necessary source code, assets, and instructions");
anchor("Provide a write up on how Kiro was used");
const TOPICS = [
  { anchor: "Kiro IDE, CLI, Web, Crew?", name: "Kiro IDE, CLI, Web or Crew", re: /\bKiro (IDE|CLI|Web|Crew)\b/ },
  { anchor: "Custom agents:", name: "custom agents", re: /custom agents?/i },
  { anchor: "Agent hooks:", name: "agent hooks", re: /\bhooks?\b/i },
  { anchor: "Spec-driven development:", name: "spec-driven development", re: /spec-driven|\bspecs?\b/i },
  { anchor: "Steering docs:", name: "steering", re: /steering/i },
  { anchor: "MCP: How did extending", name: "MCP", re: /\bMCP\b/ },
  { anchor: "Property-based testing (PBT):", name: "property-based testing", re: /property-based|\bPBT\b/i },
  { anchor: "Kiro powers:", name: "Kiro powers", re: /\bpowers?\b/i },
].map((t) => ({ ...t, ...anchor(t.anchor) }));

const violations = [];
const add = (rule, severity, at, issue) => violations.push({ rule, severity, ruleLine: at.ruleLine, quote: at.quote, issue, fix: FIX[rule] });

// RULES-1: an open source licence file at the root.
const licenceFile = ["LICENSE", "LICENSE.md", "LICENSE.txt", "COPYING"].find((f) => existsSync(join(root, f)));
if (!licenceFile) add("RULES-1", "error", LICENCE, "No LICENSE file at the repository root");
else {
  const text = readFileSync(join(root, licenceFile), "utf8");
  const known = /MIT License|Apache License|BSD|GNU (Lesser |Affero )?General Public License|Mozilla Public License|ISC License/i;
  if (!known.test(text)) add("RULES-1", "error", LICENCE, `${licenceFile} does not name a known open source licence`);
}

// RULES-2: .kiro/ exists and git ignores none of it. `git check-ignore -q` exits 0 when ignored, 1 when not.
if (!existsSync(join(root, ".kiro"))) add("RULES-2", "error", KIRO_DIR, ".kiro/ is missing at the repository root");
else {
  for (const p of [".kiro", ".kiro/specs", ".kiro/hooks", ".kiro/steering", ".kiro/agents", ".kiro/powers"]) {
    try {
      execFileSync("git", ["check-ignore", "-q", p], { cwd: root, stdio: "ignore" });
      add("RULES-2", "error", KIRO_DIR, `${p} is ignored by git`);
    } catch (err) {
      if (err.status !== 1) fail(`git check-ignore failed for ${p} (is ${root} a git repository?)`);
    }
  }
}

// RULES-3: specs, hooks and steering each hold at least one file.
const hasFile = (dir) => {
  if (!existsSync(dir)) return false;
  return readdirSync(dir).some((n) => {
    const p = join(dir, n);
    return statSync(p).isFile() || hasFile(p);
  });
};
for (const d of ["specs", "hooks", "steering"]) {
  if (!hasFile(join(root, ".kiro", d))) add("RULES-3", "warning", KIRO_DIR, `.kiro/${d}/ has no files`);
}

// RULES-4: a README at the root.
if (!existsSync(join(root, "README.md"))) add("RULES-4", "warning", INSTRUCTIONS, "No README.md at the repository root");

// RULES-5: the write-up mentions each Kiro question's topic.
if (!existsSync(join(root, writeUpPath))) {
  for (const t of TOPICS) add("RULES-5", "warning", t, `Write-up ${writeUpPath} not found, so "${t.name}" is not answered`);
} else {
  const writeUp = readFileSync(join(root, writeUpPath), "utf8");
  for (const t of TOPICS) if (!t.re.test(writeUp)) add("RULES-5", "warning", t, `Write-up never mentions ${t.name}`);
}

const errorCount = violations.filter((v) => v.severity === "error").length;
const warningCount = violations.length - errorCount;
const report = {
  metadata: { root, rulesFile: rulesPath, writeUp: writeUpPath, timestamp: new Date().toISOString(), errorCount, warningCount },
  violations,
};
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
for (const v of violations) process.stderr.write(`${v.severity} ${v.rule} (rules line ${v.ruleLine}): ${v.issue}\n`);
process.stderr.write(`rules-review: ${errorCount} errors, ${warningCount} warnings\n`);
process.exit(errorCount > 0 ? 1 : 0);
