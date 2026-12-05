import type { Request, Response } from 'express';
import {
  clearFinishedTelegramTasks,
  deleteTelegramTask,
  loadTelegramTasks,
} from './telegramTaskStore.ts';

export async function handleTelegramTasksRequest(uid: string, req: Request, res: Response): Promise<void> {
  const method = req.method.toUpperCase();

  if (method === 'GET') {
    const tasks = await loadTelegramTasks(uid);
    res.json({ tasks });
    return;
  }

  if (method === 'DELETE' || method === 'POST') {
    const body = (req.body ?? {}) as { id?: string; clearFinished?: boolean; action?: string };
    const queryId = typeof req.query?.id === 'string' ? req.query.id.trim() : '';
    const taskId = queryId || (typeof body.id === 'string' ? body.id.trim() : '');

    if (taskId) {
      await deleteTelegramTask(uid, taskId);
      res.json({ ok: true, tasks: await loadTelegramTasks(uid) });
      return;
    }

    if (body.clearFinished || body.action === 'clear' || req.query?.clear === '1') {
      await clearFinishedTelegramTasks(uid);
      res.json({ ok: true, tasks: await loadTelegramTasks(uid) });
      return;
    }
  }

  res.status(400).json({ error: 'Specify a task id or clearFinished=true.' });
}
