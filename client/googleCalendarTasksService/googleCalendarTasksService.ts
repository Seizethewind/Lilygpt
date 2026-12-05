import type { CalendarEventItem, GoogleTaskItem } from '../assistantSuiteTypes/assistantSuiteTypes.ts';

const CALENDAR_API = 'https://www.googleapis.com/calendar/v3';
const TASKS_API = 'https://tasks.googleapis.com/tasks/v1';

async function googleApiFetch(url: string, token: string, label: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });
  if (res.status === 401) throw new Error('GOOGLE_TOKEN_EXPIRED');
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (res.status === 403 && /insufficient|scope|permission/i.test(errText)) {
      throw new Error(
        `Google permission needs refresh: sign out and sign back in under Settings > Account to allow ${label}.`
      );
    }
    throw new Error(errText || `${label} request failed (${res.status}).`);
  }
  return res;
}

function mapCalendarEvent(ev: Record<string, unknown>): CalendarEventItem {
  const start = (ev.start ?? {}) as { dateTime?: string; date?: string };
  const end = (ev.end ?? {}) as { dateTime?: string; date?: string };
  return {
    id: String(ev.id ?? ''),
    summary: String(ev.summary ?? '(Untitled event)'),
    start: String(start.dateTime ?? start.date ?? ''),
    end: String(end.dateTime ?? end.date ?? ''),
    location: typeof ev.location === 'string' ? ev.location : undefined,
    description: typeof ev.description === 'string' ? ev.description : undefined,
    htmlLink: typeof ev.htmlLink === 'string' ? ev.htmlLink : undefined,
  };
}

export async function listCalendarEvents(params: {
  token: string;
  timeMin?: string;
  timeMax?: string;
  maxResults?: number;
  query?: string;
}): Promise<CalendarEventItem[]> {
  const sp = new URLSearchParams({
    singleEvents: 'true',
    orderBy: 'startTime',
    timeMin: params.timeMin?.trim() || new Date().toISOString(),
    maxResults: String(Math.min(50, Math.max(1, params.maxResults ?? 20))),
  });
  if (params.timeMax?.trim()) sp.set('timeMax', params.timeMax.trim());
  if (params.query?.trim()) sp.set('q', params.query.trim());

  const res = await googleApiFetch(`${CALENDAR_API}/calendars/primary/events?${sp.toString()}`, params.token, 'Calendar');
  const data = (await res.json()) as { items?: Array<Record<string, unknown>> };
  return (data.items ?? []).map(mapCalendarEvent);
}

function buildEventTiming(startIso: string, endIso?: string) {
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(startIso.trim());
  if (isDateOnly) {
    return {
      start: { date: startIso.trim() },
      end: { date: endIso?.trim() || startIso.trim() },
    };
  }
  const startMs = Date.parse(startIso);
  const resolvedEnd =
    endIso?.trim() || (Number.isFinite(startMs) ? new Date(startMs + 3600000).toISOString() : startIso);
  return {
    start: { dateTime: startIso.trim() },
    end: { dateTime: resolvedEnd },
  };
}

export async function createCalendarEvent(params: {
  token: string;
  summary: string;
  startIso: string;
  endIso?: string;
  description?: string;
  location?: string;
}): Promise<CalendarEventItem> {
  const timing = buildEventTiming(params.startIso, params.endIso);
  const res = await googleApiFetch(`${CALENDAR_API}/calendars/primary/events`, params.token, 'Calendar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      summary: params.summary.trim() || 'Untitled Event',
      ...timing,
      ...(params.description?.trim() ? { description: params.description.trim() } : {}),
      ...(params.location?.trim() ? { location: params.location.trim() } : {}),
    }),
  });
  return mapCalendarEvent((await res.json()) as Record<string, unknown>);
}

export async function updateCalendarEvent(params: {
  token: string;
  eventId: string;
  summary?: string;
  startIso?: string;
  endIso?: string;
  description?: string;
  location?: string;
}): Promise<CalendarEventItem> {
  const patch: Record<string, unknown> = {};
  if (params.summary?.trim()) patch.summary = params.summary.trim();
  if (params.description !== undefined) patch.description = params.description;
  if (params.location !== undefined) patch.location = params.location;
  if (params.startIso?.trim()) {
    Object.assign(patch, buildEventTiming(params.startIso, params.endIso));
  }
  const res = await googleApiFetch(
    `${CALENDAR_API}/calendars/primary/events/${encodeURIComponent(params.eventId)}`,
    params.token,
    'Calendar',
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }
  );
  return mapCalendarEvent((await res.json()) as Record<string, unknown>);
}

function mapGoogleTask(item: Record<string, unknown>): GoogleTaskItem {
  return {
    id: String(item.id ?? ''),
    title: String(item.title ?? '(Untitled task)'),
    notes: typeof item.notes === 'string' ? item.notes : undefined,
    due: typeof item.due === 'string' ? item.due : undefined,
    status: item.status === 'completed' ? 'completed' : 'needsAction',
  };
}

export async function listGoogleTasks(params: {
  token: string;
  showCompleted?: boolean;
  maxResults?: number;
}): Promise<GoogleTaskItem[]> {
  const sp = new URLSearchParams({
    showCompleted: String(Boolean(params.showCompleted)),
    showHidden: String(Boolean(params.showCompleted)),
    maxResults: String(Math.min(100, Math.max(1, params.maxResults ?? 30))),
  });
  const res = await googleApiFetch(`${TASKS_API}/lists/@default/tasks?${sp.toString()}`, params.token, 'Tasks');
  const data = (await res.json()) as { items?: Array<Record<string, unknown>> };
  return (data.items ?? []).map(mapGoogleTask);
}

export async function createGoogleTask(params: {
  token: string;
  title: string;
  notes?: string;
  dueIso?: string;
}): Promise<GoogleTaskItem> {
  const body: Record<string, string> = { title: params.title.trim() || 'Untitled Task' };
  if (params.notes?.trim()) body.notes = params.notes.trim();
  if (params.dueIso?.trim()) {
    const raw = params.dueIso.trim();
    body.due = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00:00.000Z` : raw;
  }
  const res = await googleApiFetch(`${TASKS_API}/lists/@default/tasks`, params.token, 'Tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return mapGoogleTask((await res.json()) as Record<string, unknown>);
}

export async function completeGoogleTask(params: {
  token: string;
  taskId: string;
  completed?: boolean;
}): Promise<GoogleTaskItem> {
  const done = params.completed ?? true;
  const res = await googleApiFetch(
    `${TASKS_API}/lists/@default/tasks/${encodeURIComponent(params.taskId)}`,
    params.token,
    'Tasks',
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: done ? 'completed' : 'needsAction',
        completed: done ? new Date().toISOString() : null,
      }),
    }
  );
  return mapGoogleTask((await res.json()) as Record<string, unknown>);
}
