# Security Summary

**Reviewed Files**: 218
**Issues Resolved**: 9

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Cross-Account Provider Pools | `server/providerPoolState/providerPoolState.ts` | 32 | Server Env provider pools and round-robin indices were stored in one global KV bucket (`provider-pools-v1`), allowing signed-in accounts to overwrite or share configured API keys. | High | Fixed | Partitioned provider pools, KV keys (`provider-pools-v1:<uid>`), and rotation rings per signed-in Firebase account UID while retaining read-only environment defaults. |
| Cross-Account MCP Secrets & Plaintext Storage | `server/mcpInboundAuth/mcpInboundAuth.ts` | 112 | Inbound MCP bearer token auth stored a single global plaintext token across accounts. | High | Fixed | Scoped inbound MCP secrets per user UID, stored SHA-256 hashes + masked previews only, maintained hashed reverse-lookup keys, and cleaned stale tokens on rotation/removal. |
| Outbound URL & Redirect Protection | `server/validateRouterUrl/validateRouterUrl.ts` | 44 | Outbound URL checks omitted CGNAT (`100.64.0.0/10`), IPv4-mapped IPv6 (`::ffff:127.0.0.1`), unspecified IPv6 (`::`), embedded credentials, and `.localhost`/`.arpa` hosts. | High | Fixed | Added full IPv4/IPv6/mapped-IPv6/CGNAT/userinfo validation in `isBlockedNetworkHost` and `validateRouterUrl`. |
| Unchecked HTTP Redirects | `server/fetchWebPageTool/fetchWebPageTool.ts` | 65 | `fetchWebPageTool` used automatic redirects (`redirect: 'follow'`), allowing a public URL to redirect to an internal address in environments that expose redirect chains indirectly. | High | Fixed | Switched to `redirect: 'manual'` with a 5-hop loop that validates every `Location` target via `validateRouterUrl` before fetching. |
| Background Task Status Race | `server/telegram/telegramTaskRunner.ts` | 88 | Unawaited `onStage` writes and concurrent KV upserts could overwrite a finished `'completed'` or `'failed'` task back to `'running'`. | Medium | Fixed | Serialized per-user task KV writes in `telegramTaskStore.ts` and added a terminal `settled` guard + `stageChain` drain before persisting completion status. |
| KV Route Deletion Reliability | `server/telegram/telegramStore.ts` | 125 | Clearing a disconnected chat route or profile wrote an empty `{}` object instead of deleting the KV key when `delete` was supported. | Low | Fixed | Added `kv.delete?.()` invocation with `{}` write fallback in both `clearTelegramChatRoute` and `resetLilyAiProfile`. |
| Malformed Model Tool JSON | `server/runRouterAgentTurn/runRouterAgentTurn.ts` | 16 | Invalid `tool_calls[].function.arguments` JSON fell back silently to `{}` and executed tools with missing arguments. | Medium | Fixed | Added `parseToolCallArgs` to emit a structured `{ error }` tool response so the model can recover with valid JSON. |
| Stream EOF Buffer Drop & Parser Case | `server/fetchRouterStreamTurn/fetchRouterStreamTurn.ts` | 141 | Final SSE lines without a trailing newline were dropped on stream close (`done`), and unclosed `<think>` scanning in `parseModelOutput.ts` was case-sensitive. | Low | Fixed | Flushed `TextDecoder` and trailing buffers on EOF across server and client SSE readers, and switched unclosed `<think>` search to `/<think>/i`. |
| Worker HTTP Method Parity | `server/cloudflareWorker/cloudflareWorker.ts` | 77 | `PUT /api/lilyai/profile` worked in the Express handler logic but was omitted from Cloudflare Worker and Express route registration. | Low | Fixed | Registered `PUT /api/lilyai/profile` in both `cloudflareWorker.ts` and `startServer.ts`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Firebase User Authentication | `server/verifyFirebaseIdToken/verifyFirebaseIdToken.ts` | Verifies Firebase ID tokens via Identity Toolkit using Web Crypto SHA-256 caching before reading or mutating user-scoped data. |
| Webhook & Inbound Auth Secrets | `server/telegram/telegramWebhookHandler.ts`, `server/mcpInboundAuth/mcpInboundAuth.ts` | Uses constant-time byte comparisons for Telegram webhook secrets and SHA-256 hashed MCP bearer tokens. |
| Virtual Filesystem & Sandbox | `client/normalizeWorkspacePath/normalizeWorkspacePath.ts`, `client/executeSandboxedJsTool/executeSandboxedJsTool.ts` | Confines virtual paths inside `/workspace`, rejects `..` and backslashes, and isolates custom JS tools in a timeout-guarded Web Worker. |
| Dependency Security Check | `package.json` | Verified via `bun audit`; remaining transitive advisories originate inside upstream SDKs (`firebase` -> `@grpc/grpc-js`/`websocket-driver`, `@google/genai`/`wrangler` -> `ws`, `vite-plugin-pwa` -> `glob`/`minimatch`) with no unbreaking direct patch available, and browser/runtime inputs do not expose those legacy Node subpaths. |

