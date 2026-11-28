# Lilygpt
A model for made from ashes

## Settings & Server Secrets

Open **Settings** (top bar on desktop, gear icon or Settings tab on mobile) to switch appearance (`System / Light / Dark`) and inspect server-side connection readiness:

- Modal GPU (`MODAL_API_URL`, comma-separated `MODAL_API_KEYS`, `MODAL_MODEL`)
- Gemini verifier (`GEMINI_API_KEY`)
- OpenAI-compatible verifier router (`VERIFIER_ROUTER_URL`, `VERIFIER_API_KEY`, `VERIFIER_MODEL`)

All API credentials are configured strictly via Server Secrets / environment variables and are never stored in the browser.

## Cloudflare Deployment (Workers + Static Assets)

Lilygpt deploys as a **Cloudflare Worker with Static Assets** (`wrangler.jsonc`), serving the Vite SPA (`./dist`) at the edge and routing `/api/*` to the Worker backend (`server/cloudflareWorker/cloudflareWorker.ts`).

- **Build command:** `npm run build`
- **Deploy command:** `npm run deploy` (or `npx wrangler deploy`)
- **Secrets (Cloudflare Dashboard or CLI):** `npx wrangler secret put GEMINI_API_KEY` (plus `VERIFIER_ROUTER_URL`, `VERIFIER_API_KEY`, `VERIFIER_MODEL`, `MODAL_API_URL`, `MODAL_API_KEYS`, `MODAL_MODEL` as needed).


