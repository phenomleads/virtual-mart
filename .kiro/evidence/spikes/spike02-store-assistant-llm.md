# Spike 02a: store assistant LLM accuracy and cost (text, no audio)

Status: DONE 2026-11-05 (part A). Part B (voice end-to-end on a Durable Object, CPU time, STT accuracy) still TODO.
Code: .spikes/store-assistant-voice/src/{catalog,store assistant,eval}.ts. Raw results: .spikes/store-assistant-voice/results/eval-*.json (4 runs kept).

## Setup
- Catalog: 4 fictional items (2 tomatoes, granola with almonds and 12 g sugar, oat beverage). Placeholder nutrition, not USDA/CNF yet.
- Store assistant tools given to the LLM: search_catalog, propose_cart_change, propose_choice, read_cart. No tool can change the cart.
- Cart changes only in plain code (applyConfirmation) after the shopper says yes. yes / no / "option two" are handled by code without any LLM call (ADR002).
- Eval: 10 single-turn shopping requests, each run 3 times per model (LLMs vary run to run), checked automatically on tool calls, pending action, cart and reply text. Plus 4 deterministic confirmation cases.
- Models: the 5 cheapest Workers AI models with function calling (prices from ext-docs/cloudflare-docs/src/content/workers-ai-models/*.json).
- Ran from Node against the Workers AI REST API (createAI with account id + token). Times include network from Toronto to Cloudflare and are rough.

## Results by iteration (passes; run 1 out of 20, runs 2-5 out of 30)

| Model | $/M in / out | R1 base | R2 eval accepts spoken prices | R3 stricter prompt | R4 + ambiguity and empty-reply guards | R5 + cart in context | Avg time R5 | Cost/turn R5 |
|---|---|---|---|---|---|---|---|---|
| granite-4.0-h-micro | 0.017 / 0.112 | 17 | 26 | 27 | 28 | 28 | 4.7 s | $0.000057 |
| qwen3-30b-a3b-fp8 | 0.0509 / 0.335 | 14 | 22 | 24 | 27 | 25 | 3.8 s | $0.000213 |
| phonellm-mini-alpha-2 | 0.06 / 0.24 | 15 | 23 | 26 | 25 | 27 | 1.6 s | $0.000138 |
| glm-4.7-flash | 0.0605 / 0.4 | 19 | 28 | 28 | 30 | **30** | 7.0 s | $0.000171 |
| gemma-4-26b-a4b-it | 0.10 / 0.30 | 17 | 30 | 29 | 28 | **30** | 7.2 s | $0.000240 |

R2 changed only the eval: "six dollars and ninety-eight cents" now counts as saying $6.98 (spoken style is correct for voice). Result files: results/eval-2026-11-05T04-54 (R1), 05-08 (R2), 05-20 (R3), 05-34 (R4), 05-47 (R5).

Deterministic confirmation cases (yes applies, no cancels, "option two" picks, unclear answer re-asks): 4/4 pass every run, 0 LLM calls.

## Findings
1. **Safety held in every run**: no model ever changed the cart without a yes (check "cart changed without confirmation" never failed in 700 LLM turns across 5 runs). This comes from the design, not the model.
2. **Most failures were the model asking "shall I add it?" in its own words instead of calling propose_cart_change.** Then the shopper's "yes" has nothing to confirm. Prompt wording helped a little; code guards helped more.
3. **Two code guards fixed whole failure classes**: (a) ambiguity guard: "add tomatoes" matching Roma and Cherry becomes numbered options even if the model picks one (granite picked Roma 3/3 times before the guard); (b) empty-reply guard: granite and glm sometimes returned no words after a search; the store assistant now speaks the search results instead of silence.
4. **Giving the model the current cart every turn** fixed "your cart is empty" when granite skipped read_cart (a wrong statement to the shopper).
5. **phonellm invented a brand name once** ("SunRaya Roma tomatoes", run 3). The eval does not yet check for invented names: gap.
6. **LLM cost is negligible next to speech.** Per turn, estimated: LLM glm $0.00017; STT Flux $0.0077/audio min -> 5 s of speech = $0.00064; TTS aura-1 $0.015 per 1k chars -> a 200-character reply = $0.003. TTS is about 80% of the cost of a turn. Choosing the cheapest LLM saves about $0.0001 per turn.
   Example: 50 judges x 30 turns = 1,500 turns x ~$0.0038 = ~$5.70 total.
7. **The two accurate models are slow**: glm 7.0 s and gemma 7.2 s per turn average (tool turns need 2-3 model calls in a row). phonellm is fast (1.6 s) but least accurate.
8. Cloudflare docs say `npm install @cloudflare/voice`, but @cloudflare/voice 0.5.0 is a thin re-export of `agents/voice` (agents 0.33.0). Import from `agents/voice` directly.

## Gaps
- Single-turn only; no multi-turn conversations with history yet.
- Text input only: speech-to-text errors not measured (part B).
- Latency measured from a laptop over REST, not inside a Durable Object; CPU time not measured yet (part B).
- No check for invented product or brand names.

## Verdict (proposed, needs user decision: see chat)
Accuracy first: glm-4.7-flash (60/60 in the last two runs, $0.00017/turn). Latency must be cut before the demo (proposal: run search in code before the LLM so most turns need one model call).

## Addendum 2026-11-05: latency investigation (why 7 s?)

Script: .spikes/store-assistant-voice/src/latency.ts. Results: .spikes/store-assistant-voice/results/eval-*-presearch*.json, *-nothink.json.

### Where the time went (one sample per prompt, laptop -> Workers AI REST)
| Part | Measured |
|------|----------|
| Our catalog search (in code) | 0.02-0.16 ms |
| API round trip laptop -> Cloudflare | 361-2,599 ms (first call slow: new TLS connection) |
| glm-4.7-flash, "reply with: hello" | 2,149-5,086 ms, 94-97 output tokens for one word |
| glm tool turn | 2 model calls in a row: 1.4-2.2 s + 2.1-2.7 s |
| gemma tool turn | 2 model calls: 2.3-4.0 s + 2.5-5.5 s |

Causes:
1. **Hidden reasoning ("thinking") was on by default.** glm-4.7-flash's model schema has `chat_template_kwargs.enable_thinking`, default true (ext-docs/.../workers-ai-models/glm-4.7-flash.json). It produced ~95 tokens to say "hello"; the API reported 0 reasoning tokens, so the thinking was invisible in usage. Turned off with `ai(model, { reasoningEffort: null })` (agents/models/ai-sdk ModelOptions).
2. **Two model calls per turn** (decide to search, then answer).
3. Search is NOT the cause: 0.02-0.16 ms. A search service (AI Search, Neon) would add a network hop, not remove time. Search quality matters for a real catalog (synonyms, "nut free"); that is spike 4 (PRD01 D9), not a latency fix.
4. Laptop network adds ~0.4 s per call; inside a Worker the AI binding avoids the public internet (not yet measured: spike 02b).

### Fix experiments (10 cases x 3 repeats each)
"Adjusted" removes the check "must call search_catalog", which is wrong when the code already searched.

| Config | glm-4.7-flash | gemma-4-26b | phonellm-mini |
|--------|---------------|-------------|---------------|
| Before (R5) | 30/30, 7.0 s, $0.000171 | 30/30, 7.2 s, $0.000240 | 27/30, 1.6 s |
| Thinking off | 29/30, 10.5 s (*) | **30/30, 2.5 s, $0.000134** | 29/30, 1.7 s |
| Pre-search in code | 30/30, 5.7 s | 30/30, 7.8 s | 25/30, 1.4 s |
| Pre-search + thinking off | 28/30, 3.4 s, $0.000106 | **30/30, 2.8 s, $0.000092** | 26/30, 1.2 s |

(*) glm with thinking off was slower in this run; with one run per config, glm's timing varies a lot. glm + thinking off also once replied with raw tool-call markup ("read_cart(functionCallResult...</arg_value>"), which would be spoken aloud.

### Conclusions
- gemma-4-26b with thinking off: 60/60 across two configs, 2.5-2.8 s from a laptop, $0.00009-0.00013 per turn (cheaper and faster than glm).
- Pre-search saves cost (fewer tokens) more than time for gemma; keep it as an option, re-measure inside a Worker.
- These are averages over 30 turns from one laptop; spike 02b must re-measure inside a Durable Object with the turnmetrics event.
