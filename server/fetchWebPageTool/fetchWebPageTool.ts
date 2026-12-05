import { callMcpServerTool, getConfiguredMcpServers, listMcpServerTools } from '../mcpClient/mcpClient.ts';
import { validateRouterUrl } from '../validateRouterUrl/validateRouterUrl.ts';

const PUBLIC_FETCH_UA = 'LilygptBot/1.0 (+https://lilygpt.currenchanalt.workers.dev)';
const MAX_REDIRECT_HOPS = 5;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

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

async function tryMcpExtractFallback(targetUrl: string, hostname: string, uid?: string) {
  for (const server of getConfiguredMcpServers(uid)) {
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

async function fetchWithSafeRedirects(initialUrl: URL, signal: AbortSignal): Promise<{ res: Response; finalUrl: URL }> {
  let current = initialUrl;
  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
    const res = await fetch(current.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal,
      headers: {
        'User-Agent': PUBLIC_FETCH_UA,
        Accept: 'text/html,text/plain,application/json,text/markdown;q=0.9,*/*;q=0.5',
      },
    });
    if (!REDIRECT_STATUSES.has(res.status)) {
      const resolved = res.url ? validateRouterUrl(res.url, 'Resolved webpage URL') : current;
      return { res, finalUrl: resolved };
    }
    await res.body?.cancel().catch(() => {});
    const location = res.headers.get('location');
    if (!location) throw new Error(`Webpage returned HTTP ${res.status} without a redirect location.`);
    if (hop === MAX_REDIRECT_HOPS) throw new Error('Too many redirects while fetching webpage.');
    current = validateRouterUrl(new URL(location, current).toString(), 'Redirect target URL');
  }
  throw new Error('Too many redirects while fetching webpage.');
}

export async function fetchWebPageTool(rawUrl: string, uid?: string): Promise<{
  output: Record<string, unknown>;
  summary: string;
  source?: { title: string; url: string };
}> {
  const initialParsed = validateRouterUrl(rawUrl, 'Webpage URL');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const { res, finalUrl } = await fetchWithSafeRedirects(initialParsed, controller.signal);
    if (!res.ok) {
      if (res.status === 403 || res.status === 429) {
        const mcpFallback = await tryMcpExtractFallback(finalUrl.toString(), finalUrl.hostname, uid);
        if (mcpFallback) return mcpFallback;
      }
      throw new Error(`Webpage returned HTTP ${res.status}.`);
    }

    const contentType = res.headers.get('content-type') ?? 'text/plain';
    const rawText = (await res.text()).slice(0, 220000);
    const { title, text } = extractReadableText(rawText, contentType);
    const excerpt = text.slice(0, 14000);
    const finalTitle = title || finalUrl.hostname;
    return {
      output: { url: initialParsed.toString(), finalUrl: finalUrl.toString(), title: finalTitle, contentType, truncated: text.length > excerpt.length, excerpt },
      summary: `Read webpage "${finalTitle}" (${excerpt.length} chars)`,
      source: { title: finalTitle, url: finalUrl.toString() },
    };
  } finally {
    clearTimeout(timeout);
  }
}
