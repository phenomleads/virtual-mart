# Research 01: speech-to-speech (S2S) options and cost vs our pipeline

Date: 2026-11-05. Status: desk research; prices not yet confirmed by a spike unless marked OFFICIAL. Nova spike PENDING until a working MVP exists (PRD01 D26).

## Does Cloudflare have an S2S model?
- No S2S model on Workers AI. Searched every model file in ext-docs/cloudflare-docs/src/content/workers-ai-models (docs snapshot 2026-10-25): voice models are STT (Flux, Nova-3, Whisper), TTS (Aura-1, Aura-2, MeloTTS) and turn detection (smart-turn-v2).
- AI Gateway can proxy S2S providers over WebSocket: OpenAI Realtime, Google Gemini Live, ElevenLabs conversational, Cartesia (ext-docs/.../ai-gateway/usage/websockets-api/realtime-api.mdx). This adds logging and spend control but you still pay the provider.
- Amazon Nova Sonic is not in that AI Gateway list. It uses Bedrock's bidirectional stream (InvokeModelWithBidirectionalStream). Whether a Worker can hold that stream is UNKNOWN (needs a spike).

## Prices
| Option | Price | Source | Status |
|--------|-------|--------|--------|
| Amazon Nova 2.5 Sonic | $0.003 / 1k speech input tokens, $0.012 / 1k speech output tokens; text $0.00033 in / $0.00275 out per 1k | AWS Price List API, AmazonBedrock us-east-1, version 20261102165015 | OFFICIAL |
| Amazon Nova 2 Sonic | same as 2.5 | same | OFFICIAL |
| Nova Sonic speech tokens per second of audio | not found | - | UNKNOWN: needed to turn token prices into $/minute. A secondary source estimates ~$0.015/min (rywalker.com/research/aws-nova-2-sonic) |
| OpenAI gpt-realtime-2.1 | $32 / 1M audio in, $64 / 1M audio out (mini $10 / $20) | getstream.io/blog/speech-apis (Oct 2026) | SECONDARY |
| Google Gemini Live | $3 / 1M audio in, $12 / 1M audio out | getstream.io/blog/speech-apis | SECONDARY |
| xAI Grok Voice | $0.08 / min | getstream.io/blog/speech-apis | SECONDARY |
| AssemblyAI Voice Agent (pipeline) | $0.075 / min all-in | getstream.io/blog/speech-apis | SECONDARY |
| OpenAI GPT-Live | billed per second of open session, including silence and mute | developers.openai.com/api/docs/guides/voice-latency-cost | OFFICIAL (rate not shown on that page) |

### AWS Nova pricing page (pasted by user 2026-11-05, matches the Price List API above)
| Model | Use for us | Price per 1M tokens |
|-------|-----------|---------------------|
| Nova 2 Sonic / 2.5 Sonic (us-east-1) | Speech-to-speech | speech in $3.00, out $12.00; text in $0.33, out $2.75 |
| Nova 2 Omni (Preview), geo/in-region standard, us-east-2 | Audio in, text out: could replace STT + LLM, then our TTS | audio in $1.10, text in $0.30, text out $2.80 |
| Nova 2 Omni (Preview), global standard | same | audio in $1.00, text in $0.30, text out $2.50 |
| Nova Micro (geo standard) | Text LLM, compare with gemma | in $0.035, out $0.14 |
| Nova Lite (geo standard) | Text LLM | in $0.06, out $0.24 |
| Nova 2 Lite (geo standard) | Text LLM | in $0.33, out $2.75 |
Notes: "Preview" models may change; check whether preview terms allow a public demo before relying on Omni. Cache reads are 75% cheaper than on-demand input (page footnote).

## Accuracy comes first (user, 2026-11-05: accuracy > cost > latency)
S2S models answer with their own built-in LLM, which may be weaker at tool calls than the text model we chose. Any S2S option must pass the same eval as spike 02 (10 requests x 3 repeats, plus spoken versions) and match or beat the pipeline before cost or speed counts.

Latency claims (vendor-reported, not comparable): Nova 2.5 Sonic 1.08 s median time to first audio; OpenAI Realtime 0.39 s mean in Stream's own test (getstream.io).

## Our pipeline per turn (OFFICIAL Cloudflare list prices)
Example turn: shopper speaks 5 s, assistant replies with ~200 characters (~12 s of speech).
| Part | Price | Cost |
|------|-------|------|
| STT Flux | $0.0077 / audio min | $0.00064 |
| LLM gemma-4-26b, thinking off | measured | $0.00013 |
| TTS Aura-1 | $0.015 / 1k chars | $0.0030 |
| Total | | ~$0.0038 per turn (~$0.013 per minute of conversation) |
Cheaper TTS exists: MeloTTS $0.000205 / audio min (voice quality untested).

## Judge budget example
50 judges x 30 turns = 1,500 turns, ~17 s of audio each = ~425 minutes.
| Option | Estimate |
|--------|----------|
| Our pipeline | ~$5.70 |
| Nova Sonic (secondary $0.015/min) | ~$6.40 |
| AssemblyAI ($0.075/min) | ~$32 |
| xAI ($0.08/min) | ~$34 |
| OpenAI Realtime ($0.05-0.10/min, secondary) | ~$21-43 |

## Open questions for a spike
- Nova Sonic speech tokens per second (measure from a real session's usage).
- Can a Worker / Durable Object hold a Bedrock bidirectional stream, or does Nova Sonic need a small AWS service (Lambda/Fargate) in the middle?
- Does push-to-talk still fit S2S? Most S2S APIs bill or keep sessions open while muted (OpenAI GPT-Live bills mute time).
- Does ADR002 (code confirms cart changes) still hold? S2S models call tools too, so the same "proposal tools only" design applies.
