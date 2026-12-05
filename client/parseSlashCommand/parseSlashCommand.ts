import type { GmailCleanupCategory } from '../agentTypes/agentTypes.ts';
import { type ParsedMcpCommand, parseMcpSlashTokens } from '../executeMcpSlashCommand/executeMcpSlashCommand.ts';
import { type ParsedTelegramCommand, parseTelegramSlashTokens } from '../telegram/telegramSlashCommand.ts';

export interface SlashCommandEntry { id: string; command: string; template: string; summary: string; }

export const SLASH_COMMAND_CATALOG: SlashCommandEntry[] = [
  { id: 'delete-mail', command: '/delete mail', template: '/delete mail: Age:oldest : mail_count:maximum', summary: 'Move oldest 30d+ mail (up to 1000) to Trash via Approval' },
  { id: 'mail-scan', command: '/mail scan', template: '/mail scan age:oldest count:20', summary: 'Scan Gmail without changing messages' },
  { id: 'mail-trash', command: '/mail trash', template: '/mail trash age:oldest count:20', summary: 'Preview oldest 30d+ mail & Approve to Trash' },
  { id: 'mail-purge', command: '/mail purge-trash', template: '/mail purge-trash age:30d count:25', summary: 'Permanently delete Trash items after Approval' },
  { id: 'mail-send', command: '/mail send', template: '/mail send to: subject:"" body:""', summary: 'Prepare an outbound Gmail message for Approval' },
  { id: 'mail-draft', command: '/mail draft', template: '/mail draft to: subject:"" body:""', summary: 'Save a Gmail draft after Approval' },
  { id: 'mail-reply', command: '/mail reply', template: '/mail reply thread: to: subject:"" body:""', summary: 'Reply to a Gmail thread after Approval' },
  { id: 'mcp-tools', command: '/mcp tools', template: '/mcp tools', summary: 'List live tools from configured external MCP servers' },
  { id: 'mcp-call', command: '/mcp call', template: '/mcp call ', summary: 'Run a tool on a configured external MCP server' },
  { id: 'telegram-status', command: '/telegram status', template: '/telegram status', summary: 'Check live Telegram bot and chat pairing status' },
  { id: 'telegram-send', command: '/telegram send', template: '/telegram send title:"Update" body:""', summary: 'Prepare a Telegram message for Approve & Run' },
  { id: 'weather', command: '/weather', template: '/weather ', summary: 'Daily weather forecast in °C (uses saved location if blank)' },
  { id: 'agenda', command: '/agenda', template: '/agenda days:7', summary: 'List upcoming Google Calendar events' },
  { id: 'tasks', command: '/tasks', template: '/tasks ', summary: 'List open Google Tasks' },
  { id: 'help', command: '/help', template: '/help', summary: 'Show all slash commands and examples' },
];

export type ParsedSlashCommand =
  | ParsedMcpCommand
  | ParsedTelegramCommand
  | { kind: 'help' }
  | { kind: 'weather'; city?: string }
  | { kind: 'agenda'; days: number; query?: string }
  | { kind: 'tasks'; showCompleted: boolean; count: number }
  | { kind: 'mail-scan' | 'mail-trash' | 'mail-purge-trash'; categories: GmailCleanupCategory[]; customFilter: string; sort: 'newest' | 'oldest'; count: number; displayQuery: string }
  | { kind: 'mail-send' | 'mail-draft'; to: string; subject: string; body: string; threadId?: string }
  | { kind: 'mail-reply'; threadId: string; to: string; subject: string; body: string };

export function isSlashCommandInput(text: string): boolean {
  return text.trimStart().startsWith('/');
}

