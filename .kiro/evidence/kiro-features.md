# How Virtual Mart used Kiro

Sources: this project's specs, PRD01 (D60, D68, D94-D96), PRD03, the evidence log, and the runs in this session. Nothing here comes from memory of other projects.

## 1. What the rules ask us to show

| Rule line (scratchpad/hard-rules.md) | What it asks | Where we stand |
|---|---|---|
| 72 | "build a working software application using Kiro … Insufficient use of Kiro will result in disqualification" | Covered: every feature below was used on the live app |
| 102 | "/.kiro directory … to show usage of Kiro such as specs, hooks, and steering" | `.kiro/` has specs, hooks, steering, agents, powers. The hook files are committed (17 files under `.kiro/hooks/`: 6 hooks and 11 scripts), and `.kiro/` is not in `.gitignore` |
| 110 | "Judges must understand how effectively you used Kiro … Show us your next-level understanding" | This document is the base for the write-up |
| 111 | "Kiro IDE, CLI, Web, Crew? How did they differ" | **Gap:** only the IDE has been used. CLI, Web and Crew were not tried |
| 112 | Custom agents | Section 5 |
| 113 | Agent hooks | Section 4 |
| 114 | Spec-driven development, compared with vibe coding | Section 2 |
| 115 | Steering | Section 3 |
| 116 | MCP | Section 6 |
| 117 | Property-based testing | Section 8 |
| 118 | Kiro powers, third-party tooling | Section 7 |

## 2. Specs

