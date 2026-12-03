#!/usr/bin/env node
// voice-a11y-review: scripted rules VA-1..VA-6 (see ../SKILL.md).
// Usage: node check.mjs <path>...   (default: src)
// Stdout: JSON report (../references/report-schema.json). Stderr: summary.
// Exit: 0 no errors, 1 errors found, 2 usage or read error. No dependencies.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, basename } from "node:path";

const FIX = {
  "VA-1": "Send the message through the Status_Announcer instead of adding a live region",
  "VA-2": "Handle the key in the push-to-talk controller or with onKeyDown on the focused widget",
  "VA-3": "Speak through the speech module so the rewriter and quiet rules apply",
  "VA-4": "Use tabIndex 0 or -1 and order elements in the DOM",
  "VA-5": "Keep a visible focus style (:focus-visible) when removing the default outline",
  "VA-6": "Pick token colours that reach 4.5:1 (text) or 3:1 (large text, controls)",
};
const OWNER = { announcer: "StatusAnnouncer.tsx", keys: "push-to-talk.ts", speech: "speech.ts", tokens: "tokens.css" };
const EXT = /\.(ts|tsx|css)$/;
const SKIP_FILE = /(\.test\.|\.spec\.|\.d\.ts$)/;
const SKIP_DIR = new Set(["node_modules", "dist", ".wrangler", "coverage"]);
const MIN_BODY = 7; // WCAG 2.1 AAA 1.4.6 enhanced contrast target for body text
const MIN_TEXT = 4.5; // WCAG 2.1 AA 1.4.3 normal text
const MIN_UI = 3; // 1.4.3 large text and 1.4.11 non-text contrast

function listFiles(path, out) {
  const st = statSync(path);
  if (st.isFile()) {
    if (EXT.test(path) && !SKIP_FILE.test(path)) out.push(path);
    return;
  }
  for (const name of readdirSync(path)) if (!SKIP_DIR.has(name)) listFiles(join(path, name), out);
}

// Removes comments, keeping line numbers. "//" is a comment only outside CSS (CSS urls contain it).
function codeLines(text, isCss) {
  const out = [];
  let inBlock = false;
  for (const raw of text.split("\n")) {
    let code = "";
    let i = 0;
    while (i < raw.length) {
      if (inBlock) {
        const end = raw.indexOf("*/", i);
        if (end === -1) i = raw.length;
        else { inBlock = false; i = end + 2; }
        continue;
      }
      const block = raw.indexOf("/*", i);
      const line = isCss ? -1 : raw.indexOf("//", i);
      if (line !== -1 && (block === -1 || line < block)) { code += raw.slice(i, line); i = raw.length; }
      else if (block !== -1) { code += raw.slice(i, block); inBlock = true; i = block + 2; }
      else { code += raw.slice(i); i = raw.length; }
    }
    out.push(code);
  }
  return out;
}

function luminance(hex) {
  const h = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join("") : hex.slice(1);
  const [r, g, b] = [0, 2, 4].map((k) => {
    const c = parseInt(h.slice(k, k + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function checkTokens(text, rel, add) {
  const tokens = new Map();
  for (const m of text.matchAll(/(--[\w-]+)\s*:\s*(#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3})\s*;/g)) tokens.set(m[1], m[2]);
  let pairs = 0;
  text.split("\n").forEach((raw, idx) => {
    for (const m of raw.matchAll(/contrast:\s*(--[\w-]+)\s+on\s+(--[\w-]+)(?:\s+(ui|large|body))?/g)) {
      pairs++;
      const [, fg, bg, kind] = m;
      const min = kind === "ui" || kind === "large" ? MIN_UI : MIN_TEXT;
      if (!tokens.has(fg) || !tokens.has(bg)) {
        add("VA-6", "error", idx + 1, `contrast pair names an unknown hex token (${!tokens.has(fg) ? fg : bg})`);
        continue;
      }
      const ratio = Math.round(contrast(tokens.get(fg), tokens.get(bg)) * 100) / 100;
      if (ratio < min) add("VA-6", "error", idx + 1, `${fg} on ${bg} is ${ratio}:1, needs ${min}:1`, { ratio });
      else if (kind === "body" && ratio < MIN_BODY) add("VA-6", "warning", idx + 1, `${fg} on ${bg} is ${ratio}:1, body target is ${MIN_BODY}:1`, { ratio });
    }
  });
  return pairs;
}

function checkFile(file, root, violations) {
  const text = readFileSync(file, "utf8");
  const rel = relative(root, file);
  const name = basename(file);
  const isCss = file.endsWith(".css");
  const add = (rule, severity, line, issue, extra = {}) => violations.push({ rule, severity, file: rel, line, issue, fix: FIX[rule], ...extra });
  if (name === OWNER.tokens) return checkTokens(text, rel, add);

  const lines = codeLines(text, isCss);
  const hasFocusVisible = /:focus-visible|focus-visible:/.test(text);
  lines.forEach((code, idx) => {
    const line = idx + 1;
    if (name !== OWNER.announcer && /aria-live|role\s*=\s*\{?\s*["'](status|alert|log)["']/.test(code)) add("VA-1", "error", line, "live region outside the Status_Announcer");
    if (name !== OWNER.keys && /addEventListener\(\s*["'`]key(down|up|press)["'`]/.test(code)) add("VA-2", "error", line, "global key listener outside the push-to-talk controller");
    if (name !== OWNER.speech && /\b(speechSynthesis|SpeechSynthesisUtterance)\b/.test(code)) add("VA-3", "error", line, "speech output outside the speech module");
    const tab = code.match(/tabIndex\s*=\s*\{?\s*["']?(\d+)/);
    if (tab && Number(tab[1]) > 0) add("VA-4", "error", line, `tabIndex ${tab[1]} changes the reading order`);
    // "outline: 0" or "outline: none" only; "outline: 0.2rem solid" keeps the outline and must not match.
    if (/outline\s*:\s*(none|0)\s*(;|!|\}|$)|\boutline-none\b/.test(code) && !hasFocusVisible) add("VA-5", "warning", line, "outline removed and no :focus-visible style in this file");
    if (/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|\brgba?\(/.test(code)) add("VA-6", "warning", line, "colour literal outside tokens.css");
  });
  return 0;
}

function main() {
  const root = process.cwd();
  const paths = process.argv.slice(2);
  if (paths.length === 0) paths.push("src");
  const files = [];
  try {
    for (const p of paths) listFiles(p, files);
  } catch (err) {
    process.stderr.write(`voice-a11y-review: cannot read ${err.path ?? "input"}: ${err.code ?? err.message}\n`);
    process.exit(2);
  }
  const violations = [];
  let contrastPairsChecked = 0;
  for (const f of files) contrastPairsChecked += checkFile(f, root, violations);
  const errorCount = violations.filter((v) => v.severity === "error").length;
  const warningCount = violations.length - errorCount;
  const report = { metadata: { paths, timestamp: new Date().toISOString(), filesScanned: files.length, errorCount, warningCount, contrastPairsChecked }, violations };
  process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  process.stderr.write(`voice-a11y-review: ${files.length} files, ${contrastPairsChecked} contrast pairs, ${errorCount} errors, ${warningCount} warnings\n`);
  for (const v of violations) process.stderr.write(`  ${v.file}:${v.line} ${v.rule} ${v.issue}\n`);
  process.exit(errorCount > 0 ? 1 : 0);
}

main();
