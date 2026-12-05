import assert from 'node:assert/strict';
import test from 'node:test';
import { deleteProviderEntry } from '../server/deleteProviderEntry/deleteProviderEntry.ts';
import { fetchRouterStreamTurn, processRouterSseLines, type RouterToolCall } from '../server/fetchRouterStreamTurn/fetchRouterStreamTurn.ts';
import { manageProviderPools } from '../server/manageProviderPools/manageProviderPools.ts';
import {
  clearInboundMcpToken,
  getInboundMcpStatus,
  resetInboundMcpTestState,
  saveInboundMcpToken,
  syncInboundMcpAuth,
  verifyMcpBearerHeader,
} from '../server/mcpInboundAuth/mcpInboundAuth.ts';
import { resetProviderPoolTestState } from '../server/providerPoolState/providerPoolState.ts';
import { runRouterAgentTurn } from '../server/runRouterAgentTurn/runRouterAgentTurn.ts';
import { saveProviderEntry } from '../server/saveProviderEntry/saveProviderEntry.ts';
import { syncProviderPools } from '../server/syncProviderPools/syncProviderPools.ts';
import { createMemoryKv, withMockedFetch } from './testDoubles.ts';

test('provider pools stay strictly isolated per uid and persist separately in KV', async () => {
  resetProviderPoolTestState();
  const kv = createMemoryKv();
  manageProviderPools({ mode: 'configure', kv });

  await saveProviderEntry({ provider: 'router', label: 'AliceRouter', apiKey: 'sk-alice-1234', url: 'https://alice.example.com/v1', model: 'gpt-4o' }, 'user-a');
  await saveProviderEntry({ provider: 'router', label: 'BobRouter', apiKey: 'sk-bob-5678', url: 'https://bob.example.com/v1', model: 'gpt-4o-mini' }, 'user-b');

  const aliceList = manageProviderPools({ mode: 'list', uid: 'user-a' });
  const bobList = manageProviderPools({ mode: 'list', uid: 'user-b' });
  assert.deepEqual(aliceList.pools.find((p) => p.provider === 'router')?.entries.map((e) => e.label), ['AliceRouter']);
  assert.deepEqual(bobList.pools.find((p) => p.provider === 'router')?.entries.map((e) => e.label), ['BobRouter']);

  const aliceId = aliceList.pools.find((p) => p.provider === 'router')!.entries[0].id;
  await assert.rejects(() => deleteProviderEntry('router', aliceId, 'user-b'), /not found/i);

  resetProviderPoolTestState();
  manageProviderPools({ mode: 'configure', kv });
  await syncProviderPools('user-a', true);
  assert.equal(manageProviderPools({ mode: 'count', provider: 'router', uid: 'user-a' }).count, 1);
  assert.equal(manageProviderPools({ mode: 'count', provider: 'router', uid: 'user-b' }).count, 0);
});

test('inbound MCP auth stores hashes only, rotates cleanly, and maps bearer tokens to ownerUid', async () => {
  resetProviderPoolTestState();
  resetInboundMcpTestState();
  const kv = createMemoryKv();
  manageProviderPools({ mode: 'configure', kv });

  const secretA1 = 'lily_mcp_user_a_secret_one_12345';
  const secretA2 = 'lily_mcp_user_a_secret_two_67890';
  const secretB = 'lily_mcp_user_b_secret_only_11111';

  await saveInboundMcpToken({ token: secretA1, ownerUid: 'user-a' });
  await saveInboundMcpToken({ token: secretB, ownerUid: 'user-b' });
  for (const val of kv.store.values()) assert.equal(val.includes(secretA1), false);

  assert.deepEqual(await verifyMcpBearerHeader(`Bearer ${secretA1}`), { ok: true, ownerUid: 'user-a' });
  assert.deepEqual(await verifyMcpBearerHeader(`Bearer ${secretB}`), { ok: true, ownerUid: 'user-b' });

  await saveInboundMcpToken({ token: secretA2, ownerUid: 'user-a' });
  assert.equal((await verifyMcpBearerHeader(`Bearer ${secretA1}`)).ok, false);
  assert.deepEqual(await verifyMcpBearerHeader(`Bearer ${secretA2}`), { ok: true, ownerUid: 'user-a' });

  resetInboundMcpTestState();
  await syncInboundMcpAuth('user-a');
  assert.equal(getInboundMcpStatus('user-a').configured, true);

  await clearInboundMcpToken('user-a');
  assert.equal(getInboundMcpStatus('user-a').configured, false);
  assert.equal((await verifyMcpBearerHeader(`Bearer ${secretA2}`)).ok, false);
});

