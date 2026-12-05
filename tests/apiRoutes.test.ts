import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../server/cloudflareWorker/cloudflareWorker.ts';
import { handleAgentChatRequest } from '../server/handleAgentChatRequest/handleAgentChatRequest.ts';
import { handleLilyAiProfileRequest } from '../server/handleLilyAiProfileRequest/handleLilyAiProfileRequest.ts';
import { handleMcpProxyRequest } from '../server/handleMcpProxyRequest/handleMcpProxyRequest.ts';
import { handleMcpServerRequest } from '../server/handleMcpServerRequest/handleMcpServerRequest.ts';
import { handleRouterStatusRequest } from '../server/handleRouterStatusRequest/handleRouterStatusRequest.ts';
import { handleServerEnvRequest } from '../server/handleServerEnvRequest/handleServerEnvRequest.ts';
import { handleVerifierStatusRequest } from '../server/handleVerifierStatusRequest/handleVerifierStatusRequest.ts';
import { manageProviderPools } from '../server/manageProviderPools/manageProviderPools.ts';
import { resetInboundMcpTestState } from '../server/mcpInboundAuth/mcpInboundAuth.ts';
import { resetProviderPoolTestState } from '../server/providerPoolState/providerPoolState.ts';
import { saveTelegramChannel, saveTelegramChatRoute } from '../server/telegram/telegramStore.ts';
import { resetTelegramTaskTestState } from '../server/telegram/telegramTaskStore.ts';
import { handleTelegramWebhookRequest } from '../server/telegram/telegramWebhookHandler.ts';
import { createMemoryKv, createMockRequest, createMockResponse, withMockedFetch } from './testDoubles.ts';

test('handleServerEnvRequest enforces auth and isolates Router entries across users', async () => {
  resetProviderPoolTestState();
  const kv = createMemoryKv();
  manageProviderPools({ mode: 'configure', kv });

  await withMockedFetch(async () => Response.json({}), async () => {
    const unauthRes = createMockResponse();
    await handleServerEnvRequest(createMockRequest({ method: 'GET' }), unauthRes.res);
    assert.equal(unauthRes.statusCode, 401);

    const postA = createMockResponse();
    await handleServerEnvRequest(
      createMockRequest({
        method: 'POST',
        headers: { authorization: 'Bearer valid-uid:user-a' },
        body: { provider: 'router', label: 'A-Key', apiKey: 'sk-a-secret-9999', url: 'https://a.example.com/v1', model: 'm-a' },
      }),
      postA.res
    );
    assert.equal(postA.statusCode, 200);

    const getB = createMockResponse();
    await handleServerEnvRequest(
      createMockRequest({ method: 'GET', headers: { 'x-firebase-id-token': 'valid-uid:user-b' } }),
      getB.res
    );
    const bodyB = getB.jsonPayload as { pools: Array<{ provider: string; entries: unknown[] }> };
    assert.equal(bodyB.pools.find((p) => p.provider === 'router')?.entries.length, 0);

    const statusA = createMockResponse();
    await handleRouterStatusRequest(
      createMockRequest({ method: 'GET', headers: { 'x-firebase-id-token': 'valid-uid:user-a' } }),
      statusA.res
    );
    assert.equal((statusA.jsonPayload as { configured: boolean }).configured, true);

    const verifierB = createMockResponse();
    await handleVerifierStatusRequest(
      createMockRequest({ method: 'GET', headers: { 'x-firebase-id-token': 'valid-uid:user-b' } }),
      verifierB.res
    );
    assert.equal((verifierB.jsonPayload as { routerConfigured: boolean }).routerConfigured, false);
  });
});

