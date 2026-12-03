---
inclusion: fileMatch
fileMatchPattern: ["src/server/shopper-agent*.ts", "src/server/assistant/**/*.ts", "src/shared/conversation*.ts", "src/shared/speech*.ts", "src/shared/cart*.ts", "src/client/**/push-to-talk*.ts"]
---

# Voice pipeline rules (loaded for store assistant code)

- Pipeline: speech-to-text (Flux) -> model (gemma-4-26b, reasoning off; one glm-4.7-flash fallback, no further retry) -> text-to-speech (Aura). Spoken "Let me check." first on model turns.
- Human in the loop: #[[file:.kiro/adr/adr002-store-assistant-human-in-the-loop.md]]
- The model only proposes. Cart changes go through the Cart_Reducer after a yes. Cart read-out is answered in code. Never more than 3 products spoken in one reply.
- Every spoken line passes the Speech_Rewriter: "3 dollars and 49 cents per pound".
- Library facts that bit us (spike 02b): `VoiceClient.startCall()` returns silently when not connected; the server ignores `end_of_speech`; speech-to-text closes 5 s after audio stops, so send silence frames, never mute.
