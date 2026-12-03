---
name: "rules-review"
description: "Checks a hackathon submission against quoted lines of the official rules in scratchpad/hard-rules.md: open source licence, the /.kiro directory, README, and whether the write-up answers each Kiro feature question; then lists review-only rules for the video, bonus prizes and third-party material. Use before submitting, after editing the write-up or video script, and before recording the video."
license: "MIT"
metadata:
  author: "phenomleads"
  version: "1.0.0"
---

# Hackathon rules review

## Overview

`scratchpad/hard-rules.md` is the only source of truth. Every finding quotes the rule's exact words and line number; a rule is never paraphrased into a new requirement. The script finds each rule's line by an anchor phrase in that file, so the line numbers it reports stay true if the file changes. If an anchor is missing, the script stops with exit code 2 instead of guessing.

Run the script:

```bash
mise exec node@24 -- node .kiro/powers/hackathon-rules/skills/rules-review/scripts/check.mjs
# optional: <repo root> <write-up path>; defaults: . and .kiro/questionnaire/submission.md
```

## Scripted rules

### RULES-1 Open source licence file (error)

**Rule (line found by anchor "open source by including an open source license file"):** the repository "must be public and open source by including an open source license file."

**Check:** a `LICENSE` (or `LICENSE.md`, `LICENSE.txt`, `COPYING`) file at the root naming a known open source licence (MIT, Apache 2.0, BSD, GPL, LGPL, MPL, ISC).

**Canonical fix text:** `Add an open source LICENSE file at the repository root`

### RULES-2 /.kiro directory present and not ignored (error)

**Rule (anchor "Your repo must contain the /.kiro directory"):** "Do NOT add the /.kiro directory or sub-folders to your .gitignore, as this could disqualify your submission."

**Check:** `.kiro/` exists at the root, and `git check-ignore` ignores none of `.kiro`, `.kiro/specs`, `.kiro/hooks`, `.kiro/steering`, `.kiro/agents`, `.kiro/powers`.

**Canonical fix text:** `Remove the .kiro entry from .gitignore and keep .kiro/ at the repository root`

### RULES-3 Kiro usage visible in /.kiro (warning)

**Rule (same line):** "to show usage of Kiro such as specs, hooks, and steering."

**Check:** `.kiro/specs`, `.kiro/hooks` and `.kiro/steering` each contain at least one file. A warning, because the rule says "such as".

**Canonical fix text:** `Keep the specs, hooks and steering files in .kiro/`

### RULES-4 Instructions in the repository (warning)

**Rule (anchor "all necessary source code, assets, and instructions"):** the repository "must contain all necessary source code, assets, and instructions required for the project to be functional."

**Check:** a root `README.md` exists. Whether its instructions are enough is review-only (RULES-R1).

**Canonical fix text:** `Add a README.md with how to open and use the project`

### RULES-5 Write-up answers each Kiro question (warning)

**Rule (anchor "Provide a write up on how Kiro was used"):** "Judges must understand how effectively you used Kiro to develop your project."

**Check:** the write-up file exists and mentions each topic from the rule's list: Kiro IDE/CLI/Web/Crew, custom agents, agent hooks, spec-driven development, steering, MCP, property-based testing, powers. Each topic reports the line of its own question in the rules.

**Canonical fix text:** `Add a section that answers this Kiro question in the write-up`

## Review-only rules (no script; the rules-auditor agent checks these)

| Id | Rule (find the line in hard-rules.md) | How to check |
|---|---|---|
| RULES-R1 | "all necessary source code, assets, and instructions required for the project to be functional" | Read README.md; the live URL plus Devpost credentials covers judge testing ("add any necessary login credentials and instructions within the Devpost Submission Form") |
| RULES-R2 | Video "should be less than three (3) minutes" and "should include footage that shows the Project functioning on the device for which it was built" | Add up the timed sections of the video script; check it says the footage is the app running |
| RULES-R3 | Video "must not include third party trademarks, or copyrighted music or other material unless the Entrant has permission" | List every brand, logo, product, song and on-screen app name in the script and in screens it shows |
| RULES-R4 | "Identify which category and bonus category you are submitting into" and each bonus prize's own lines | Each named bonus has what its lines ask for (startup founder, LinkedIn and website; blog mention of the hackathon; post starting with the hashtag) |
| RULES-R5 | "must disclose any other pre-existing code or work incorporated into the Project" | Ask the user; only code or work from before the submission period needs disclosing |
| RULES-R6 | "If a Project integrates any third-party SDK, APIs and/or data, Entrant must be authorized to use them" | Every dataset, model and picture source named in the write-up has its licence recorded and any required attribution shown in the app |
| RULES-R7 | Each claim in the write-up | The file, number or feature it names exists in the repo and matches the code |

## Report

Stdout: JSON report (`references/report-schema.json`). Stderr: summary. Exit 0 = no errors, 1 = errors, 2 = usage error or a rule anchor not found in hard-rules.md.

## Best practices

- Quote the rule; never restate it as a stricter requirement.
- When a rule is unclear, say "cannot verify" and list it as a question for the user. The rules allow a written request for clarification.
- The script cannot judge content. Run the rules-auditor agent for the review-only rules before recording the video and before submitting.