test('processRouterSseLines and fetchRouterStreamTurn flush final SSE line without trailing newline', async () => {
  resetProviderPoolTestState();
  const kv = createMemoryKv();
  manageProviderPools({ mode: 'configure', kv });
  await saveProviderEntry({ provider: 'router', label: 'StreamTest', apiKey: 'sk-test-9999', url: 'https://router.example.com/v1', model: 'm1' }, 'u1');

  const toolMap = new Map<number, RouterToolCall>();
  const chunks: string[] = [];
  processRouterSseLines(['data: {"choices":[{"delta":{"content":"Hi"}}]}'], toolMap, (c) => chunks.push(c));
  assert.deepEqual(chunks, ['Hi']);

  await withMockedFetch(async () => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"Hello"}}]}\n\n'));
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":" EOF"}}]}'));
        controller.close();
      },
    });
    return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } });
  }, async () => {
    const deltas: string[] = [];
    const res = await fetchRouterStreamTurn({
      uid: 'u1',
      messages: [{ role: 'user', content: 'hi' }],
      tools: [],
      signal: new AbortController().signal,
      onDelta: (t) => deltas.push(t),
    });
    assert.equal(res.content, 'Hello EOF');
    assert.deepEqual(deltas, ['Hello', ' EOF']);
  });
});

test('runRouterAgentTurn feeds structured error back to model on malformed tool_call JSON', async () => {
  resetProviderPoolTestState();
  const kv = createMemoryKv();
  manageProviderPools({ mode: 'configure', kv });
  await saveProviderEntry({ provider: 'router', label: 'AgentRouter', apiKey: 'sk-agent-1111', url: 'https://router.example.com/v1', model: 'm1' }, 'u-json');

  let turnCount = 0;
  let sawErrorToolMsg = false;
  await withMockedFetch(async (_url, init) => {
    turnCount += 1;
    const reqBody = JSON.parse(String(init?.body ?? '{}')) as { messages?: Array<{ role?: string; content?: string }> };
    if (turnCount === 1) {
      return Response.json({
        choices: [{ message: { content: '', tool_calls: [{ id: 'tc1', function: { name: 'evaluateMath', arguments: '{bad_json' } }] } }],
      });
    }
    sawErrorToolMsg = Boolean(reqBody.messages?.some((m) => m.role === 'tool' && String(m.content).includes('Invalid JSON arguments')));
    return Response.json({ choices: [{ message: { content: 'Recovered cleanly.' } }] });
  }, async () => {
    const traces: Array<{ type: string; detail: string }> = [];
    const deltas: string[] = [];
    await runRouterAgentTurn({
      messages: [{ role: 'user', content: 'compute 2+2' }],
      documents: [],
      webSearchEnabled: false,
      userId: 'u-json',
      signal: new AbortController().signal,
      onTrace: (t) => traces.push({ type: t.type, detail: t.detail }),
      onDelta: (d) => deltas.push(d),
      onSources: () => {},
      onProposal: () => {},
    });
    assert.equal(turnCount, 2);
    assert.equal(sawErrorToolMsg, true);
    assert.equal(traces.some((t) => t.type === 'error' && /Invalid JSON arguments/.test(t.detail)), true);
    assert.equal(deltas.join(''), 'Recovered cleanly.');
  });
});