function tokenizeArgs(input: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  for (const ch of input) {
    if (quote) {
      if (ch === quote) quote = null;
      else current += ch;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (/\s/.test(ch)) {
      if (current) { tokens.push(current); current = ''; }
    } else current += ch;
  }
  if (current) tokens.push(current);
  return tokens;
}

function splitKeyVal(token: string): { key: string; value: string } | null {
  const idx = token.indexOf(':');
  if (idx <= 0) return null;
  return { key: token.slice(0, idx).toLowerCase(), value: token.slice(idx + 1).trim() };
}

function parseCount(raw: string, maxCap = 100): number | string {
  const low = raw.toLowerCase();
  if (maxCap === 1000 && (low === 'maximum' || low === 'max')) return 1000;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > maxCap) return `count must be 1–${maxCap}${maxCap === 1000 ? ' or maximum' : ''}.`;
  return n;
}

function parseMailArgs(mode: 'mail-scan' | 'mail-trash' | 'mail-purge-trash', tokens: string[]): { ok: true; value: ParsedSlashCommand } | { ok: false; error: string } {
  const categories: GmailCleanupCategory[] = [];
  const terms: string[] = mode === 'mail-purge-trash' ? ['in:trash'] : [];
  let sort: 'newest' | 'oldest' = 'newest';
  let count: number | null = null;
  let hasFilter = false;

  for (const tok of tokens) {
    if (tok === ':') continue;
    const kv = splitKeyVal(tok);
    if (!kv || !kv.value) return { ok: false, error: `Invalid argument "${tok}". Use key:value format.` };
    const { key, value } = kv;
    if (key === 'age') {
      hasFilter = true;
      if (value.toLowerCase() === 'oldest') {
        sort = 'oldest';
        if (!terms.some((t) => /^older_than:/i.test(t))) terms.push('older_than:30d');
      } else if (/^\d+[dwmy]$/i.test(value)) terms.push(`older_than:${value.toLowerCase()}`);
      else return { ok: false, error: `Invalid age "${value}". Use oldest, 30d, 12w, 6m, or 1y.` };
    } else if (key === 'before' || key === 'after') {
      hasFilter = true;
      if (!/^\d{4}[-/]\d{2}[-/]\d{2}$/.test(value)) return { ok: false, error: `Use ${key}:YYYY-MM-DD.` };
      terms.push(`${key}:${value.replace(/-/g, '/')}`);
    } else if (key === 'category') {
      hasFilter = true;
      const cat = value.toLowerCase();
      if (cat === 'promotions') categories.push('promotions');
      else if (cat === 'spam') categories.push('spam');
      else if (cat === 'social') categories.push('socialUpdates');
      else if (cat === 'unread') terms.push('is:unread');
      else if (cat === 'trash' && mode === 'mail-scan') terms.push('in:trash');
      else return { ok: false, error: `Unsupported category "${value}". Use promotions, spam, social, or unread.` };
    } else if (key === 'from' || key === 'q') {
      hasFilter = true;
      terms.push(key === 'from' ? `from:${value}` : value);
    } else if (key === 'count' || key === 'mail_count') {
      const parsed = parseCount(value, 1000);
      if (typeof parsed === 'string') return { ok: false, error: parsed };
      count = parsed;
    } else {
      return { ok: false, error: `Unknown flag "${key}:". Supported: Age, before, after, category, from, q, mail_count.` };
    }
  }

  if (mode !== 'mail-scan' && !hasFilter && count === null) {
    return { ok: false, error: 'Specify a filter (e.g. /delete mail: Age:oldest : mail_count:maximum).' };
  }
  const finalCount = count ?? (sort === 'oldest' ? 20 : 40);
  const customFilter = terms.join(' ').trim();
  const displayQuery = [categories.join(', '), customFilter || (mode === 'mail-trash' ? '-in:trash' : '')].filter(Boolean).join(' · ') || 'in:inbox';
  return { ok: true, value: { kind: mode, categories, customFilter, sort, count: finalCount, displayQuery } };
}

