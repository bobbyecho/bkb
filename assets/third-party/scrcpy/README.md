# scrcpy server

`scrcpy-server-v5.0.1` is the unmodified server from the
[scrcpy v5.0.1 release](https://github.com/Genymobile/scrcpy/releases/tag/v5.0.1)
(published 2026-10-08), licensed under the Apache License 2.0 ([LICENSE](LICENSE)).

SHA-256: `764eb6f79811d5211fe9df341120882ba9994c7a61b897d7bf3fb662e53bc536`
(matches the release's `SHA256SUMS.txt`).

BKB pushes it to `/data/local/tmp` on a selected physical Android device and runs it
through `adb shell app_process` to stream the screen (H.264) and inject touch and key
events for the live preview. The client protocol in
`apps/desktop/src/main/scrcpy-session.ts` matches this exact server version; update both
together.
