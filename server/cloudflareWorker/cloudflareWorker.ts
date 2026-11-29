import { handleAgentChatRequest } from '../handleAgentChatRequest/handleAgentChatRequest.ts';
import { handleRouterChatRequest } from '../handleRouterChatRequest/handleRouterChatRequest.ts';
import { handleRouterStatusRequest } from '../handleRouterStatusRequest/handleRouterStatusRequest.ts';
import { handleServerEnvRequest } from '../handleServerEnvRequest/handleServerEnvRequest.ts';
import { handleVerifierCheckRequest } from '../handleVerifierCheckRequest/handleVerifierCheckRequest.ts';
import { handleVerifierComposeRequest } from '../handleVerifierComposeRequest/handleVerifierComposeRequest.ts';
import { handleVerifierStatusRequest } from '../handleVerifierStatusRequest/handleVerifierStatusRequest.ts';
import { manageProviderPools } from '../manageProviderPools/manageProviderPools.ts';
import type { KvNamespaceLike } from '../providerPoolTypes/providerPoolTypes.ts';
import { runExpressHandlerInWorker } from '../runExpressHandlerInWorker/runExpressHandlerInWorker.ts';
import { syncProviderPools } from '../syncProviderPools/syncProviderPools.ts';

interface AssetsFetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

interface WorkerEnv {
  ASSETS: AssetsFetcher;
  [key: string]: unknown;
}

const syncedBindingKeys = new Set<string>();

function syncWorkerEnvBindings(env: WorkerEnv): void {
  for (const [key, value] of Object.entries(env)) {
    if (key === 'ASSETS' || typeof value !== 'string') continue;
    if (!syncedBindingKeys.has(key) && !(key in process.env)) {
      process.env[key] = value;
      syncedBindingKeys.add(key);
    }
  }
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    syncWorkerEnvBindings(env);
    manageProviderPools({ mode: 'configure', kv: (env.LILY_ENV as KvNamespaceLike | undefined) ?? null });
    const { pathname } = new URL(request.url);
    const method = request.method.toUpperCase();

    if (pathname === '/api/health' && method === 'GET') {
      return Response.json({ status: 'ok', runtime: 'cloudflare-worker' });
    }

    if (pathname.startsWith('/api/')) {
      await syncProviderPools();
    }

    if (pathname === '/api/env' && (method === 'GET' || method === 'POST')) {
      return runExpressHandlerInWorker(request, handleServerEnvRequest);
    }

    const deleteEnvMatch = pathname.match(/^\/api\/env\/([^/]+)\/([^/]+)$/);
    if (deleteEnvMatch && method === 'DELETE') {
      return runExpressHandlerInWorker(request, handleServerEnvRequest, {
        provider: decodeURIComponent(deleteEnvMatch[1]),
        id: decodeURIComponent(deleteEnvMatch[2]),
      });
    }

    if (pathname === '/api/verifier/status' && method === 'GET') {
      return runExpressHandlerInWorker(request, handleVerifierStatusRequest);
    }

    if (pathname === '/api/verifier/check' && method === 'POST') {
      return runExpressHandlerInWorker(request, handleVerifierCheckRequest);
    }

    if (pathname === '/api/verifier/compose' && method === 'POST') {
      return runExpressHandlerInWorker(request, handleVerifierComposeRequest);
    }

    if (pathname === '/api/router/status' && method === 'GET') {
      return runExpressHandlerInWorker(request, handleRouterStatusRequest);
    }

    if (pathname === '/api/router/chat' && method === 'POST') {
      return runExpressHandlerInWorker(request, handleRouterChatRequest);
    }

    if (pathname === '/api/agent/chat' && method === 'POST') {
      return runExpressHandlerInWorker(request, handleAgentChatRequest);
    }

    if (pathname.startsWith('/api/')) {
      return Response.json({ error: 'API route not found.' }, { status: 404 });
    }

    return env.ASSETS.fetch(request);
  },
};
