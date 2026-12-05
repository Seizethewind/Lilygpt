import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateLocalMath } from '../client/evaluateLocalMath/evaluateLocalMath.ts';
import { parseModelOutput } from '../client/parseModelOutput/parseModelOutput.ts';
import { parseSlashCommand } from '../client/parseSlashCommand/parseSlashCommand.ts';
import { searchEpisodicMemory } from '../client/searchEpisodicMemory/searchEpisodicMemory.ts';
import { shouldRouteToSpecialist } from '../client/shouldRouteToSpecialist/shouldRouteToSpecialist.ts';
import { evaluateMathExpression } from '../server/evaluateMathExpression/evaluateMathExpression.ts';
import {
  detectJsonOutputIntent,
  extractAndFormatJson,
  resolveResponseFormat,
  stripJsonCommandPrefix,
} from '../server/imageJson/imageJsonHelpers.ts';
import { searchDocumentText } from '../server/searchDocumentText/searchDocumentText.ts';

test('math evaluators handle precedence, unary, right-assoc power, and reject invalid input', () => {
  for (const evalFn of [evaluateMathExpression, evaluateLocalMath]) {
    assert.equal(evalFn('2 + 3 * (4 - 1)').value, 11);
    assert.equal(evalFn('2^3^2').value, 512);
    assert.equal(evalFn('-5 + 12 % 5').value, -3);
    assert.throws(() => evalFn('10 / (2 - 2)'), /Division by zero/);
    assert.throws(() => evalFn('process.exit()'), /unsupported characters/);
  }
});

test('imageJsonHelpers strips /json prefix, detects JSON intent, and recovers balanced JSON', () => {
  const cmd = stripJsonCommandPrefix('/json@mybot extract receipt totals');
  assert.deepEqual(cmd, { isJsonCommand: true, cleanedPrompt: 'extract receipt totals' });
  assert.equal(detectJsonOutputIntent('convert image to json'), true);
  assert.equal(
    resolveResponseFormat('to json', [{ name: 'r.png', mimeType: 'image/png', sizeBytes: 10, base64Data: 'AA==' }]),
    'json'
  );

  const fenced = extractAndFormatJson('Here is JSON:\n```json\n{"total":42.5}\n```');
  assert.equal(fenced.parsedOk, true);
  assert.match(fenced.validJson, /"total": 42\.5/);

  const messy = extractAndFormatJson('Prefix text {"items":["a","b"]} trailing text');
  assert.equal(messy.parsedOk, true);
  assert.match(messy.validJson, /"items"/);

  const fallback = extractAndFormatJson('unparseable output');
  assert.equal(fallback.parsedOk, false);
  assert.match(fallback.previewMarkdown, /did not return strict JSON/i);
});

test('parseModelOutput extracts case-insensitive <THINK> blocks, partial thinking, and tool calls', () => {
  const parsed = parseModelOutput(
    '<THINK>Step one</THINK>Hello <tool_call>{"name":"readDoc","arguments":{"q":"tax"}}</tool_call><Think>unfinished'
  );
  assert.equal(parsed.thinking, 'Step one\n\nunfinished');
  assert.equal(parsed.answer, 'Hello');
  assert.deepEqual(parsed.toolCalls, [{ name: 'readDoc', arguments: { q: 'tax' } }]);
});

test('parseSlashCommand parses /delete mail, /weather, /agenda, /tasks, /mail send, and errors', () => {
  const del = parseSlashCommand('/delete mail: Age:oldest : mail_count:maximum');
  assert.equal(del.ok, true);
  if (del.ok && del.command.kind === 'mail-trash') {
    assert.equal(del.command.count, 1000);
    assert.equal(del.command.sort, 'oldest');
  }

  const weather = parseSlashCommand('/weather city:Tokyo');
  assert.equal(weather.ok, true);
  if (weather.ok && weather.command.kind === 'weather') assert.equal(weather.command.city, 'Tokyo');

  const agenda = parseSlashCommand('/agenda days:14 q:"standup"');
  assert.equal(agenda.ok && agenda.command.kind === 'agenda' && agenda.command.days === 14, true);

  const invalid = parseSlashCommand('/agenda days:99');
  assert.equal(invalid.ok, false);
});

test('searchDocumentText, searchEpisodicMemory, and shouldRouteToSpecialist select accurate results', () => {
  const hits = searchDocumentText(
    [{ name: 'notes.txt', mimeType: 'text/plain', sizeBytes: 20, textContent: 'alpha line\nbudget target 500\nomega' }],
    'budget'
  );
  assert.deepEqual(hits, [{ documentName: 'notes.txt', line: 2, excerpt: 'budget target 500' }]);

  const memories = searchEpisodicMemory('gmail cleanup', [
    { id: '1', createdAt: '1', prompt: 'weather tokyo', wasCorrection: false },
    { id: '2', createdAt: '2', prompt: 'gmail cleanup older_than 30d', wasCorrection: true, lesson: 'always scan first' },
  ]);
  assert.equal(memories[0]?.id, '2');

  assert.equal(shouldRouteToSpecialist({ documents: [], webSearchEnabled: false, isOnline: false }).useSpecialist, false);
  assert.equal(shouldRouteToSpecialist({ documents: [], webSearchEnabled: false, promptText: 'check my gmail', isOnline: true }).useSpecialist, true);
  assert.equal(shouldRouteToSpecialist({ documents: [], webSearchEnabled: false, promptText: 'write a haiku', isOnline: true }).useSpecialist, false);
});
