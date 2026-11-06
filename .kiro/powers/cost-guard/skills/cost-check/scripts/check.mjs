#!/usr/bin/env node
// cost-check: static checks for patterns that keep paid server objects awake (rules in ../SKILL.md).
// Usage: node check.mjs <path>...   (default: src)
// Stdout: JSON report (../references/report-schema.json). Stderr: summary.
// Exit: 0 no errors, 1 errors found, 2 usage or read error. No dependencies.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, basename } from "node:path";

const FIX = {
  "COST-1": "Use a one-shot timer from the timer registry and schedule the next one only from a capped state machine",
  "COST-2": "Alarms are one-shot; reschedule only from a user action, never from the alarm itself",
  "COST-3": "Create the timer through the timer registry so clearAll() can cancel it",
  "COST-4": "Add a hard cap and a 'cost-cap: <cap>' comment naming it",
  "COST-5": "Bound the loop with a named maximum",
  "COST-6": "Accept sockets with the hibernation API (ctx.acceptWebSocket)",
};
const CODE_EXT = /\.(ts|tsx|js|mjs)$/;
const SKIP_FILE = /(\.test\.|\.spec\.|\.d\.ts$)/;
const SKIP_DIR = new Set(["node_modules", "dist", ".wrangler", "coverage"]);
const TIMER_REGISTRY = "timers.ts";
const ANNOTATION = /cost-cap:\s*\S/;
const ANNOTATION_REACH = 3; // lines above the call that may hold the annotation

function listFiles(path, out) {
  const st = statSync(path);
  if (st.isFile()) {
    if (CODE_EXT.test(path) && !SKIP_FILE.test(path)) out.push(path);
    return;
  }
  for (const name of readdirSync(path)) {
    if (SKIP_DIR.has(name)) continue;
    listFiles(join(path, name), out);
  }
}

// Splits each line into code (comments removed) and comment text. Naive about "//" inside strings:
// that can only hide code after it, never invent a violation.
function splitLines(text) {
  const rows = [];
  let inBlock = false;
  for (const raw of text.split("\n")) {
    let code = "";
    let comment = "";
    let i = 0;
    while (i < raw.length) {
      if (inBlock) {
        const end = raw.indexOf("*/", i);
        comment += raw.slice(i, end === -1 ? raw.length : end);
        if (end === -1) i = raw.length;
        else { inBlock = false; i = end + 2; }
      } else {
        const block = raw.indexOf("/*", i);
        const line = raw.indexOf("//", i);
        if (line !== -1 && (block === -1 || line < block)) { code += raw.slice(i, line); comment += raw.slice(line + 2); i = raw.length; }
        else if (block !== -1) { code += raw.slice(i, block); inBlock = true; i = block + 2; }
        else { code += raw.slice(i); i = raw.length; }
      }
    }
    rows.push({ code, comment });
  }
  return rows;
}

function braceDelta(code) {
  let d = 0;
  for (const ch of code) { if (ch === "{") d++; else if (ch === "}") d--; }
  return d;
}

function checkFile(file, root, violations) {
  const rows = splitLines(readFileSync(file, "utf8"));
  const rel = relative(root, file);
  const isRegistry = basename(file) === TIMER_REGISTRY;
  const add = (rule, severity, line, issue) => violations.push({ rule, severity, file: rel, line, issue, fix: FIX[rule] });
  const capped = (idx) => {
    for (let k = idx; k >= Math.max(0, idx - ANNOTATION_REACH); k--) if (ANNOTATION.test(rows[k].comment)) return true;
    return false;
  };

  let alarmDepth = null; // brace depth at which an alarm handler body started
  let depth = 0;
  rows.forEach(({ code }, idx) => {
    const line = idx + 1;
    if (alarmDepth === null && /^\s*(async\s+)?(alarm|onAlarm)\s*\(/.test(code)) alarmDepth = depth;
    const inAlarm = alarmDepth !== null;

    if (/\bsetInterval\s*\(/.test(code)) add("COST-1", "error", line, "setInterval keeps running until cleared");
    if (/\.scheduleEvery\s*\(/.test(code)) add("COST-2", "error", line, "recurring schedule never stops on its own");
    if (/\.schedule\s*\(\s*["'`][^"'`]*\s[^"'`]*["'`]/.test(code)) add("COST-2", "error", line, "cron-style schedule repeats forever");
    if (inAlarm && /\.(setAlarm|schedule)\s*\(/.test(code)) add("COST-2", "error", line, "alarm handler reschedules itself");
    if (!isRegistry && /\bsetTimeout\s*\(/.test(code)) add("COST-3", "error", line, "raw setTimeout is not tracked by the timer registry");
    const keep = code.match(/\.(keepAlive|keepAliveWhile|setAlarm|schedule|waitUntil)\s*\(/);
    if (keep && !capped(idx)) add("COST-4", "error", line, `${keep[1]}() has no 'cost-cap:' annotation`);
    if (/\bwhile\s*\(\s*(true|1)\s*\)|\bfor\s*\(\s*;\s*;\s*\)/.test(code)) add("COST-5", "error", line, "loop has no bound");
    if (/\.accept\s*\(\s*\)/.test(code)) add("COST-6", "error", line, "WebSocket accepted without hibernation");

    depth += braceDelta(code);
    if (alarmDepth !== null && depth <= alarmDepth && /}/.test(code)) alarmDepth = null;
  });
}

function main() {
  const root = process.cwd();
  const paths = process.argv.slice(2);
  if (paths.length === 0) paths.push("src");
  const files = [];
  try {
    for (const p of paths) listFiles(p, files);
  } catch (err) {
    process.stderr.write(`cost-check: cannot read ${err.path ?? "input"}: ${err.code ?? err.message}\n`);
    process.exit(2);
  }
  const violations = [];
  for (const f of files) checkFile(f, root, violations);
  const errorCount = violations.filter((v) => v.severity === "error").length;
  const report = {
    metadata: { paths, timestamp: new Date().toISOString(), filesScanned: files.length, errorCount, warningCount: violations.length - errorCount },
    violations,
  };
  process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  process.stderr.write(`cost-check: ${files.length} files, ${errorCount} errors, ${report.metadata.warningCount} warnings\n`);
  for (const v of violations) process.stderr.write(`  ${v.file}:${v.line} ${v.rule} ${v.issue}\n`);
  process.exit(errorCount > 0 ? 1 : 0);
}

main();
