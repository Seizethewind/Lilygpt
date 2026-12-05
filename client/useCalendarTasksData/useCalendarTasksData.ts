import { useCallback, useEffect, useState } from 'react';
import type { GoogleAccountState, WorkspaceConfirmRequest } from '../agentTypes/agentTypes.ts';
import type { CalendarEventItem, GoogleTaskItem } from '../assistantSuiteTypes/assistantSuiteTypes.ts';
import {
  completeGoogleTask,
  createCalendarEvent,
  createGoogleTask,
  listCalendarEvents,
  listGoogleTasks,
} from '../googleCalendarTasksService/googleCalendarTasksService.ts';

export function useCalendarTasksData(params: {
  account: GoogleAccountState;
  getAccessToken: () => string | null;
  invalidateToken: () => void;
  onRequestConfirm: (req: WorkspaceConfirmRequest) => void;
}) {
  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [tasks, setTasks] = useState<GoogleTaskItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const loadAgenda = useCallback(async () => {
    const token = params.getAccessToken();
    if (!token) return;
    setLoading(true);
    setErrorText(null);
    try {
      const [ev, tk] = await Promise.all([
        listCalendarEvents({ token, maxResults: 8 }),
        listGoogleTasks({ token, showCompleted: false, maxResults: 12 }),
      ]);
      setEvents(ev);
      setTasks(tk);
    } catch (err) {
      if (err instanceof Error && err.message === 'GOOGLE_TOKEN_EXPIRED') {
        params.invalidateToken();
        setErrorText('Google access token expired. Re-sign in from Settings > Account.');
      } else {
        setErrorText(err instanceof Error ? err.message : 'Failed to load Calendar and Tasks.');
      }
    } finally {
      setLoading(false);
    }
  }, [params]);

  useEffect(() => {
    if (params.account.hasToken) void loadAgenda();
  }, [params.account.hasToken, loadAgenda]);

  const confirmCreateEvent = (summary: string, startIso: string, onDone: () => void) => {
    const token = params.getAccessToken();
    if (!token || !summary) return;
    params.onRequestConfirm({
      title: 'Create Calendar Event',
      summary: `Add "${summary}" to your primary Google Calendar.`,
      details: [`Start: ${new Date(startIso).toLocaleString()}`],
      confirmLabel: 'Create Event',
      onConfirm: async () => {
        await createCalendarEvent({ token, summary, startIso });
        onDone();
        await loadAgenda();
      },
    });
  };

  const confirmCreateTask = (title: string, dueIso: string | undefined, onDone: () => void) => {
    const token = params.getAccessToken();
    if (!token || !title) return;
    params.onRequestConfirm({
      title: 'Add Google Task',
      summary: `Create task "${title}" in your default Google Tasks list.`,
      details: dueIso ? [`Due: ${dueIso}`] : ['No due date'],
      confirmLabel: 'Add Task',
      onConfirm: async () => {
        await createGoogleTask({ token, title, dueIso });
        onDone();
        await loadAgenda();
      },
    });
  };

  const confirmCompleteTask = (task: GoogleTaskItem) => {
    const token = params.getAccessToken();
    if (!token) return;
    params.onRequestConfirm({
      title: 'Complete Task',
      summary: `Mark "${task.title}" as completed in Google Tasks.`,
      details: task.due ? [`Due: ${task.due.slice(0, 10)}`] : [],
      confirmLabel: 'Complete',
      onConfirm: async () => {
        await completeGoogleTask({ token, taskId: task.id, completed: true });
        await loadAgenda();
      },
    });
  };

  return {
    events,
    tasks,
    loading,
    errorText,
    loadAgenda,
    confirmCreateEvent,
    confirmCreateTask,
    confirmCompleteTask,
  };
}
