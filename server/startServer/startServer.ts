import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { handleAgentChatRequest } from '../handleAgentChatRequest/handleAgentChatRequest.ts';
import { handleRouterChatRequest } from '../handleRouterChatRequest/handleRouterChatRequest.ts';
import { handleRouterStatusRequest } from '../handleRouterStatusRequest/handleRouterStatusRequest.ts';
import { handleServerEnvRequest } from '../handleServerEnvRequest/handleServerEnvRequest.ts';
import { handleVerifierCheckRequest } from '../handleVerifierCheckRequest/handleVerifierCheckRequest.ts';
import { handleVerifierComposeRequest } from '../handleVerifierComposeRequest/handleVerifierComposeRequest.ts';
import { handleVerifierStatusRequest } from '../handleVerifierStatusRequest/handleVerifierStatusRequest.ts';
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

  app.get('/api/env', handleServerEnvRequest);
  app.post('/api/env', handleServerEnvRequest);
  app.delete('/api/env/:provider/:id', handleServerEnvRequest);
  app.get('/api/verifier/status', handleVerifierStatusRequest);
  app.post('/api/verifier/check', handleVerifierCheckRequest);
  app.post('/api/verifier/compose', handleVerifierComposeRequest);
  app.get('/api/router/status', handleRouterStatusRequest);
  app.post('/api/router/chat', handleRouterChatRequest);
  app.post('/api/agent/chat', handleAgentChatRequest);

  const isProduction = process.env.NODE_ENV === 'production';

  if (isProduction) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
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