test('handleMcpProxyRequest + handleMcpServerRequest scope generated bearer tokens per user', async () => {
  resetProviderPoolTestState();
  resetInboundMcpTestState();
  const kv = createMemoryKv();
  manageProviderPools({ mode: 'configure', kv });

  await withMockedFetch(async () => Response.json({}), async () => {
    const genRes = createMockResponse();
    await handleMcpProxyRequest(
      createMockRequest({
        method: 'POST',
        params: { action: 'inbound' },
        headers: { 'x-firebase-id-token': 'valid-uid:mcp-user' },
        body: { generate: true },
      }),
      genRes.res
    );
    const generated = (genRes.jsonPayload as { generatedToken: string }).generatedToken;
    assert.match(generated, /^lily_mcp_/);

    const unauthRpc = createMockResponse();
    await handleMcpServerRequest(createMockRequest({ method: 'POST', body: { jsonrpc: '2.0', id: 1, method: 'tools/list' } }), unauthRpc.res);
    assert.equal(unauthRpc.statusCode, 401);

    const okRpc = createMockResponse();
    await handleMcpServerRequest(
      createMockRequest({
        method: 'POST',
        headers: { authorization: `Bearer ${generated}` },
        body: { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      }),
      okRpc.res
    );
    assert.equal(okRpc.statusCode, 200);
    assert.ok(Array.isArray((okRpc.jsonPayload as { result: { tools: unknown[] } }).result.tools));
  });
});

test('handleLilyAiProfileRequest and Cloudflare Worker support GET, POST, PUT, DELETE parity', async () => {
  resetProviderPoolTestState();
  const kv = createMemoryKv();
  const env = { LILY_ENV: kv, ASSETS: { fetch: async () => new Response('ok') } };

  await withMockedFetch(async () => Response.json({}), async () => {
    const putReq = new Request('https://worker.test/api/lilyai/profile', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', 'x-firebase-id-token': 'valid-uid:lily-u' },
      body: JSON.stringify({ displayName: 'Lily Worker', tonePreset: 'technical' }),
    });
    const putRes = await worker.fetch(putReq, env);
    assert.equal(putRes.status, 200);
    const putJson = (await putRes.json()) as { overrides: { displayName?: string; tonePreset?: string }; customized: boolean };
    assert.equal(putJson.overrides.displayName, 'Lily Worker');
    assert.equal(putJson.overrides.tonePreset, 'technical');
    assert.equal(putJson.customized, true);

    const getRes = createMockResponse();
    await handleLilyAiProfileRequest(
      createMockRequest({ method: 'GET', headers: { 'x-firebase-id-token': 'valid-uid:lily-u' } }),
      getRes.res
    );
    assert.equal((getRes.jsonPayload as { overrides: { displayName?: string } }).overrides.displayName, 'Lily Worker');

    const delRes = createMockResponse();
    await handleLilyAiProfileRequest(
      createMockRequest({ method: 'DELETE', headers: { 'x-firebase-id-token': 'valid-uid:lily-u' } }),
      delRes.res
    );
    assert.equal((delRes.jsonPayload as { customized: boolean }).customized, false);
  });
});

test('handleTelegramWebhookRequest verifies secrets and dispatches async background tasks', async () => {
  resetProviderPoolTestState();
  resetTelegramTaskTestState();
  const kv = createMemoryKv();
  manageProviderPools({ mode: 'configure', kv });

  await saveTelegramChannel('tg-u', { botToken: 'bot-tok-1', botUsername: 'LilyTgBot', chatId: '555', pairedLabel: '@user', updatedAt: new Date().toISOString() });
  await saveTelegramChatRoute({ uid: 'tg-u', chatId: '555', webhookSecret: 'sec-token-valid', botUsername: 'LilyTgBot' });

  const noSecRes = createMockResponse();
  await handleTelegramWebhookRequest(createMockRequest({ method: 'POST', body: {} }), noSecRes.res);
  assert.equal(noSecRes.statusCode, 401);

  const badSecRes = createMockResponse();
  await handleTelegramWebhookRequest(
    createMockRequest({
      method: 'POST',
      headers: { 'x-telegram-bot-api-secret-token': 'wrong-secret' },
      body: { update_id: 1001, message: { chat: { id: 555 }, text: 'hi' } },
    }),
    badSecRes.res
  );
  assert.equal(badSecRes.statusCode, 403);

  let waitPromise: Promise<unknown> | undefined;
  await withMockedFetch(async (url) => {
    if (url.startsWith('https://api.telegram.org/')) return Response.json({ ok: true, result: { message_id: 99 } });
    return Response.json({});
  }, async () => {
    const okRes = createMockResponse();
    await handleTelegramWebhookRequest(
      createMockRequest({
        method: 'POST',
        headers: { 'x-telegram-bot-api-secret-token': 'sec-token-valid' },
        body: { update_id: 1002, message: { chat: { id: 555 }, text: 'Check weather' } },
        waitUntil: (p) => { waitPromise = p; },
      }),
      okRes.res
    );
    assert.equal(okRes.statusCode, 200);
    assert.match(String((okRes.jsonPayload as { taskId?: string }).taskId), /^tg-task-/);
    await waitPromise;
  });
});

test('handleAgentChatRequest validates payload and requires Firebase auth', async () => {
  await withMockedFetch(async () => Response.json({}), async () => {
    const unauth = createMockResponse();
    await handleAgentChatRequest(createMockRequest({ method: 'POST', body: { messages: [] } }), unauth.res);
    assert.equal(unauth.statusCode, 401);

    const invalidBody = createMockResponse();
    await handleAgentChatRequest(
      createMockRequest({ method: 'POST', headers: { 'x-firebase-id-token': 'valid-uid:u1' }, body: { messages: [] } }),
      invalidBody.res
    );
    assert.equal(invalidBody.statusCode, 400);
  });
});