| Item | What we did | How it made the job easier |
|---|---|---|
| Phase 1 spec (`.kiro/specs/phase1-core-engine/`) | Requirements first: 17 requirements in EARS form. 34 open questions, each with a real example, options and a recommendation, all answered by the user. Then the design: architecture, data models, a caps table and 9 correctness properties. Then tasks traced to requirement numbers | Every decision was written down once, so later changes could point to the line they changed |
| Analyze Requirements | Kiro's cross-requirement check found 9 gaps, for example two shoppers joining the room at the same moment, an allergy change during a turn, and the server cap racing the browser cap. The user answered all 9, and 7 became new criteria | Each gap later became a test, for example the Registry test with 8 shoppers joining at once |
| Phase 2 spec (`.kiro/specs/phase2-gamified-2d-store/`) | Requirements, design and tasks for the 2D store | The store, checkout and room work was built task by task, with each task ticked with its deploy id |
| Phase 3 spec (`.kiro/specs/phase3-addons/`) | Requirements, design and tasks 1-10 for the add-ons: Ontario and California area table, public and private rooms with the 10 km map, light and dark mode on every page, 30 products and 12 coupons, microphone selector, permission listener, Setup h1 focus and a clean login console. Changes made while building are recorded as Addendum A items A1-A9 and task 11; the e2e-checklist was rewritten to match | The spec was reconciled with the built code by pointing each superseded line to its Addendum A item, so the original requirement and the reason for the change stay side by side |
| Addendums instead of new specs (user's choice) | Addendum A, items 1-29: neighborhood rooms, dashboard, one tab per name, shared room log, allergies always current, top bar. Tasks 10.1-10.9 | One spec stays the single source; the reasons for each change sit next to the original requirement |
| Caps table (phase 1 design) | Every timer, alarm and keep-awake path, with its browser cap, server cap and what clears it | cost-auditor checks code against this table (section 5) |
| E2E checklist per phase | What the user tests by hand, rewritten when features change | The user's test runs (run 1 on 11-08) map straight back to spec items |
| Spec compared with vibe coding | The spikes were vibe coded: spike 02b needed 4 attempts to get the microphone working, with the wrong cause found each time. Spec tasks were built against written criteria and online tests | Gap: no counted comparison yet (rework per task) |

## 3. Steering

| File | Mode | What it does for us | Example of it working |
|---|---|---|---|
| `product.md` | always | Product name, two voices (F and J), American English, accuracy > cost > latency, ask before decisions | Wording like "store assistant" (never "clerk") and "Block party" stays consistent across code, speech and docs |
| `tech.md` | always | Pinned stack, test setup, `pnpm run verify`, secrets only in `.env` files, never `.dev.vars` | New code used Vitest's two projects and the right secret pattern without being told |
| `structure.md` | always | Folder layout, one owner per concern (announcer, keys, speech, timers), generated files never edited by hand | The dashboard got its own announcer through the one StatusAnnouncer; the write guard now enforces the generated-file rule |
| `accessibility.md` | fileMatch (UI files) | Pulls in the vm-voice-a11y rules only when UI files are edited | Loaded while the dashboard was written, so the new color pairs were declared in `tokens.css` |
| `cost-rules.md` | fileMatch (server, timer, call code) | Pulls in the cost-guard rules for server and timer code | Every new timer (room clock, room-end alarm, dashboard clock) was written with a `cost-cap:` comment |
| `voice.md` | fileMatch (store assistant code: `shopper-agent*`, `src/server/assistant/**`, `conversation*`, `speech*`, `cart*`, push-to-talk) | Pulls in ADR002 (the model proposes, code confirms) | The allergy fix kept to it: code works out the new list and saves it only after a yes. The final review found its old `src/server/turn*` patterns matched no file (the code is in `src/server/assistant/`), so it had loaded only for `shopper-agent.ts`; fixed |
| `rules-check.md` | manual (`/rules-check`) | Includes the full rules file and the hackathon-rules skill | Used before submission work; rules-auditor does the same check as an agent, through the same power |

Strategy that made the biggest difference: rules live in the powers, and steering points to them with `#[[file:]]`. Each rule has one source, and it loads only for the files it applies to, which keeps the context smaller.

## 4. Agent hooks

All of them run shell commands only (no model, no credits), block hard and never ask for confirmation. Tests: `.kiro/hooks/scripts/test-hooks.sh`, 63 cases, all passing ("hook tests: 63 passed, 0 failed"). A final review against the Kiro hook schema found every `timeout` inside `action`, where Kiro ignores it, so the deploy gate ran with the 60 s default instead of 180 s. All six now set `timeout` on the hook itself, the place the IDE's own hook editor writes it.

| Hook | Trigger | What it blocks or does | The real problem behind it |
|---|---|---|---|
| safety-guard | Before every shell command | File deletes; destructive git; `git commit` and `git push` (the user does those); `git add -A`; staging `.spikes/`, `.env` files or `mcp.json`; formatters run without file paths; printing secrets; `/tmp` files; changes to the system Node | `.spikes/` holds the test site password. An empty path once made a formatter rewrite 271 files. The user's rules: never delete, the user commits |
| write-guard | Before every file write or delete | Deletes; writes to `.dev.vars`, `.env`, `.git/`, outside the project; hand edits to `worker-configuration.d.ts` and `routeTree.gen.ts` | `.dev.vars` makes Cloudflare ignore every `.env` file. Generated files are overwritten by tools |
| deploy-gate-pre | Before `wrangler deploy` | Runs both power checks and the type check; blocks the deploy with the findings if any fails | A plain `wrangler deploy` skips the checks in `pnpm run deploy`. Tested: it blocked a deploy on the known-bad sample files |
| deploy-gate-post | After `wrangler deploy` | Checks that the live site serves the new build, and reminds the agent to run cost-auditor's after-deploy check | An older build went live by mistake twice on 11-06 |
| standing-rules | Post Compaction (`PostCompact`; the IDE compacts long chats automatically) | Puts the user's standing rules back into the agent's context | This conversation was summarized; rules like "never delete" and "Toronto time" survive only if the summary kept them |
| observability-read-only | Before the observability MCP runs code | Allows only reads (GET, and POST to the analytics and logs query endpoints) | One account token could do far more than read; the hook limits it whatever the token allows |

What the hook tests themselves caught: on 11-06, `git push -f` got through, and `root/../other` escaped the inside-project check. On 11-09, a pattern bug made the guard block `git status` and `pnpm run lint`, and `git checkout -- file` was not blocked. All four were fixed before the hooks were turned on.

## 5. Custom agents

| Agent | Tools | Job | What its first run found |
|---|---|---|---|
| cost-auditor | read, shell (its power script and git only), observability MCP; cannot write files | Before a deploy: checks every `cost-cap:` is enforced and cleared on every exit path. After a deploy: reads server awake time, voice minutes, model usage and logs | 5 problems the cost script passed (section 9). After the deploy: 37 s awake in total during the tests, nothing awake afterwards, both voice sessions ended |
| a11y-reviewer | read, shell (its power script and lint only), Chrome DevTools MCP, Playwright MCP; may write only to `.spike-out/` | Code review of the rules a script cannot check, then a keyboard-only walk of the live site | 13 problems that the a11y script, the lint and the axe scan (0 violations) all missed. 12 fixed and re-checked live; the last one (Setup focus, with the login 401) was fixed in phase 3 (section 9) |
| rules-auditor | read, the hackathon-rules script and git read-only commands; cannot write files; loads the `rules-review` skill | Checks the submission files and repo against quoted rule lines | At its first run: the write-up and video script were empty; `main` had only LICENSE and README; GitHub returned "not found" (repo private); the new hooks were untracked. Plus 6 questions for the user. Since then, `.kiro/questionnaire/submission.md`, `.kiro/questionnaire/video.md` and the root `README.md` were written from these findings, and the hooks were committed. Dogfooding: its repeated checks became the hackathon-rules power, and its final run on the write-up found stale counts (fast-check properties, Setup pictures, eval cases) and the `voice.md` pattern pointing at the wrong folder |
| Built-in context-gatherer (sub-agent) | Read-only exploration | Traced the allergy bug through the code | 3 root causes (section 9) |

Each agent is read-only and loads its power's skill, so the rules live in one place and the agent cannot "fix" things on its own.

## 6. MCP

| Server | Where it is set up | What it did | Limits |
|---|---|---|---|
| Chrome DevTools MCP (chrome-devtools-mcp 1.12.0) | Workspace `mcp.json` and inside a11y-reviewer | 11-07: Lighthouse accessibility 100 on login and setup; keyboard-only sign-in and setup; read the accessibility tree and console. 11-09: a11y-reviewer's walk of login, dashboard and setup, including a script on each page to find text larger than its box | Its Chrome records silence from the fake microphone, so it cannot pass setup. While it runs, VoiceOver goes silent in Chrome on this Mac only (D68); the user turns it off before VoiceOver tests. Config uses repo-relative paths only (profile in `.spike-out/devtools-profile`; the unused fake-audio file argument was removed), checked on the running server on 11-30 |
| Playwright MCP (@playwright/mcp 0.0.84) | Inside a11y-reviewer, config in `.kiro/mcp/` | Backup browser that does record the fake microphone, so the agent passed setup and walked the store and checkout by keyboard | Tools that run arbitrary code are excluded |
| Observability MCP (the platform's own remote server) | Inside cost-auditor only | Read Durable Object awake time by minute and object, voice-chat sessions and minutes. Same numbers as our older script for the same window | Read-only, limited further by the observability-read-only hook |

### How the browser automation took testing off the user

| Check | How it runs | What the user no longer does by hand |
|---|---|---|
| Keyboard walk of every page (focus, names, tabs, page bar, cart lines) | a11y-reviewer, through the DevTools and Playwright MCPs, on the live site | Tabbing through every screen after each UI change. It found focus lost after Back to the store, Coupons, Next on the last page and removing a cart line |
| Cut-off text | a11y-reviewer runs a measuring script on each page | Looking at every card and box. The user found the cut-off card by eye; now it is measured |
| Console errors | Both MCPs read the console | Opening DevTools on each page. It found a 401 from `/api/session` on the login page |
| Accessibility audit | Lighthouse (DevTools MCP) and the axe scan script on 8 screens | Running audits by hand |
| Store screen (search, cart, coupons, pages, microphone buttons, spoken cues, J outside a room) | `scripts/e2e/store-ui.mjs`, Playwright with real Chrome and a fake microphone, 18 checks | Most of checklist sections A and B |
| Two shoppers in one room (shares, members' orders, live transcription to the shared log, one tab per name) | `scripts/e2e/checkout.mjs`, two browser sessions, 19 checks | Needing two laptops and two people for most of section D |
| Store assistant behavior (14 cases, including allergies) | `scripts/e2e/eval.mjs` over the real socket | Speaking each test request |
| Room limits, server cap at the room's end, idle tabs | `room-limits.mjs`, `room-shutdown.mjs nocaps`, `idle-chrome.mjs` | Waiting an hour next to an open tab |

Two facts to state plainly in the write-up. First, the scripts in the lower rows use Playwright directly, not through MCP; the MCPs are what let the agent explore and judge (where did focus go, is this text cut off), which a script only does if someone wrote that exact check. Second, what still needs a human: listening with VoiceOver and NVDA, real voices on two laptops, and judging how the speech sounds.

## 7. Kiro powers (our own; no third-party powers, user decision)

| Power | Contents | Where it runs | What it caught or enforced |
|---|---|---|---|
| cost-guard | Skill `cost-check`: rules COST-1 to 6 (no `setInterval`, no self-rescheduling alarms, timers only through the timer registry, every keep-awake call needs a `cost-cap:` naming its cap, no infinite loops, hibernating sockets). Skill `post-deploy-check`. Report schema; script with exit codes | `pnpm run verify`, the deploy gate, cost-auditor | On spike code: 16 findings, including a `setInterval` that could keep a server awake. Every new timer needed a cap before verify passed |
| vm-voice-a11y | Skill `voice-a11y-review`: VA-1 to 6 (one live region, one key owner, one speech module, no positive tabindex, visible focus, color pairs from tokens with contrast checked), plus review-only rules VA-R1 to 6 | `pnpm run verify`, the deploy gate, a11y-reviewer | On spike code: 12 findings. The dashboard got 5 new color pairs, each checked (43 in total at the end of phase 2). Phase 3 light and dark mode brought it to 98 pairs across both themes, and body-text pairs below 7:1 (WCAG AAA) are reported as warnings. It kept a second live region out of the dashboard |
| hackathon-rules | Skill `rules-review`: RULES-1 to 5 (open source licence file, `.kiro/` present and not ignored by git, specs/hooks/steering present, README, a write-up section for each Kiro question in rule lines 111-118), plus review-only rules RULES-R1 to 7 (instructions, video length and footage, trademarks and music, bonus prize lines, pre-existing work, third-party data, each write-up claim). The script finds each rule line in `scratchpad/hard-rules.md` by an anchor phrase and quotes it; a missing anchor stops it with exit code 2 | rules-auditor, `/rules-check` steering, before submission | Built from the rules-auditor's repeated checks (dogfooding). Test repo with no open source licence and `.kiro/hooks` ignored: 2 errors and 7 warnings with the right rule lines; this repo: 0 errors, 0 warnings |

All three are imported into Kiro IDE with **Add Custom Power → Import power from a folder**; `.kiro/powers/` holds their source. Kiro loads powers only from `~/.kiro/powers/`, not from the project folder, which a final review against the Kiro docs pointed out. Each power was tested before use: cost-guard found all 11 planted problems and 0 on clean files; vm-voice-a11y found 7 errors and 3 warnings on planted files and did not flag the allowed `outline: 0.2rem`; hackathon-rules as above. On the real code: cost-guard 63 files and vm-voice-a11y 67 files, 0 errors each.

How powers made the job easier: each rule has an id, a severity and one fix text, shared by the script, the agent, the steering and the deploy gate. A finding reads the same everywhere, and a rule is changed in one place.

## 8. Property-based testing (fast-check)

Rule line 117: "Did PBT help catch any issues you might have missed with unit tests? What kind of requirements did you enable PBT for?"

### What kind of requirements we enabled PBT for

The rule we followed: a requirement gets a property when breaking it would hurt a shopper, cost money, or break trust, and when it says "for any" or "never". Each property is written in the spec's design, linked to its requirement, and run on every `pnpm run verify`. Kiro made all of them required spec tasks, not optional.

| Kind of requirement | Property | Requirement it checks | Test file |
|---|---|---|---|
| **Safety: the shopper is in control** | Phase 1 Property 1: the cart changes only when a change is waiting and the shopper said yes (3,000 runs over any state and any answer) | Phase 1 Req 8.10, 8.11; ADR002 | `src/shared/conversation.test.ts` |
| Safety | Phase 1 Property 3: the store assistant never shows or proposes a product or price that is not in the catalog, whatever the model outputs (300 runs with a scripted model inventing ids and names) | Phase 1 Req 9.7 | `src/server/assistant/turn.property.test.ts` |
| **Health: allergies** | Phase 1 Property 4: every proposal of a product with a saved allergen names every such allergen in a warning before the question | Phase 1 Req 17.4 | `src/shared/conversation.test.ts` |
| **Data integrity** | Phase 1 Property 2: after any sequence of changes, one line per product, 1-20 each, catalog products only, whole-cent total | Phase 1 Req 8.12 | `src/shared/cart.test.ts` |
| **Money** | Phase 2 Property 1: a coupon lowers the price by its amount, never below zero, only until it expires | Phase 2 Req 6 | `src/shared/pricing.test.ts` |
| Money | Phase 2 Property 2: delivery fee shares are whole cents, differ by at most one cent and add up exactly | Phase 2 Req 9.2; Addendum A item 5 | `src/shared/pricing.test.ts` |
| Money | Phase 2 Property 5: order total = items + delivery share + 13% HST, for any cart and group size | Phase 2 Req 8 | `src/shared/orders.test.ts` |
| Money and rooms | Rooms property: no room runs past its hour or holds more than 5 people, and each hour's orders pay exactly $10.00 between them (random enter, leave and checkout events, inside the Workers runtime); room status follows the clock and head count; an hour ends on a whole minute | Addendum A items 2-5, 11, 24 | `test/worker/room.test.ts`, `src/shared/rooms.test.ts` |
| **Cost: no bill shocks** | Phase 1 Property 8: after any timer operations, `clearAll` leaves nothing pending and nothing fires later | Phase 1 Req 15.3; PRD01 D37 | `src/shared/timers.test.ts` |
| **Privacy and security** | Phase 1 Property 9: for any two usernames, a cookie reads back only as its own name, a relabeled cookie is refused, and one shopper's cookie cannot open another's assistant (inside the Workers runtime) | Phase 1 Req 1.5 | `test/worker/sessions.property.test.ts` |
| **Accessibility and voice** | Phase 1 Property 6: F and J are never both active, and auto-repeat, typing and Ctrl/Alt/Cmd never open a hold | Phase 1 Req 5.10 | `src/client/push-to-talk/ptt-machine.test.ts` |
| Accessibility and voice | Phase 1 Property 7: for any J press and release sequence, the microphone ends in the J state and no two microphone calls overlap (the SDK rejects overlaps) | Phase 1 Req 10.8 | `src/client/room/mic-queue.test.ts` |
| Accessibility and voice | The screen reader announcer says nothing while F is held or the assistant speaks, for any sequence | Phase 1 Req 12.5 | `src/client/status/announcer-state.test.ts` |
| Accessibility and voice | Phase 1 Property 5: the speech rewriter never leaves "$" or "lb" in spoken text, and leaves plain text unchanged (2,000 runs) | Phase 1 Req 7.9 | `src/shared/speech-rewriter.test.ts` |
| Layout | Phase 2 Property 3: the 1920x1080 store screen fits any window and keeps 16:9 | Phase 2 Req 2 | `src/shared/stage-fit.test.ts` |
| Data integrity (phase 3) | Any spelling of a valid Canadian postal code or US ZIP (any case, spaces, dash, ZIP+4) gives one normalized code, normalizing again changes nothing, and any other string is refused (4 properties) | Phase 3 area codes | `src/shared/area-code.test.ts` |
| Rooms map (phase 3) | Distance is zero to itself and the same both ways, a point moved 10 km reads back as 10 km, and the N, E, S and W markers sit 10 ± 0.1 km from any Ontario or California center (2 properties) | Phase 3 10 km map | `src/shared/geo.test.ts` |
| Rooms (phase 3) | For random sequences of room operations inside the Workers runtime: public rooms keep 10 km apart, each shopper is in one place, at most 5 people, invite-only rooms stay closed to others, an invite never moves anyone, checkout locks the room, and each creator has at most 1 open private room | Phase 3 rooms; Addendum A items A1-A2 | `test/worker/rooms.property.test.ts` |
| Safety and voice (phase 3) | A bare "yes" with nothing waiting never changes the cart: with 0, 1 or 2+ recent products it does nothing, proposes adding 1, or offers a choice; "yes" with a product name or number is not bare. Any light or dark mode phrase (filler, punctuation, any case) maps to that theme, and shopping requests such as "dark chocolate" or "light cream" never do (4 properties) | Phase 3 bare yes, voice theme switch | `src/shared/conversation.test.ts` |
| Accessibility and voice (phase 3) | Property 6 now also generates the Command (Meta) key, and a held J is released as soon as Command is pressed on macOS | Phase 1 Req 5.10 | `src/client/push-to-talk/ptt-machine.test.ts` |

In total the code has 31 fast-check properties (`fc.assert` calls) across 17 test files, all run by `pnpm run verify`.

### Did PBT catch issues we would have missed with unit tests?

Yes, and we measured it. Each of these files also has hand-written example tests, so we checked what each kind of test catches. In a mutation study (2026-11-11, `.spikes/_tools/pbt-mutations.py`), we put one realistic bug into the code at a time, ran that module's tests, and restored the file. **The example tests caught none of the 7 bugs. The properties caught all 7**, and fast-check shrank each one to a tiny input that shows the bug.

| Bug put in on purpose | Example tests | Property | Shrunk counterexample (what fast-check printed) |
|---|---|---|---|
| The cart forgets the catalog check for "set quantity" (only "add" checks it) | passed | Property 2 failed | one change: set quantity 1 of `not-a-product` |
| Picking "option 1" adds the product at once, skipping the yes/no question | passed | Property 1 failed | a choice between Roma and Cherry tomatoes, answer "option 1": the cart changed without a yes |
| The allergy warning names only the first matching allergen | passed | Property 4 failed (after the fix below) | a product with peanuts and crustaceans, shopper allergic to both: only one was named |
| The delivery fee split rounds the base share instead of rounding down | passed (`shareFee(1000, 3)` still gives 334, 333, 333) | Phase 2 Property 2 failed | $181.10 split 3 ways: the shares no longer add up |
| The timer registry cancels timers on `clearAll` but forgets them | passed | Property 8 failed | one timer of 0 ms |
| The microphone queue starts each call at once instead of after the previous one | passed | Property 7 failed | one press and release while the SDK was still busy: two calls overlapped |
| A room counts as full only above 5 people, not at 5 | (no example test) | Room status property failed | an hour that just started, 5 people: the room still took a sixth |

Every one of these bugs is a likely slip, not a contrived break. For example, the fee bug passes the one example everyone writes (1000 split 3 ways) and only fails for other amounts. The cart bug passes "refuses unknown products" because that example uses "add".

### PBT also found a weak property of our own

The study showed that the first version of Property 4 could not catch the "only the first allergen" bug. The test catalog's products each have at most one allergen, so the property never generated a product with two matching allergens. It also checked for the allergen word anywhere after "Warning:". We changed it to generate any allergen list on the product and to look only inside the warning sentence; it now fails on that bug and still passes on the real code. This matters for blind shoppers: the real Honey Almond Granola has three allergens.

### Earlier: proving a property is strong enough (2026-11-07)

Property 3 was checked the same way when it was written: letting unknown product ids through made it fail after 9 runs, shrunk to a 2-step counterexample with an invented product ("caviar-gold"). A property that passes proves nothing until it has been seen to fail on a bad version of the code.

### What PBT did not catch, said plainly

During normal development, no property failed on a real bug in the app: the bugs found while building (for example the model claiming it added cheese, or the room clock showing "6:06" for 6:06:58) came from the live eval, online tests and the agents. PBT's value here is that the rules shoppers depend on (only after a yes, every allergen named, money adds up, nothing billed forever) are checked over thousands of inputs on every change, and we showed the checks are strong enough to fail.

## 9. Things we found only because of a Kiro feature

| Found by | What it found | Why nothing else had found it |
|---|---|---|
| cost-auditor | The 150 s call timer was not cleared when a socket closed mid-call, so the server stayed awake | The cost script only checks that the cap comment exists |
| cost-auditor | A Block party join that finished after the tab was hidden stayed connected and billed per minute | Same; the bug needed reading the order of awaits |
| cost-auditor | Dashboard timers ran while the tab was hidden and restarted with no end | Same |
| cost-auditor | Loading the room after a pause started the room timers again | Same |
| cost-auditor | Setup's microphone re-check had no maximum | Same |
| a11y-reviewer (Chrome DevTools and Playwright MCP) | Focus fell to the page after Back to the store, Coupons, Next on the last page and removing a cart line | Axe scans one page state at a time and does not follow focus |
| a11y-reviewer | Arrow keys between cart lines were never built, though required since phase 1 | No test asked for them |
| a11y-reviewer | The Talk panel could not be reached by keyboard; page changes were not announced; symbols ("right arrow") were read aloud; the store tab title still said "Step 2" | Lint and axe passed all of these |
| a11y-reviewer | Setup puts focus on its main button, not the h1; a 401 console error on the login page | Both fixed in phase 3 (F12): every page moves focus to its h1 (`usePageHeading`), and the login page no longer calls `/api/session` unless the `vm_signed_in` cookie is set |
| rules-auditor | The repo returns "not found" on GitHub; `main` holds no code; the write-up and video script were empty; the hooks were not committed | Nobody had checked the submission side. The write-up (`submission.md`), video script (`video.md`) and root `README.md` were then written from these findings |
| context-gatherer sub-agent | The allergy bug had 3 causes: old conversation lines, a save during a turn being overwritten, and the model being able to claim it saved allergies | The saved list was correct, so the bug looked impossible from the outside |
| Analyze Requirements (spec) | 9 gaps in phase 1, including concurrent room joins and an allergy change during a turn | They were between requirements, not inside one |
| Final review against the Kiro docs (introspect sub-agent, 11-30) | Our powers were not imported (Kiro loads powers only from `~/.kiro/powers/`); every hook `timeout` was inside `action` and ignored; `voice.md` matched no store assistant file; the MCP config used absolute paths and a gitignored audio file | Everything worked as scripts, so nothing failed; only checking the config against the docs showed it |
| rules-auditor final run (dogfooding, 11-30) | Stale counts in the write-up (fast-check properties, Setup pictures, eval cases) and the `voice.md` pattern | Numbers drift as code changes; the agent compares each claim with the code |
| Hook tests | 4 holes in the guards themselves (`git push -f`, `root/../other`, a pattern that blocked `git status`, `git checkout --` not blocked) | Tested before the hooks were turned on |
| Powers on spike code | 16 cost and 12 accessibility findings, including a `setInterval` | Spike code had no review |
| Chrome DevTools MCP | Running it silences VoiceOver in Chrome on this Mac (D68); its fake microphone records silence | Found the first time it ran next to a real screen reader test |
| Property 3 mutation check | The property fails within 9 runs when unknown ids get through | Without it, a passing property proves nothing about its strength |
| PBT mutation study (2026-11-11) | 7 realistic bugs that all the example tests passed; the properties caught all 7. It also showed Property 4 could not see a missing second allergen, so it was strengthened | Example tests check the cases someone thought of; the properties generate the rest |

## 10. Other Kiro features used

| Feature | Use |
|---|---|
| Memory | Repo and global memories for the user's working rules (never delete, user commits, files stay in the repo, evidence first) |
| Sub-agents | context-gatherer for the allergy trace; our three custom agents run as sub-agents |
| Chat context (#File, #Folder) | Pointed Kiro at the local Cloudflare docs, for example the MCP docs folder that gave the observability server's address |
