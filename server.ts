import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleAgentChatRequest } from './server/handleAgentChatRequest/handleAgentChatRequest.ts';

export async function startServer(): Promise<void> {
  const app = express();
  const port = 3000;
  const host = '0.0.0.0';
  const currentDir = path.dirname(fileURLToPath(import.meta.url));

  app.use(express.json({ limit: '15mb' }));

  app.post('/api/agent/chat', handleAgentChatRequest);

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.join(currentDir, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, host, () => {
    console.log(`LilyAi server listening on http://${host}:${port}`);
  });
}

startServer();
