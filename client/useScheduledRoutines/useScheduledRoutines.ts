import { useCallback, useEffect, useRef, useState } from 'react';
import type { RoutineCadence, ScheduledRoutine } from '../assistantSuiteTypes/assistantSuiteTypes.ts';
import type { NotificationChannelOverride, WeatherLocationPref } from '../notificationTypes/notificationTypes.ts';
import {
  isRoutineDue,
  loadScheduledRoutines,
  runScheduledRoutine,
  saveScheduledRoutines,
} from '../scheduledRoutinesStore/scheduledRoutinesStore.ts';

export function useScheduledRoutines(params: {
  isAuthorized: boolean;
  isOnline: boolean;
  hasToken: boolean;
  weatherLocation: WeatherLocationPref;
  getAccessToken: () => string | null;
  invalidateToken: () => void;
  onNotifyDigest: (
    title: string,
    detail: string,
    bullets: string[],
    channels: NotificationChannelOverride
  ) => void;
  onRunCustomPrompt: (prompt: string) => Promise<void>;
}) {
  const [routines, setRoutines] = useState<ScheduledRoutine[]>(() => loadScheduledRoutines());
  const [runningId, setRunningId] = useState<string | null>(null);
  const [routineError, setRoutineError] = useState<string | null>(null);
  const checkedRef = useRef(false);
  const paramsRef = useRef(params);
  paramsRef.current = params;

  const commit = useCallback((next: ScheduledRoutine[]) => {
    setRoutines(next);
    saveScheduledRoutines(next);
  }, []);

  const runSingleRoutine = useCallback(async (routine: ScheduledRoutine): Promise<string | null> => {
    setRunningId(routine.id);
    try {
      const latest = paramsRef.current;
      const res = await runScheduledRoutine({
        routine,
        weatherLocation: latest.weatherLocation,
        getAccessToken: latest.getAccessToken,
        invalidateToken: latest.invalidateToken,
        onNotifyDigest: latest.onNotifyDigest,
        onRunCustomPrompt: latest.onRunCustomPrompt,
      });
      setRoutines((prev) => {
        const next = prev.map((r) =>
          r.id === routine.id ? { ...r, lastRunAt: res.ranAt, lastSummary: res.summary } : r
        );
        saveScheduledRoutines(next);
        return next;
      });
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Routine execution failed.';
    } finally {
      setRunningId(null);
    }
  }, []);

  const executeRoutine = useCallback(async (routine: ScheduledRoutine) => {
    setRoutineError(null);
    const err = await runSingleRoutine(routine);
    if (err) setRoutineError(err);
  }, [runSingleRoutine]);

  useEffect(() => {
    if (!params.isAuthorized || !params.isOnline || !params.hasToken || checkedRef.current) return;
    checkedRef.current = true;
    const due = routines.filter((r) => isRoutineDue(r));
    if (due.length === 0) return;
    void (async () => {
      const errors: string[] = [];
      for (const routine of due) {
        const err = await runSingleRoutine(routine);
        if (err) errors.push(`${routine.title}: ${err}`);
      }
      if (errors.length > 0) {
        setRoutineError(errors.join(' · '));
      }
    })();
  }, [params.isAuthorized, params.isOnline, params.hasToken, routines, runSingleRoutine]);

  return {
    routines,
    runningId,
    routineError,
    executeRoutine,
    toggleRoutine: (id: string) =>
      commit(routines.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r))),
    toggleDigestEmail: (id: string) =>
      commit(routines.map((r) => (r.id === id ? { ...r, sendEmailDigest: !r.sendEmailDigest } : r))),
    toggleDigestTelegram: (id: string) =>
      commit(routines.map((r) => (r.id === id ? { ...r, sendTelegramDigest: !(r.sendTelegramDigest ?? true) } : r))),
    addCustomRoutine: (title: string, cadence: RoutineCadence, prompt: string) =>
      commit([
        {
          id: `routine-${Date.now()}`,
          title,
          cadence,
          kind: 'custom_prompt',
          prompt,
          enabled: true,
          sendEmailDigest: false,
          sendTelegramDigest: true,
        },
        ...routines,
      ]),
    deleteRoutine: (id: string) => commit(routines.filter((r) => r.id !== id)),
  };
}
