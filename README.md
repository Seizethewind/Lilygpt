# Lilygpt
A model for made from ashes

## Configuring secrets
Open **Settings** (top bar on desktop, the Secrets tab on mobile) to set:

- Modal API URL, model, and one or more rotating API keys
- Gemini API key
- Verifier router URL, key, and model

Values saved in Settings are stored in your browser and sent to the server in an
`x-lily-secrets` header on each request. They take priority over the server's environment
variables (`MODAL_API_URL`, `MODAL_API_KEYS`, `MODAL_MODEL`, `GEMINI_API_KEY`,
`VERIFIER_ROUTER_URL`, `VERIFIER_API_KEY`, `VERIFIER_MODEL`), which remain the fallback.
Serve the app over HTTPS in production.
