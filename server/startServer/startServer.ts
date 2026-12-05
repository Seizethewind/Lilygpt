import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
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
import { syncProviderPools } from '../syncProviderPools/syncProviderPools.ts';

export async function startServer(): Promise<void> {
  const app = express();
  app.use((_req, res, next) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    next();
  });
  app.use(express.json({ limit: '12mb' }));

  // Keeps provider pools fresh before any API handler reads them (a no-op without KV).
  app.use('/api', async (_req, _res, next) => {
    try {
      await syncProviderPools();
      next();
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.all('/mcp', handleMcpServerRequest);
  app.all('/api/mcp/:action', handleMcpProxyRequest);
  app.get('/api/env', handleServerEnvRequest);
  app.post('/api/env', handleServerEnvRequest);
  app.delete('/api/env/:provider/:id', handleServerEnvRequest);
  app.get('/api/lilyai/profile', handleLilyAiProfileRequest);
  app.post('/api/lilyai/profile', handleLilyAiProfileRequest);
  app.put('/api/lilyai/profile', handleLilyAiProfileRequest);
  app.delete('/api/lilyai/profile', handleLilyAiProfileRequest);
  app.get('/api/verifier/status', handleVerifierStatusRequest);
  app.post('/api/verifier/check', handleVerifierCheckRequest);
  app.post('/api/verifier/compose', handleVerifierComposeRequest);
  app.get('/api/router/status', handleRouterStatusRequest);
  app.post('/api/router/chat', handleRouterChatRequest);
  app.post('/api/agent/chat', handleAgentChatRequest);
  app.get('/api/history/status', handleHistoryRecordsRequest);
  app.get('/api/history/sessions', handleHistorySyncRequest);
  app.post('/api/history/sync', handleHistorySyncRequest);
  app.patch('/api/history/sessions/:id', handleHistorySyncRequest);
  app.delete('/api/history/sessions/:id', handleHistorySyncRequest);
  app.get('/api/history', handleHistoryRecordsRequest);
  app.post('/api/history/record', handleHistoryRecordsRequest);
  app.delete('/api/history/:category/:id', handleHistoryRecordsRequest);
  app.post('/api/memory/recall', handleMemoryRecallRequest);
  app.post('/api/memory/store', handleMemoryRecallRequest);
  app.delete('/api/memory', handleMemoryRecallRequest);
  app.post('/api/telegram/webhook', handleTelegramWebhookRequest);
  app.get('/api/notifications/telegram/:action', handleTelegramNotificationRequest);
  app.post('/api/notifications/telegram/:action', handleTelegramNotificationRequest);
  app.delete('/api/notifications/telegram/:action', handleTelegramNotificationRequest);
  app.delete('/api/notifications/telegram', handleTelegramNotificationRequest);
  app.post('/api/weather/forecast', handleWeatherForecastRequest);

  const isProduction = process.env.NODE_ENV === 'production';

  if (isProduction) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(3000, '0.0.0.0', () => {
    console.log('LilyAi server listening on http://0.0.0.0:3000');
  });
}

startServer().catch((err) => {
  console.error('Failed to start LilyAi server:', err);
  process.exit(1);
});
