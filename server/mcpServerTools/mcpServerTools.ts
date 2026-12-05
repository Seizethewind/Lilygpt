import { evaluateMathExpression } from '../evaluateMathExpression/evaluateMathExpression.ts';
import { executeTelegramStatusTool } from '../telegram/telegramStatusTool.ts';
import { fetchWebPageTool } from '../fetchWebPageTool/fetchWebPageTool.ts';
import { generateGeminiEmbedding } from '../generateGeminiEmbedding/generateGeminiEmbedding.ts';
import type { HistoryCategory, RecalledMatchRow } from '../historyTypes/historyTypes.ts';
import { fetchHistoryCategoryCounts, queryHistoryCategory } from '../querySupabaseHistory/querySupabaseHistory.ts';
import { sanitizeLogText } from '../sanitizeWorkspaceLog/sanitizeWorkspaceLog.ts';
import { getSupabaseConfig, supabaseRpc } from '../supabaseClient/supabaseClient.ts';
import { syncProviderPools } from '../syncProviderPools/syncProviderPools.ts';

interface PublicMcpToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: { readOnlyHint: true; destructiveHint: false };
}

const PUBLIC_TOOLS: PublicMcpToolDef[] = [
  {
    name: 'lilygpt_status',
    description: 'Check Lilygpt MCP server health, version, and memory/history availability.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true, destructiveHint: false },
  },
  {
    name: 'lilygpt_math',
    description: 'Evaluate an arithmetic expression (+, -, *, /, %, ^, parentheses) safely.',
    inputSchema: {
      type: 'object',
      properties: { expression: { type: 'string', description: 'Math expression to evaluate.' } },
      required: ['expression'],
    },
    annotations: { readOnlyHint: true, destructiveHint: false },
  },
  {
    name: 'lilygpt_fetch_webpage',
    description: 'Fetch and extract readable text from a public http:// or https:// webpage (SSRF-guarded).',
    inputSchema: {
      type: 'object',
      properties: { url: { type: 'string', description: 'Public http/https URL.' } },
      required: ['url'],
    },
    annotations: { readOnlyHint: true, destructiveHint: false },
  },
  {
    name: 'lilygpt_weather',
    description: 'Fetch current and daily weather forecast in Celsius for a city or coordinates.',
    inputSchema: {
      type: 'object',
      properties: {
        city: { type: 'string', description: 'City name (e.g. "Tokyo" or "Seattle").' },
        latitude: { type: 'number', description: 'Optional latitude (-90 to 90).' },
        longitude: { type: 'number', description: 'Optional longitude (-180 to 180).' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false },
  },
  {
    name: 'lilygpt_memory_recall',
    description: 'Search Lilygpt semantic memories and past research scoped to the configured owner UID.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Topic or keywords to recall.' },
        limit: { type: 'number', description: 'Max items (1-10, default 5).' },
      },
      required: ['query'],
    },
    annotations: { readOnlyHint: true, destructiveHint: false },
  },
  {
    name: 'lilygpt_history_summary',
    description: 'List recent Lilygpt history counts or entries (chats, research, successful, errors, verified, urls).',
    inputSchema: {
      type: 'object',
      properties: {
        category: { type: 'string', enum: ['chats', 'research', 'successful', 'errors', 'verified', 'urls'] },
        query: { type: 'string', description: 'Optional text filter.' },
        limit: { type: 'number', description: 'Max records (1-20, default 8).' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false },
  },
  {
    name: 'lilygpt_telegram_status',
    description: 'Check read-only Telegram notification bot and pairing status for the configured owner UID.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true, destructiveHint: false },
  },
];

export function listLilygptMcpTools(): PublicMcpToolDef[] {
  return PUBLIC_TOOLS;
}

async function fetchCelsiusWeather(args: Record<string, unknown>): Promise<Record<string, unknown>> {
  let lat = typeof args.latitude === 'number' ? args.latitude : undefined;
  let lon = typeof args.longitude === 'number' ? args.longitude : undefined;
  let label = typeof args.city === 'string' ? args.city.trim() : '';

  if (lat === undefined || lon === undefined || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    if (!label) throw new Error('Provide either "city" or "latitude" and "longitude".');
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(label)}&count=1&language=en&format=json`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (!geoRes.ok) throw new Error(`Geocoding failed (${geoRes.status}).`);
    const geo = (await geoRes.json()) as { results?: Array<{ name: string; country?: string; latitude: number; longitude: number }> };
    const hit = geo.results?.[0];
    if (!hit) throw new Error(`No location found for "${label}".`);
    lat = hit.latitude;
    lon = hit.longitude;
    label = [hit.name, hit.country].filter(Boolean).join(', ');
  }

  const res = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(String(lat))}&longitude=${encodeURIComponent(String(lon))}` +
      '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1',
    { signal: AbortSignal.timeout(8000) }
  );
  if (!res.ok) throw new Error(`Weather API failed (${res.status}).`);
  const data = (await res.json()) as Record<string, unknown>;
  return { location: label || `${lat}, ${lon}`, unit: 'celsius', current: data.current ?? null, daily: data.daily ?? null };
}

export async function executeLilygptMcpTool(
  toolName: string,
  args: Record<string, unknown>,
  ownerUid: string | null
): Promise<Record<string, unknown>> {
  if (toolName === 'lilygpt_status') {
    return {
      service: 'lilygpt',
      version: '0.1.0',
      supabaseConfigured: getSupabaseConfig().configured,
      memoryOwnerConfigured: Boolean(ownerUid),
      tools: PUBLIC_TOOLS.map((t) => t.name),
    };
  }
  if (toolName === 'lilygpt_math') {
    return evaluateMathExpression(String(args.expression ?? ''));
  }
  if (toolName === 'lilygpt_fetch_webpage') {
    await syncProviderPools(ownerUid ?? undefined);
    return (await fetchWebPageTool(String(args.url ?? ''), ownerUid ?? undefined)).output;
  }
  if (toolName === 'lilygpt_weather') {
    return fetchCelsiusWeather(args);
  }
  if (toolName === 'lilygpt_telegram_status') {
    return (await executeTelegramStatusTool(ownerUid)).output;
  }
  if (toolName === 'lilygpt_memory_recall' || toolName === 'lilygpt_history_summary') {
    if (!getSupabaseConfig().configured || !ownerUid) {
      return {
        configured: false,
        message: 'Supabase memory/history lookup requires SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and an MCP owner UID.',
      };
    }
    if (toolName === 'lilygpt_memory_recall') {
      await syncProviderPools(ownerUid);
      const query = sanitizeLogText(String(args.query ?? ''), 400);
      const limit = Math.min(10, Math.max(1, Number(args.limit ?? 5) || 5));
      const embedding = query ? await generateGeminiEmbedding(query, ownerUid) : null;
      const items = await supabaseRpc<RecalledMatchRow[]>('match_lily_memories_and_research', {
        p_user_id: ownerUid,
        p_query: query,
        p_embedding: embedding ? `[${embedding.join(',')}]` : null,
        p_limit: limit,
      });
      return { configured: true, count: Array.isArray(items) ? items.length : 0, items: items ?? [] };
    }
    const category = (typeof args.category === 'string' ? args.category : 'research') as HistoryCategory;
    const limit = Math.min(20, Math.max(1, Number(args.limit ?? 8) || 8));
    const [counts, items] = await Promise.all([
      fetchHistoryCategoryCounts(ownerUid),
      queryHistoryCategory(ownerUid, category, String(args.query ?? ''), limit),
    ]);
    return { configured: true, category, counts, items };
  }
  throw new Error(`Unknown Lilygpt MCP tool: ${toolName}`);
}
