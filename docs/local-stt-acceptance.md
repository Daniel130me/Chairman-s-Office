# Local speech recognition experiment

This is an opt-in device setting. Vapi remains the default; both existing reply engines are unchanged. The official English Sherpa-ONNX streaming WASM demo is pinned to revision 6d17dc0b01eda25aaf0da49286edc9d1abe16305. Its runtime and model are downloaded from Hugging Face (~203 MB), not run on Vercel. The recognizer runs in a browser worker. The test does not send recorded audio to the application backend.

During experimental live calls Vapi is still responsible for transport, replies, tools and speech synthesis. Its microphone is muted after connection and local final text is injected using the documented add-message API. The initial SDK connection can briefly open its microphone; do not market this as a guarantee of no audio ever leaving the device. Vapi call charges may still apply. No new paid provider is configured. Recognition is intentionally paused during assistant speech to avoid echo triggering false actions; natural barge-in is not implemented.

## Acceptance gates
- Verify model download and worker initialization on Android Chrome and installed PWA, including CORS/CSP and memory use.
- Settings test: transcribe "Tell the CFO to call me now", "Daniel Mercer", "Amara Okafor", "Omar Haddad", and financial amounts using the chairman's natural accent. Compare verbatim against existing Vapi recognition; collect word error rate, latency and failed turns.
- Verify endpoint detection with pauses, long turns, background noise and repeated utterances; no echo-induced turns.
- Verify Vapi text injection triggers exactly one spoken response in each reply-engine mode; no duplicate or dropped user transcript.
- Verify mute, hangup, sign-out, failed initialization, network interruption, and microphone permission denial release resources; check fallback requires an explicit choice.
- Verify delegated callback and calendar actions against transcript and database without inventing names.
- Do not merge or switch the default until preview build, tests and live phone acceptance pass.

Dynamic vocabulary biasing and full duplex interruption are follow-up work; the first experiment measures baseline model accuracy, rather than rewriting uncertain speech into commands.
