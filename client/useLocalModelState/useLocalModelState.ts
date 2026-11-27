import { useEffect, useRef, useState } from 'react';
import type { LocalModelPresetId, LocalModelState } from '../agentTypes/agentTypes.ts';
import { createLocalModelClient } from '../createLocalModelClient/createLocalModelClient.ts';
import { getLocalModelPresets } from '../getLocalModelPresets/getLocalModelPresets.ts';

export function useLocalModelState() {
  const presets = getLocalModelPresets();
  const [modelState, setModelState] = useState<LocalModelState>({
    presetId: 'qwen3-0.6b',
    status: 'idle',
    backend: null,
    progressPercent: 0,
    progressMessage: '',
  });
  const workerRef = useRef<ReturnType<typeof createLocalModelClient> | null>(null);

  useEffect(() => {
    return () => {
      workerRef.current?.dispose();
      workerRef.current = null;
    };
  }, []);

  const ensureWorker = () => {
    if (!workerRef.current) workerRef.current = createLocalModelClient();
    return workerRef.current;
  };

  const loadModel = async (overridePresetId?: LocalModelPresetId): Promise<boolean> => {
    const targetId = overridePresetId ?? modelState.presetId;
    const preset = presets.find((p) => p.id === targetId) ?? presets[0];
    setModelState({
      presetId: targetId,
      status: 'loading',
      backend: null,
      progressPercent: 5,
      progressMessage: 'Initializing worker...',
    });

    try {
      const res = await ensureWorker().loadModel(preset, (percent, message) => {
        setModelState((prev) => ({
          ...prev,
          progressPercent: percent,
          progressMessage: message,
        }));
      });
      setModelState({
        presetId: targetId,
        status: 'ready',
        backend: res.backend,
        progressPercent: 100,
        progressMessage: 'Ready',
      });
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load model.';
      setModelState({
        presetId: targetId,
        status: 'error',
        backend: null,
        progressPercent: 0,
        progressMessage: '',
        error: msg,
      });
      return false;
    }
  };

  const selectPreset = (id: LocalModelPresetId) => {
    workerRef.current?.unloadModel();
    setModelState({
      presetId: id,
      status: 'idle',
      backend: null,
      progressPercent: 0,
      progressMessage: '',
    });
  };

  const unloadModel = () => {
    workerRef.current?.unloadModel();
    setModelState((prev) => ({
      ...prev,
      status: 'idle',
      backend: null,
      progressPercent: 0,
      progressMessage: '',
    }));
  };

  return {
    presets,
    modelState,
    loadModel,
    selectPreset,
    unloadModel,
    abortGeneration: () => workerRef.current?.abortGeneration(),
    generateText: (
      messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
      onToken: (fullText: string) => void
    ) => ensureWorker().generateText(messages, onToken),
  };
}
