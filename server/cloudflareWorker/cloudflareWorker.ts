import { handleAgentChatRequest } from '../handleAgentChatRequest/handleAgentChatRequest.ts';
import { handleHistoryRecordsRequest } from '../handleHistoryRecordsRequest/handleHistoryRecordsRequest.ts';
import { handleHistorySyncRequest } from '../handleHistorySyncRequest/handleHistorySyncRequest.ts';
import { handleLilyAiProfileRequest } from '../handleLilyAiProfileRequest/handleLilyAiProfileRequest.ts';
import { handleMcpProxyRequest } from '../handleMcpProxyRequest/handleMcpProxyRequest.ts';
import { handleMcpServerRequest } from '../handleMcpServerRequest/handleMcpServerRequest.ts';
import { handleMemoryRecallRequest } from '../handleMemoryRecallRequest/handleMemoryRecallRequest.ts';
import { handleRouterChatRequest } from '../handleRouterChatRequest/handleRouterChatRequest.ts';
import { handleRouterStatusRequest } from '../handleRouterStatusRequest/handleRouterStatusRequest.ts';
import { handleServerEnvRequest } from '../handleServerEnvRequest/handleServerEnvRequest.ts';
import { handleTelegramNotificationRequest } from '../telegram/telegramNotificationHandler.ts';
import { handleTelegramWebhookRequest } from '../telegram/telegramWebhookHandler.ts';
import { handleVerifierCheckRequest } from '../handleVerifierCheckRequest/handleVerifierCheckRequest.ts';
import { handleVerifierComposeRequest } from '../handleVerifierComposeRequest/handleVerifierComposeRequest.ts';
import { handleVerifierStatusRequest } from '../handleVerifierStatusRequest/handleVerifierStatusRequest.ts';
import { handleWeatherForecastRequest } from '../handleWeatherForecastRequest/handleWeatherForecastRequest.ts';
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

interface WorkerContext {
  waitUntil?: (promise: Promise<unknown>) => void;
}

export default {
  async fetch(request: Request, env: WorkerEnv, ctx?: WorkerContext): Promise<Response> {
    syncWorkerEnvBindings(env);
    manageProviderPools({ mode: 'configure', kv: (env.LILY_ENV as KvNamespaceLike | undefined) ?? null });
    const { pathname } = new URL(request.url);
    const method = request.method.toUpperCase();

    if (pathname === '/mcp') {
      return runExpressHandlerInWorker(request, handleMcpServerRequest);
    }

    if (pathname === '/api/health' && method === 'GET') {
      return Response.json({ status: 'ok', runtime: 'cloudflare-worker' });
    }

    if (pathname.startsWith('/api/')) {
      await syncProviderPools();
    }

    const mcpProxyMatch = pathname.match(/^\/api\/mcp\/([^/]+)$/);
    if (mcpProxyMatch && (method === 'GET' || method === 'POST' || method === 'DELETE')) {
      return runExpressHandlerInWorker(request, handleMcpProxyRequest, {
        action: decodeURIComponent(mcpProxyMatch[1]),
      });
    }

    if (pathname === '/api/env' && (method === 'GET' || method === 'POST')) {
      return runExpressHandlerInWorker(request, handleServerEnvRequest);
    }

    if (pathname === '/api/lilyai/profile' && (method === 'GET' || method === 'POST' || method === 'PUT' || method === 'DELETE')) {
      return runExpressHandlerInWorker(request, handleLilyAiProfileRequest);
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

    if ((pathname === '/api/history/status' && method === 'GET') || (pathname === '/api/history' && method === 'GET') || (pathname === '/api/history/record' && method === 'POST')) {
      return runExpressHandlerInWorker(request, handleHistoryRecordsRequest);
    }

    if ((pathname === '/api/history/sessions' && method === 'GET') || (pathname === '/api/history/sync' && method === 'POST')) {
      return runExpressHandlerInWorker(request, handleHistorySyncRequest);
    }

    const sessionIdMatch = pathname.match(/^\/api\/history\/sessions\/([^/]+)$/);
    if (sessionIdMatch && (method === 'PATCH' || method === 'DELETE')) {
      return runExpressHandlerInWorker(request, handleHistorySyncRequest, { id: decodeURIComponent(sessionIdMatch[1]) });
    }

    const deleteHistoryMatch = pathname.match(/^\/api\/history\/([^/]+)\/([^/]+)$/);
    if (deleteHistoryMatch && method === 'DELETE') {
      return runExpressHandlerInWorker(request, handleHistoryRecordsRequest, {
        category: decodeURIComponent(deleteHistoryMatch[1]),
        id: decodeURIComponent(deleteHistoryMatch[2]),
      });
    }

    if ((pathname === '/api/memory/recall' && method === 'POST') || (pathname === '/api/memory/store' && method === 'POST') || (pathname === '/api/memory' && method === 'DELETE')) {
      return runExpressHandlerInWorker(request, handleMemoryRecallRequest);
    }

    if (pathname === '/api/telegram/webhook' && method === 'POST') {
      const waitUntil = ctx?.waitUntil ? (p: Promise<unknown>) => ctx.waitUntil!(p) : undefined;
      return runExpressHandlerInWorker(request, handleTelegramWebhookRequest, {}, waitUntil);
    }

    if (pathname === '/api/notifications/telegram' && method === 'DELETE') {
      return runExpressHandlerInWorker(request, handleTelegramNotificationRequest, { action: 'disconnect' });
    }

    const telegramActionMatch = pathname.match(/^\/api\/notifications\/telegram\/([^/]+)$/);
    if (telegramActionMatch && (method === 'GET' || method === 'POST' || method === 'DELETE')) {
      return runExpressHandlerInWorker(request, handleTelegramNotificationRequest, {
        action: decodeURIComponent(telegramActionMatch[1]),
      });
    }

    if (pathname === '/api/weather/forecast' && method === 'POST') {
      return runExpressHandlerInWorker(request, handleWeatherForecastRequest);
    }

    if (pathname.startsWith('/api/')) {
      return Response.json({ error: 'API route not found.' }, { status: 404 });
    }

    return env.ASSETS.fetch(request);
  },
};
