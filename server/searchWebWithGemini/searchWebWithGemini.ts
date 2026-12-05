import { executeWithGeminiKeyRing } from '../executeWithGeminiKeyRing/executeWithGeminiKeyRing.ts';
import { extractGroundingSources } from '../extractGroundingSources/extractGroundingSources.ts';
import { manageProviderPools } from '../manageProviderPools/manageProviderPools.ts';
import { callMcpServerTool, getConfiguredMcpServers, listMcpServerTools } from '../mcpClient/mcpClient.ts';
import type { ServerGroundingSource } from '../serverTypes/serverTypes.ts';

const PUBLIC_UA = 'LilygptBot/1.0 (+https://lilygpt.currenchanalt.workers.dev)';

function parseTavilySearchOutput(rawText: string): { summary: string; sources: ServerGroundingSource[] } | null {
  try {
    const parsed = JSON.parse(rawText) as {
      answer?: string;
      results?: Array<{ title?: string; url?: string; content?: string; snippet?: string }>;
    };
    const sources: ServerGroundingSource[] = (Array.isArray(parsed.results) ? parsed.results : [])
      .filter((r) => typeof r.url === 'string' && /^https?:\/\//i.test(r.url))
      .slice(0, 8)
      .map((r) => ({ title: (r.title || r.url || '').slice(0, 140), url: r.url! }));
    const snippets = (Array.isArray(parsed.results) ? parsed.results : [])
      .slice(0, 5)
      .map((r) => `- ${r.title || r.url}: ${(r.content || r.snippet || '').slice(0, 260)}`)
      .filter(Boolean);
    const summary = [parsed.answer?.trim(), ...snippets].filter(Boolean).join('\n');
    if (summary || sources.length > 0) {
      return { summary: summary || rawText.slice(0, 1500), sources };
    }
  } catch {
    if (rawText.trim()) return { summary: rawText.slice(0, 1800), sources: [] };
  }
  return null;
}

async function tryMcpWebSearch(query: string, uid?: string): Promise<{ summary: string; sources: ServerGroundingSource[] } | null> {
  const servers = getConfiguredMcpServers(uid);
  for (const server of servers) {
    try {
      const tools = await listMcpServerTools(server);
      const searchTool = tools.find((t) => t.name === 'web_search' && !t.requiresApproval);
      if (!searchTool) continue;
      const out = await callMcpServerTool(server, searchTool.name, { query });
      if (out.isError) continue;
      const parsed = parseTavilySearchOutput(out.text);
      if (parsed) return parsed;
    } catch {
      // Try next MCP server or public fallback.
    }
  }
  return null;
}

async function tryPublicSearchFallback(query: string): Promise<{ summary: string; sources: ServerGroundingSource[] }> {
  const sources: ServerGroundingSource[] = [];
  const notes: string[] = [];

  try {
    const wikiUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=4&format=json`;
    const wikiRes = await fetch(wikiUrl, { headers: { 'User-Agent': PUBLIC_UA, Accept: 'application/json' }, signal: AbortSignal.timeout(7000) });
    if (wikiRes.ok) {
      const data = (await wikiRes.json()) as { query?: { search?: Array<{ title?: string; snippet?: string }> } };
      const hits = Array.isArray(data.query?.search) ? data.query!.search! : [];
      for (const hit of hits) {
        if (!hit.title) continue;
        const pageUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(hit.title.replace(/ /g, '_'))}`;
        sources.push({ title: `${hit.title} - Wikipedia`, url: pageUrl });
      }
      if (hits[0]?.title) {
        const sumRes = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(hits[0].title)}`, {
          headers: { 'User-Agent': PUBLIC_UA, Accept: 'application/json' },
          signal: AbortSignal.timeout(7000),
        });
        if (sumRes.ok) {
          const sum = (await sumRes.json()) as { extract?: string; title?: string };
          if (sum.extract) notes.push(`Wikipedia (${sum.title || hits[0].title}): ${sum.extract.slice(0, 900)}`);
        }
      }
    }
  } catch { /* ignore */ }

  try {
    const ddgRes = await fetch(`https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`, {
      headers: { 'User-Agent': PUBLIC_UA, Accept: 'application/json' },
      signal: AbortSignal.timeout(7000),
    });
    if (ddgRes.ok) {
      const ddg = (await ddgRes.json()) as {
        AbstractText?: string; AbstractURL?: string; Heading?: string;
        RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
      };
      if (ddg.AbstractText) notes.push(ddg.AbstractText.slice(0, 700));
      if (ddg.AbstractURL) sources.push({ title: ddg.Heading || query, url: ddg.AbstractURL });
      for (const t of (ddg.RelatedTopics ?? []).slice(0, 3)) {
        if (t.FirstURL && t.Text) {
          sources.push({ title: t.Text.slice(0, 100), url: t.FirstURL });
          notes.push(`- ${t.Text.slice(0, 220)}`);
        }
      }
    }
  } catch { /* ignore */ }

  const uniqueSources = Array.from(new Map(sources.map((s) => [s.url, s])).values()).slice(0, 8);
  return {
    summary: notes.join('\n\n').trim() || `No direct results found for "${query}". Try fetch_webpage with a specific URL.`,
    sources: uniqueSources,
  };
}

export async function searchWebWithGemini(
  query: string,
  uid?: string
): Promise<{ summary: string; sources: ServerGroundingSource[] }> {
  const clean = query.trim();
  if (!clean) return { summary: 'Empty search query.', sources: [] };

  const mcpHit = await tryMcpWebSearch(clean, uid);
  if (mcpHit) return mcpHit;

  if (manageProviderPools({ mode: 'count', provider: 'gemini', uid }).count > 0) {
    try {
      const response = await executeWithGeminiKeyRing(
        (ai) =>
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: `Search the web and summarize verified facts for: ${clean}`,
            config: { tools: [{ googleSearch: {} }] },
          }),
        undefined,
        uid
      );
      return { summary: (response.text ?? '').trim() || 'No search summary returned.', sources: extractGroundingSources(response) };
    } catch { /* Fall through to public fallback */ }
  }

  return tryPublicSearchFallback(clean);
}
