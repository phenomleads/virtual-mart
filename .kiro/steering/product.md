# Product (always included)

- Virtual Mart: a voice-first grocery store for seniors and people with disabilities (blind, low vision, limited hand use). Name is always "Virtual Mart", never "virtual store".
- Users in Canada and the USA, emphasis on Ontario and California. Desktop Chrome on Windows or macOS only. Screen readers: VoiceOver (macOS), NVDA (Windows).
- Two voices: hold F to talk to the store assistant (never "clerk"); hold J to talk in the chat room (never "friends").
- The store assistant only proposes; code applies every cart change after the shopper says yes (ADR002).
- Accessibility is a product requirement, not polish: keyboard-only operation, screen-reader support, colour choices safe for colour-sensitive users.
- Priorities: accuracy > cost > latency. No bill shocks.
- Competition rules: scratchpad/hard-rules.md is the source of truth. Quote it when making any claim about rules; never paraphrase into new requirements. Run `/rules-check` before submission work.
- Decisions live in .kiro/prd/prdNN.md. Keep PRDs, ADRs, specs, steering and .kiro/evidence in sync with code in the same step.
- Ask the user before any architecture, vendor or scope decision; offer 2-3 options with pros and cons.
- Kiro artifacts (agents, powers, hooks) use vendor-neutral names (for example "cost-auditor").
