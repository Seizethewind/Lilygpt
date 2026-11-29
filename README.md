# Lilygpt
A model for made from ashes

## Settings & Server Secrets

Open **Settings** (top bar on desktop, gear icon or Settings tab on mobile) to switch appearance (`System / Light / Dark`) and inspect server-side connection readiness.

Everything runs on your OpenAI-compatible **router**:

- **Router (main):** chat, document processing, and the Gmail / Drive tools.
- **Router (verify):** the fact-check verifier. When it has no entries it uses the main router.
- **Gemini:** the final fallback. It is only used after every router key has failed.

Add entries (URL, key, model) under **Settings > Server Env**. Each pool rotates its keys round-robin and tries the next key when one fails. Plain environment variables still work as read-only entries for the main router and for Gemini:

- Router (main): `VERIFIER_ROUTER_URL`, comma-separated `VERIFIER_API_KEY`, `VERIFIER_MODEL`
- Gemini fallback: `GEMINI_API_KEY`

API credentials stay on the server and are never stored in the browser. The old Modal setting (`MODAL_*`) is no longer used.

## Cloudflare Deployment (Workers + Static Assets)

Lilygpt deploys as a **Cloudflare Worker with Static Assets** (`wrangler.jsonc`), serving the Vite SPA (`./dist`) at the edge and routing `/api/*` to the Worker backend (`server/cloudflareWorker/cloudflareWorker.ts`).

- **Build command:** `npm run build`
- **Deploy command:** `npm run deploy` (or `npx wrangler deploy`)
- **Entries:** add the main router, verify router and Gemini key in **Settings > Server Env**; they are stored in the `LILY_ENV` KV namespace.
- **Optional secrets (Cloudflare Dashboard or CLI):** `npx wrangler secret put GEMINI_API_KEY` (plus `VERIFIER_ROUTER_URL`, `VERIFIER_API_KEY`, `VERIFIER_MODEL` for the main router).