## PoC Verification

### Unchecked Outbound Redirects & Mapped IPv6 Addresses
#### Summary
| Field | Value |
|---|---|
| Issue Type | Outbound URL Validation & Redirect Handling |
| Impact | High |
| Affected File | `server/fetchWebPageTool/fetchWebPageTool.ts:65` |
| Test Scenario | `fetchWebPageTool('https://public.example.com/start')` returning `302 Location: http://169.254.169.254/latest/meta-data/` and direct calls to `http://[::ffff:7f00:1]/` or `http://100.64.10.20/`. |

#### How It Was Fixed
Replaced `redirect: 'follow'` with manual redirect handling (`fetchWithSafeRedirects`, bounded to 5 hops) where every `Location` target passes through `validateRouterUrl` and `isBlockedNetworkHost`, which also decode IPv4-mapped IPv6 and CGNAT ranges.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `fetchWebPageTool('https://public.example.com/start')` calls `validateRouterUrl(rawUrl)` | Initial public URL accepted |
| 2 | `fetchWithSafeRedirects` issues `fetch(..., { redirect: 'manual' })` and receives `302` to `http://169.254.169.254/latest/meta-data/` | Redirect intercepted before follow |
| 3 | `validateRouterUrl` calls `isBlockedNetworkHost('169.254.169.254')` (`server/validateRouterUrl/validateRouterUrl.ts:12`) | **Handled Safely** — throws private address error without contacting metadata IP |

#### Conclusion
**Fix Verified** — Redirect hops and obfuscated loopback/private host formats are rejected before any outbound request is sent.

### Cross-Account Provider Pool & MCP Token Isolation
#### Summary
| Field | Value |
|---|---|
| Issue Type | Shared Cross-User Credential Scope |
| Impact | High |
| Affected File | `server/providerPoolState/providerPoolState.ts:32`, `server/mcpInboundAuth/mcpInboundAuth.ts:112` |
| Test Scenario | Signed-in `user-a` saves a Router entry via `POST /api/env` and generates an inbound MCP token via `POST /api/mcp/inbound`; `user-b` queries `GET /api/env` and attempts `DELETE /api/env/router/<user-a-id>`. |

#### How It Was Fixed
Scoped `providerPoolState` maps and KV keys (`provider-pools-v1:<uid>`) per authenticated Firebase `uid`, and stored inbound MCP tokens per `uid` using SHA-256 hashes + reverse token hash index keys.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `handleServerEnvRequest` verifies `user-a` token and saves under `provider-pools-v1:user-a` | Saved exclusively for `user-a` |
| 2 | `user-b` calls `GET /api/env` and `DELETE /api/env/router/<user-a-id>` (`server/handleServerEnvRequest/handleServerEnvRequest.ts:48,61`) | `user-b` sees `0` entries and receives `"Entry not found"` |
| 3 | `verifyMcpBearerHeader` hashes provided token and matches reverse index `ownerUid: 'user-a'` | **Handled Safely** — no cross-account leakage and zero plaintext tokens stored |

#### Conclusion
**Fix Verified** — Each signed-in Firebase account accesses only its own stored Router/Verifier/Gemini/MCP entries and hashed inbound MCP token.
