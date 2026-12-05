import { callMcpServerTool, getConfiguredMcpServers, listMcpServerTools } from '../mcpClient/mcpClient.ts';

const PUBLIC_FETCH_UA = 'LilygptBot/1.0 (+https://lilygpt.currenchanalt.workers.dev)';

function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return true;
  if (host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80')) return true;
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!ipv4) return false;
  const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;/gi, "'");
}

function extractReadableText(htmlOrText: string, contentType: string): { title: string; text: string } {
  if (!/html/i.test(contentType)) {
    return { title: '', text: htmlOrText.replace(/\r\n/g, '\n').trim() };
  }
  const titleMatch = htmlOrText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ').trim()) : '';
  const cleaned = htmlOrText
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article|blockquote)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  const text = decodeHtmlEntities(cleaned).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();
  return { title, text };
}

async function tryMcpExtractFallback(targetUrl: string, hostname: string) {
  for (const server of getConfiguredMcpServers()) {
    try {
      const tools = await listMcpServerTools(server);
      const useTool = tools.find((t) => t.name === 'use_tool' && !t.requiresApproval);
      if (!useTool) continue;
      const out = await callMcpServerTool(server, 'use_tool', {
        name: 'web_extract',
        arguments: { urls: [targetUrl], max_chars: 14000 },
      });
      if (out.isError || !out.text.trim()) continue;
      const excerpt = out.text.slice(0, 14000);
      return {
        output: { url: targetUrl, finalUrl: targetUrl, title: hostname, contentType: 'text/markdown', truncated: out.text.length > excerpt.length, excerpt },
        summary: `Extracted webpage via MCP (${excerpt.length} chars)`,
        source: { title: hostname, url: targetUrl },
      };
    } catch {
      // Try next MCP server.
    }
  }
  return null;
}

export async function fetchWebPageTool(rawUrl: string): Promise<{
  output: Record<string, unknown>;
  summary: string;
  source?: { title: string; url: string };
}> {
  let parsed: URL;
  try { parsed = new URL(rawUrl.trim()); } catch { throw new Error('Please provide a valid http:// or https:// URL.'); }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('Only http:// and https:// web links can be read.');
  if (isBlockedHostname(parsed.hostname)) throw new Error('Private, loopback, and local network addresses are blocked.');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(parsed.toString(), {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': PUBLIC_FETCH_UA,
        Accept: 'text/html,text/plain,application/json,text/markdown;q=0.9,*/*;q=0.5',
      },
    });
    if (!res.ok) {
      if (res.status === 403 || res.status === 429) {
        const mcpFallback = await tryMcpExtractFallback(parsed.toString(), parsed.hostname);
        if (mcpFallback) return mcpFallback;
      }
      throw new Error(`Webpage returned HTTP ${res.status}.`);
    }
    const finalParsed = new URL(res.url || parsed.toString());
    if (isBlockedHostname(finalParsed.hostname)) throw new Error('Redirect target resolves to a blocked private host.');

    const contentType = res.headers.get('content-type') ?? 'text/plain';
    const rawText = (await res.text()).slice(0, 220000);
    const { title, text } = extractReadableText(rawText, contentType);
    const excerpt = text.slice(0, 14000);
    const finalTitle = title || finalParsed.hostname;
    return {
      output: { url: parsed.toString(), finalUrl: finalParsed.toString(), title: finalTitle, contentType, truncated: text.length > excerpt.length, excerpt },
      summary: `Read webpage "${finalTitle}" (${excerpt.length} chars)`,
      source: { title: finalTitle, url: finalParsed.toString() },
    };
  } finally {
    clearTimeout(timeout);
  }
}
