import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeWorkspacePath } from '../client/normalizeWorkspacePath/normalizeWorkspacePath.ts';
import { verifyMinimumAge } from '../client/verifyMinimumAge/verifyMinimumAge.ts';
import { fetchWebPageTool } from '../server/fetchWebPageTool/fetchWebPageTool.ts';
import { normalizeUrlEntry } from '../server/normalizeUrlEntry/normalizeUrlEntry.ts';
import { extractKeywords, sanitizeLogText } from '../server/sanitizeWorkspaceLog/sanitizeWorkspaceLog.ts';
import { cleanRouterUrlInput, isBlockedNetworkHost, validateRouterUrl } from '../server/validateRouterUrl/validateRouterUrl.ts';
import { withMockedFetch } from './testDoubles.ts';

test('validateRouterUrl strips invisible chars and blocks private/loopback/CGNAT/mapped-IPv6/credentials', () => {
  assert.equal(cleanRouterUrlInput('\u200B https://example.com/v1 \uFEFF'), 'https://example.com/v1');

  const blockedInputs = [
    'http://localhost:8080',
    'http://api.localhost/v1',
    'http://127.0.0.1:3000',
    'http://10.0.0.1/admin',
    'http://172.16.5.4/metrics',
    'http://172.31.255.255/',
    'http://192.168.1.10/',
    'http://169.254.169.254/latest/meta-data/',
    'http://100.64.10.20/internal',
    'http://0.0.0.0/',
    'http://[::1]/',
    'http://[::]/',
    'http://[fe80::1]/',
    'http://[fd12:3456:789a::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://[::ffff:7f00:1]/',
    'http://user:pass@example.com/api',
    'ftp://example.com/file',
  ];
  for (const url of blockedInputs) {
    assert.throws(() => validateRouterUrl(url, 'Test URL'), `Expected block for ${url}`);
  }

  assert.equal(isBlockedNetworkHost('metadata.google.internal.'), true);
  assert.equal(validateRouterUrl('https://172.32.0.1/v1').hostname, '172.32.0.1');
  assert.equal(validateRouterUrl('https://api.openai.com/v1').hostname, 'api.openai.com');
});

test('fetchWebPageTool validates redirect hops manually and blocks redirects to private hosts', async () => {
  await assert.rejects(() => fetchWebPageTool('http://127.0.0.1:8080/secret'), /loopback or private/i);

  await withMockedFetch(async (url) => {
    if (url === 'https://public.example.com/start') {
      return new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data/' } });
    }
    throw new Error(`Unexpected fetch to ${url}`);
  }, async () => {
    await assert.rejects(() => fetchWebPageTool('https://public.example.com/start'), /loopback or private/i);
  });

  await withMockedFetch(async (url) => {
    if (url === 'https://public.example.com/old') {
      return new Response(null, { status: 301, headers: { location: '/final' } });
    }
    if (url === 'https://public.example.com/final') {
      return new Response('<html><head><title>Safe Page</title></head><body><p>Hello world &amp; friends</p></body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    }
    throw new Error(`Unexpected fetch to ${url}`);
  }, async () => {
    const result = await fetchWebPageTool('https://public.example.com/old');
    assert.equal(result.output.title, 'Safe Page');
    assert.equal(result.output.finalUrl, 'https://public.example.com/final');
    assert.match(String(result.output.excerpt), /Hello world & friends/);
  });
});

test('normalizeWorkspacePath blocks traversal and normalizes valid paths', () => {
  assert.equal(normalizeWorkspacePath('notes/todo.md'), '/workspace/notes/todo.md');
  assert.equal(normalizeWorkspacePath('/workspace//src/app.ts'), '/workspace/src/app.ts');
  assert.throws(() => normalizeWorkspacePath('../etc/passwd'), /Invalid path segment/);
  assert.throws(() => normalizeWorkspacePath('a\\b.txt'), /Invalid path segment/);
  assert.throws(() => normalizeWorkspacePath('   '), /cannot be empty/);
});

test('verifyMinimumAge enforces valid calendar dates and 13+ check', () => {
  assert.equal(verifyMinimumAge('2020-02-30').valid, false);
  assert.equal(verifyMinimumAge('2999-01-01').valid, false);
  const youngYear = new Date().getUTCFullYear() - 10;
  const under = verifyMinimumAge(`${youngYear}-01-01`);
  assert.deepEqual({ valid: under.valid, allowed: under.allowed }, { valid: true, allowed: false });
  const adult = verifyMinimumAge('2000-01-15');
  assert.equal(adult.valid && adult.allowed, true);
});

test('normalizeUrlEntry and sanitizeWorkspaceLog strip tracking params and large payloads', () => {
  const norm = normalizeUrlEntry('https://www.Example.com/docs/?utm_source=x&fbclid=123&page=2#top)');
  assert.equal(norm?.domain, 'example.com');
  assert.equal(norm?.normalizedUrl, 'https://www.example.com/docs?page=2');
  assert.equal(normalizeUrlEntry('javascript:alert(1)'), null);

  const redacted = sanitizeLogText('Summary ```json {"secret":"abc"} ``` body="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"');
  assert.match(redacted, /\[structured payload omitted\]/);
  assert.match(redacted, /body: "\[redacted\]"/);
  assert.deepEqual(extractKeywords('Check Gmail inbox cleanup pipeline').slice(0, 4), ['check', 'gmail', 'inbox', 'cleanup']);
});
