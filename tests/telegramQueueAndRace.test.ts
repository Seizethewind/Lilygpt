import assert from 'node:assert/strict';
import test from 'node:test';
import { resetProviderPoolTestState } from '../server/providerPoolState/providerPoolState.ts';
import { manageProviderPools } from '../server/manageProviderPools/manageProviderPools.ts';
import { saveProviderEntry } from '../server/saveProviderEntry/saveProviderEntry.ts';
import { clearTelegramChatRoute, loadTelegramChatRoute, saveTelegramChatRoute } from '../server/telegram/telegramStore.ts';
import { dispatchTelegramBackgroundTask } from '../server/telegram/telegramTaskRunner.ts';
import {
  claimTelegramUpdateId,
  clearFinishedTelegramTasks,
  deleteTelegramTask,
  enqueueChatTask,
  loadTelegramTasks,
  resetTelegramTaskTestState,
  upsertTelegramTask,
} from '../server/telegram/telegramTaskStore.ts';
import { createMemoryKv, withMockedFetch } from './testDoubles.ts';

test('claimTelegramUpdateId dedupes update IDs in memory and KV', async () => {
  resetProviderPoolTestState();
  resetTelegramTaskTestState();
  const kv = createMemoryKv();
  manageProviderPools({ mode: 'configure', kv });

  assert.equal(await claimTelegramUpdateId(9001), true);
  assert.equal(await claimTelegramUpdateId(9001), false);

  resetTelegramTaskTestState();
  assert.equal(await claimTelegramUpdateId(9001), false);
});

test('enqueueChatTask executes back-to-back tasks sequentially per chat', async () => {
  resetTelegramTaskTestState();
  const events: string[] = [];

  const p1 = enqueueChatTask('chat-1', async () => {
    events.push('start-1');
    await new Promise((r) => setTimeout(r, 25));
    events.push('end-1');
  });
  const p2 = enqueueChatTask('chat-1', async () => {
    events.push('start-2');
    events.push('end-2');
  });

  await Promise.all([p1, p2]);
  assert.deepEqual(events, ['start-1', 'end-1', 'start-2', 'end-2']);
});

test('upsertTelegramTask serializes concurrent KV writes and preserves all tasks', async () => {
  resetProviderPoolTestState();
  resetTelegramTaskTestState();
  const kv = createMemoryKv();
  manageProviderPools({ mode: 'configure', kv });

  const now = new Date().toISOString();
  await Promise.all([
    upsertTelegramTask({ id: 't1', uid: 'u-tg', chatId: 'c1', kind: 'chat', status: 'completed', stageLabel: 'Done', promptSummary: 'One', createdAt: now, updatedAt: now }),
    upsertTelegramTask({ id: 't2', uid: 'u-tg', chatId: 'c1', kind: 'chat', status: 'running', stageLabel: 'Running', promptSummary: 'Two', createdAt: now, updatedAt: now }),
  ]);

  const list = await loadTelegramTasks('u-tg');
  assert.deepEqual(list.map((t) => t.id).sort(), ['t1', 't2']);
  assert.equal(await clearFinishedTelegramTasks('u-tg'), 1);
  assert.equal((await loadTelegramTasks('u-tg')).length, 1);
  assert.equal(await deleteTelegramTask('u-tg', 't2'), true);
});

test('dispatchTelegramBackgroundTask prevents late stage updates from reverting completed status', async () => {
  resetProviderPoolTestState();
  resetTelegramTaskTestState();
  const kv = createMemoryKv();
  manageProviderPools({ mode: 'configure', kv });
  await saveProviderEntry({ provider: 'router', label: 'TgRouter', apiKey: 'sk-tg-1234', url: 'https://router.example.com/v1', model: 'm1' }, 'u-race');

  let bgWaiter: Promise<unknown> | undefined;
  await withMockedFetch(async (url, init) => {
    if (url.startsWith('https://api.telegram.org/')) {
      return Response.json({ ok: true, result: { message_id: 777 } });
    }
    if (url.includes('router.example.com')) {
      const body = JSON.parse(String(init?.body ?? '{}')) as { messages?: unknown[] };
      void body;
      return Response.json({ choices: [{ message: { content: 'Telegram task answer.' } }] });
    }
    return Response.json({});
  }, async () => {
    const res = await dispatchTelegramBackgroundTask({
      uid: 'u-race',
      chatId: 'chat-race',
      botToken: 'bot-token-xyz',
      botUsername: 'LilyBot',
      updateId: 42,
      text: 'Hello Lily',
      message: {},
      hasMedia: false,
      waitUntil: (p) => {
        bgWaiter = p;
      },
    });
    assert.equal(res.queued, false);
    await bgWaiter;
  });

  const tasks = await loadTelegramTasks('u-race');
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0]?.status, 'completed');
  assert.equal(tasks[0]?.stageLabel, 'Completed');
  assert.ok(tasks[0]?.completedAt);
});

test('clearTelegramChatRoute deletes route from KV cleanly', async () => {
  resetProviderPoolTestState();
  const kv = createMemoryKv();
  manageProviderPools({ mode: 'configure', kv });

  await saveTelegramChatRoute({ uid: 'u-del', chatId: 'chat-del', webhookSecret: 'sec-123', botUsername: 'Bot' });
  assert.equal((await loadTelegramChatRoute('chat-del'))?.uid, 'u-del');
  await clearTelegramChatRoute('chat-del');
  assert.equal(await loadTelegramChatRoute('chat-del'), null);
});
