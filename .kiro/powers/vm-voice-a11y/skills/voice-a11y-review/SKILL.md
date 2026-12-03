---
name: "voice-a11y-review"
description: "Reviews a voice-first, keyboard-only web UI for screen reader and colour safety: one status announcer, push-to-talk keys in one controller, speech through one module, no positive tabindex, visible focus, token colours with checked contrast. Use when writing or reviewing .tsx/.css, before a checkpoint, or when asked why an accessibility check fired."
license: "MIT"
metadata:
  author: "phenomleads"
  version: "1.0.0"
---

# Voice-first accessibility review

## Overview

Virtual Mart is used by blind and low-vision seniors with a screen reader, by holding F (store assistant) or J (chat room). Two voices must never talk over each other: our speech and the screen reader. Requirement 12 says the Status_Announcer sends nothing while F is held or the assistant speaks, and exactly one status line after each reply. That is only enforceable if every announcement, key listener and spoken word goes through one module each. These rules make that structural, so a script can check it.

Run both checks:

```bash
mise exec node@24 -- node .kiro/powers/vm-voice-a11y/skills/voice-a11y-review/scripts/check.mjs src
mise exec node@24 -- pnpm run lint   # eslint-plugin-jsx-a11y: alt text, labels, click handlers on non-interactive elements
```

## Scripted rules

### VA-1 Live regions only in the Status_Announcer (error)

**Rule:** `aria-live`, `role="status"`, `role="alert"` and `role="log"` appear only in `StatusAnnouncer.tsx`. Any other live region would speak while F is held.

**Canonical fix text:** `Send the message through the Status_Announcer instead of adding a live region`

```tsx
// VIOLATION: chat log announces every join while the shopper is talking
<ul role="log">...</ul>
// VALID: plain list; the announcer decides what is spoken and when
<ul aria-label="Chat log">...</ul>
```

### VA-2 Global key listeners only in the push-to-talk controller (error)

**Rule:** `addEventListener("keydown" | "keyup" | "keypress")` appears only in `push-to-talk.ts`. One owner means "first key wins", the 250 ms hold and modifier rules (Requirement 5) cannot be bypassed. React `onKeyDown` on a focused widget (for example arrow keys in the cart list) is allowed.

**Canonical fix text:** `Handle the key in the push-to-talk controller or with onKeyDown on the focused widget`

### VA-3 Speech only through the speech module (error)

**Rule:** `speechSynthesis` and `SpeechSynthesisUtterance` appear only in `speech.ts`, so every spoken line passes the Speech_Rewriter and the announcer's quiet rules.

**Canonical fix text:** `Speak through the speech module so the rewriter and quiet rules apply`

### VA-4 No positive tabindex (error)

**Rule:** `tabIndex` is `0` or `-1` only. Positive values break the reading order.

**Canonical fix text:** `Use tabIndex 0 or -1 and order elements in the DOM`

### VA-5 Focus stays visible (warning)

**Rule:** A CSS rule that sets `outline: none` or `outline: 0` must also set a `:focus-visible` style in the same file.

**Canonical fix text:** `Keep a visible focus style (:focus-visible) when removing the default outline`

### VA-6 Colours come from tokens with checked contrast (error / warning)

**Rule:** Colour literals (`#rgb`, `#rrggbb`, `rgb(`) appear only in `tokens.css` (warning elsewhere). In `tokens.css`, every text or control pair is declared with a comment and must meet WCAG 2.1 AA:

```css
:root {
  --text: #1a1a1a;
  --surface: #ffffff;
  --focus: #0050b3;
  /* contrast: --text on --surface body */     /* body text, needs 4.5:1 (warns below 7:1 AAA) */
  /* contrast: --text on --surface */          /* normal text, needs 4.5:1 */
  /* contrast: --focus on --surface ui */      /* non-text (1.4.11) or large text, needs 3:1 */
}
```

A pair below its AA threshold (4.5:1 for text/body, 3:1 for `ui`/`large`), or naming an unknown token, is an error. A pair marked `body` that meets 4.5:1 but is below 7:1 (WCAG 2.1 AAA) is reported as a warning.

**Canonical fix text:** `Pick token colours that reach 4.5:1 (text) or 3:1 (large text, controls)`

Contrast uses the WCAG relative-luminance formula: channel `c/12.92` if `c <= 0.03928`, else `((c+0.055)/1.055)^2.4`; `L = 0.2126R + 0.7152G + 0.0722B`; ratio `(Lmax+0.05)/(Lmin+0.05)`.

## Review-only rules (no script; the a11y-reviewer agent checks these)

| Id | Rule | How to check |
|---|---|---|
| VA-R1 | Every state (stage, check result, error, cart change) shown by text or shape as well as colour (Req 12.3) | Read the component; turn colours off mentally |
| VA-R2 | Nothing announced while F is held or the assistant speaks; exactly one status line after a reply (Req 12.5, 12.6) | Read StatusAnnouncer and its callers; Property test if present |
| VA-R3 | Push-to-talk ignores key repeat and Ctrl/Alt/Cmd combinations (Req 5) | Read push-to-talk.ts; Property 6 test |
| VA-R4 | On page change, focus moves to the page's `h1` | Read the route component |
| VA-R5 | Every control has an accessible name in plain words a senior understands | Read labels aloud |
| VA-R6 | Motion respects `prefers-reduced-motion` | Search CSS for animation/transition |

## Report

Stdout: JSON report (`references/report-schema.json`). Stderr: summary. Exit 0 = no errors, 1 = errors, 2 = usage or read error.

## Best practices

- Never silence a rule by renaming a file to the allowed name. If a rule is wrong, change this skill and the script together and record why in .kiro/evidence.
- The script cannot hear. Each checkpoint still needs one real VoiceOver run on macOS (task 11.3).
