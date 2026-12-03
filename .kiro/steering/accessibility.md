---
inclusion: fileMatch
fileMatchPattern: ["src/client/**/*.tsx", "src/client/**/*.css", "src/client/**/push-to-talk*.ts", "src/client/**/speech*.ts", "index.html"]
---

# Accessibility rules (loaded for UI files)

- Rules with ids, severities and fix texts: vm-voice-a11y power, skill `voice-a11y-review` (#[[file:.kiro/powers/vm-voice-a11y/skills/voice-a11y-review/SKILL.md]]). `pnpm run verify` runs its script and oxlint's jsx-a11y rules.
- While F is held or the store assistant speaks, nothing is sent to the screen reader; after each reply, exactly one status line (Requirement 12.5, 12.6).
- Every state is shown by text or shape as well as colour. Colours only from `src/client/styles/tokens.css`, each pair declared with a `contrast:` comment.
- Use plain words a senior understands for every label and error, with a next step.
- Before a checkpoint, the user runs the `a11y-reviewer` agent; the script cannot hear, so a real VoiceOver run is still needed.
