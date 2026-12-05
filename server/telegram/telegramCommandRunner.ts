import { manageProviderPools } from '../manageProviderPools/manageProviderPools.ts';
import { callMcpServerTool, getConfiguredMcpServers, listMcpServerTools } from '../mcpClient/mcpClient.ts';
import { listLilygptMcpTools } from '../mcpServerTools/mcpServerTools.ts';
import { syncProviderPools } from '../syncProviderPools/syncProviderPools.ts';
import { sendTelegramReplyChunks } from './telegramApiClient.ts';
import { stageTelegramMcpApproval } from './telegramApprovalStore.ts';
import { recallTelegramMemoryContext } from './telegramCloudSync.ts';
import { executeTelegramStatusTool } from './telegramStatusTool.ts';
import { saveTelegramTurns } from './telegramStore.ts';

function tokenize(input: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quote: '"' | "'" | null = null;
  for (const ch of input) {
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (/\s/.test(ch)) {
      if (cur) { out.push(cur); cur = ''; }
    } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

function coerceValue(raw: string): unknown {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(raw)) return Number(raw);
  return raw;
}

async function fetchWeatherMarkdown(city: string): Promise<string> {
  const query = city.trim() || 'Manila';
  const geoRes = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=1&language=en&format=json`,
    { signal: AbortSignal.timeout(7000) }
  );
  if (!geoRes.ok) throw new Error(`Weather geocoding failed (${geoRes.status}).`);
  const geo = (await geoRes.json()) as { results?: Array<{ name: string; country?: string; latitude: number; longitude: number }> };
  const hit = geo.results?.[0];
  if (!hit) return `No weather location found for **${query}**. Try \`/weather Tokyo\`.`;

  const wRes = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${hit.latitude}&longitude=${hit.longitude}` +
      '&current=temperature_2m,apparent_temperature,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1',
    { signal: AbortSignal.timeout(7000) }
  );
  if (!wRes.ok) throw new Error(`Weather forecast failed (${wRes.status}).`);
  const data = (await wRes.json()) as {
    current?: { temperature_2m?: number; apparent_temperature?: number; wind_speed_10m?: number };
    daily?: { temperature_2m_max?: number[]; temperature_2m_min?: number[]; precipitation_probability_max?: number[] };
  };
  const loc = [hit.name, hit.country].filter(Boolean).join(', ');
  return [
    `🌤 **Weather · ${loc}**`,
    `- **Now:** ${data.current?.temperature_2m ?? '?'}°C (feels like ${data.current?.apparent_temperature ?? '?'}°C)`,
    `- **Range:** ${data.daily?.temperature_2m_min?.[0] ?? '?'}°C – ${data.daily?.temperature_2m_max?.[0] ?? '?'}°C`,
    `- **Rain chance:** ${data.daily?.precipitation_probability_max?.[0] ?? 0}% · **Wind:** ${data.current?.wind_speed_10m ?? 0} km/h`,
  ].join('\n');
}

export async function runTelegramBotCommand(params: {
  uid: string;
  chatId: string;
  botToken: string;
  text: string;
}): Promise<{ handled: boolean; replyText?: string }> {
  const tokens = tokenize(params.text.trim());
  const head = (tokens[0] ?? '').split('@')[0].toLowerCase();

  if (head === '/help') {
    const reply = [
      '🤖 **Lilygpt Telegram Control**',
      '',
      '- `/status` — Bot pairing, Router/Gemini, MCP & Memory status',
      '- `/weather <city>` — Celsius weather forecast',
      '- `/memory <topic>` — Search Lilygpt cloud memories & research',
      '- `/mcp tools` — List external MCP server tools',
      '- `/mcp call <tool> key:value` — Run or approve an external MCP tool',
      '- `/clear` — Reset short-term Telegram chat context',
      '- Send a photo (with optional question or `/json [fields]`) — Image recognition & `.json` export',
      '',
      'Or simply send any normal message to chat with Lilygpt (with AI, Web Search, Memory & MCP)!',
    ].join('\n');
    await sendTelegramReplyChunks(params.botToken, params.chatId, reply);
    return { handled: true, replyText: reply };
  }

  if (head === '/clear') {
    await saveTelegramTurns(params.chatId, []);
    const reply = '🧹 Cleared short-term Telegram conversation memory.';
    await sendTelegramReplyChunks(params.botToken, params.chatId, reply);
    return { handled: true, replyText: reply };
  }

  if (head === '/status') {
    await syncProviderPools(params.uid, true);
    const tg = await executeTelegramStatusTool(params.uid);
    const routers = manageProviderPools({ mode: 'count', provider: 'router', uid: params.uid }).count;
    const geminis = manageProviderPools({ mode: 'count', provider: 'gemini', uid: params.uid }).count;
    const mcps = manageProviderPools({ mode: 'count', provider: 'mcp', uid: params.uid }).count;
    const reply = [
      '📡 **Lilygpt System Status**',
      `- **Telegram:** ${tg.summary}`,
      `- **AI Backends:** ${routers} Router slot(s), ${geminis} Gemini slot(s)`,
      `- **External MCP Servers:** ${mcps}`,
      `- **Inbound /mcp Tools:** ${listLilygptMcpTools().length} read-only tools`,
    ].join('\n');
    await sendTelegramReplyChunks(params.botToken, params.chatId, reply);
    return { handled: true, replyText: reply };
  }

  if (head === '/weather') {
    const reply = await fetchWeatherMarkdown(tokens.slice(1).join(' '));
    await sendTelegramReplyChunks(params.botToken, params.chatId, reply);
    return { handled: true, replyText: reply };
  }

  if (head === '/memory') {
    const q = tokens.slice(1).join(' ').trim();
    if (!q) {
      await sendTelegramReplyChunks(params.botToken, params.chatId, 'Usage: `/memory <topic or keywords>`');
      return { handled: true };
    }
    const found = await recallTelegramMemoryContext(params.uid, q);
    const reply = found ? `🧠 **Memory Recall for "${q}"**\n\n${found}` : `No cloud memories matched **${q}**.`;
    await sendTelegramReplyChunks(params.botToken, params.chatId, reply);
    return { handled: true, replyText: reply };
  }

  if (head === '/mcp') {
    await syncProviderPools(params.uid, true);
    const servers = getConfiguredMcpServers(params.uid);
    if (servers.length === 0) {
      await sendTelegramReplyChunks(params.botToken, params.chatId, 'No external MCP servers configured in Settings > Server Env.');
      return { handled: true };
    }
    const sub = (tokens[1] ?? 'tools').toLowerCase();
    if (sub === 'tools' || sub === 'list') {
      const results = await Promise.all(
        servers.map(async (s) => {
          try {
            const tools = await listMcpServerTools(s);
            return [`**${s.label}**`, ...tools.map((t) => `- \`${t.name}\` (${t.requiresApproval ? 'Approve' : 'Read'})`)].join('\n');
          } catch (e) {
            return `**${s.label}**: Error — ${e instanceof Error ? e.message : 'failed'}`;
          }
        })
      );
      const reply = ['🔌 **External MCP Tools**', '', ...results].join('\n');
      await sendTelegramReplyChunks(params.botToken, params.chatId, reply);
      return { handled: true, replyText: reply };
    }
    if (sub === 'call') {
      const toolName = (tokens[2] ?? '').trim();
      if (!toolName) {
        await sendTelegramReplyChunks(params.botToken, params.chatId, 'Usage: `/mcp call <toolName> key:value`');
        return { handled: true };
      }
      const args: Record<string, unknown> = {};
      for (const tok of tokens.slice(3)) {
        const idx = tok.indexOf(':');
        if (idx > 0) args[tok.slice(0, idx).trim()] = coerceValue(tok.slice(idx + 1).trim());
      }
      const all = (await Promise.all(servers.map((s) => listMcpServerTools(s).catch(() => [])))).flat();
      const hit = all.find((t) => t.name.toLowerCase() === toolName.toLowerCase());
      if (!hit) {
        await sendTelegramReplyChunks(params.botToken, params.chatId, `Tool \`${toolName}\` not found. Run \`/mcp tools\`.`);
        return { handled: true };
      }
      if (hit.requiresApproval) {
        await stageTelegramMcpApproval({
          uid: params.uid, chatId: params.chatId, botToken: params.botToken,
          serverId: hit.serverId, serverLabel: hit.serverLabel, toolName: hit.name, args,
        });
        return { handled: true, replyText: `Staged MCP approval for ${hit.name}` };
      }
      const srv = servers.find((s) => s.id === hit.serverId)!;
      const out = await callMcpServerTool(srv, hit.name, args);
      const reply = `🔌 **${out.serverLabel}:${out.toolName}**\n\n\`\`\`\n${out.text.slice(0, 2800)}\n\`\`\``;
      await sendTelegramReplyChunks(params.botToken, params.chatId, reply);
      return { handled: true, replyText: reply };
    }
  }

  return { handled: false };
}