export function parseSlashCommand(rawText: string): { ok: true; command: ParsedSlashCommand } | { ok: false; error: string } {
  const tokens = tokenizeArgs(rawText.trim());
  const head = (tokens[0] ?? '').toLowerCase();
  if (head === '/help') return { ok: true, command: { kind: 'help' } };
  if (head === '/mcp') return parseMcpSlashTokens(tokens.slice(1));
  if (head === '/telegram' || head === '/tg') return parseTelegramSlashTokens(tokens.slice(1));
  if (head === '/weather') {
    const first = tokens[1];
    const kv = first ? splitKeyVal(first) : null;
    const city = kv?.key === 'city' ? kv.value : tokens.slice(1).join(' ').trim();
    return { ok: true, command: { kind: 'weather', city: city || undefined } };
  }
  if (head === '/agenda') {
    let days = 7;
    let query: string | undefined;
    for (const tok of tokens.slice(1)) {
      const kv = splitKeyVal(tok);
      if (!kv) return { ok: false, error: `Use days:N or q:"keyword" (got "${tok}").` };
      if (kv.key === 'days') {
        const n = Number(kv.value);
        if (!Number.isInteger(n) || n < 1 || n > 60) return { ok: false, error: 'days must be 1–60.' };
        days = n;
      } else if (kv.key === 'q') query = kv.value;
      else return { ok: false, error: `Unknown flag "${kv.key}:" for /agenda.` };
    }
    return { ok: true, command: { kind: 'agenda', days, query } };
  }
  if (head === '/tasks') {
    let showCompleted = false;
    let count = 30;
    for (const tok of tokens.slice(1)) {
      const kv = splitKeyVal(tok);
      if (!kv) return { ok: false, error: `Use completed:true or count:N (got "${tok}").` };
      if (kv.key === 'completed') showCompleted = kv.value.toLowerCase() === 'true';
      else if (kv.key === 'count') {
        const p = parseCount(kv.value, 100);
        if (typeof p === 'string') return { ok: false, error: p };
        count = p;
      } else return { ok: false, error: `Unknown flag "${kv.key}:" for /tasks.` };
    }
    return { ok: true, command: { kind: 'tasks', showCompleted, count } };
  }
  if (head === '/delete') {
    const target = (tokens[1] ?? '').replace(/:$/, '').toLowerCase();
    if (target !== 'mail') return { ok: false, error: 'Use /delete mail: Age:oldest : mail_count:maximum' };
    const parsed = parseMailArgs('mail-trash', tokens.slice(2));
    return parsed.ok ? { ok: true, command: parsed.value } : parsed;
  }
  if (head === '/mail') {
    const sub = (tokens[1] ?? '').toLowerCase();
    const rest = tokens.slice(2);
    if (sub === 'scan' || sub === 'trash' || sub === 'purge-trash') {
      const parsed = parseMailArgs(`mail-${sub}`, rest);
      return parsed.ok ? { ok: true, command: parsed.value } : parsed;
    }
    if (sub === 'send' || sub === 'draft' || sub === 'reply') {
      const fields: Record<string, string> = {};
      for (const tok of rest) {
        const kv = splitKeyVal(tok);
        if (!kv) return { ok: false, error: `Use key:value syntax (got "${tok}").` };
        fields[kv.key] = kv.value;
      }
      if (!fields.to?.includes('@')) return { ok: false, error: `Valid to:<email> is required for /mail ${sub}.` };
      if (!fields.body) return { ok: false, error: `body:"..." is required for /mail ${sub}.` };
      if (sub === 'reply') {
        if (!fields.thread) return { ok: false, error: 'thread:<threadId> is required for /mail reply.' };
        return { ok: true, command: { kind: 'mail-reply', threadId: fields.thread, to: fields.to, subject: fields.subject || '(No subject)', body: fields.body } };
      }
      return { ok: true, command: { kind: `mail-${sub}`, to: fields.to, subject: fields.subject || '(No subject)', body: fields.body, threadId: fields.thread } };
    }
    return { ok: false, error: 'Unknown /mail action. Use scan, trash, purge-trash, send, draft, or reply.' };
  }
  return { ok: false, error: `Unknown command "${head}". Type /help to see all supported commands.` };
}
