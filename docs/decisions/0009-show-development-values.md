# 0009: Show captured values as they are

Status: owner-approved on 2026-11-25. Supersedes every redaction and "withheld" rule in the
earlier plans and tool documents (DEVELOPMENT-TOOLS, DIAGNOSTIC-PROTOCOL, EVENT-RETENTION,
NETWORK, STORAGE, IMAGES, RENDERS, PLUGINS, STATE-PLUGINS-PLAN and the rest).

## Context

BKB redacted values in the app and again in the agent: keys that looked like credentials
(`token`, `password`, `secret`, `authorization`, `cookie`, `apiKey`, `credential`), text that
looked like a credential (Bearer/Basic values, JWT-like strings), URL query strings and user
information, inline and local image URIs, and AsyncStorage keys and values with such names.
The owner found that hiding these values made BKB harder to use for the job it exists for:
BKB runs only against development builds, on the developer's own machine, and the values it
hid are often the ones a developer is debugging (an expired token, a wrong header, a signed
image URL).

## Decision

1. BKB shows every captured value as the app produced it: log payloads, names, channels and
   tags; network URLs (query, fragment and user information included), headers and bodies;
   AsyncStorage keys and values; Zustand, React Query and Re-renders values; image sources
   (data, file and content URIs included) and native error messages.
2. The shared rule `isSensitiveKey`, the agent's text redaction and the `redacted` preview
   states are removed. `ValuePreview` and `ImagePreview` no longer have a `redacted` member;
   storage previews and keys no longer carry a `redacted` flag.
3. Bounds stay: preview sizes, depth and property limits, body size limits, accessor safety
   (getters are not invoked), prototype-key filtering and retention budgets are unchanged.
4. BKB's own secrets stay private: the pairing token in `bkb.config.json`, LAN session
   tokens and the release no-op guarantee (no configuration or token in release builds).

## Consequences

- Copy actions copy what is shown, credentials included.
- Data captured by BKB may contain secrets of the app under development. It stays in memory
  on the developer's machine (no persistence or export, unchanged).
- Earlier documents still describe redaction where they record history; this decision wins.
