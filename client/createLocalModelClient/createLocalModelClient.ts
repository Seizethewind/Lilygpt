import type { LocalModelPreset } from '../agentTypes/agentTypes.ts';

export function createLocalModelClient() {
  const worker = new Worker(
    new URL('../localModelWorker/localModelWorker.ts', import.meta.url),
    { type: 'module' }
  );

  let loadResolver: ((res: { backend: 'webgpu' | 'wasm' }) => void) | null = null;
  let loadRejecter: ((err: Error) => void) | null = null;
  let progressHandler: ((percent: number, message: string) => void) | null = null;

  const genCallbacks = new Map<
    string,
    {
      onToken: (fullText: string) => void;
      resolve: (fullText: string) => void;
      reject: (err: Error) => void;
    }
  >();

  worker.onmessage = (event: MessageEvent<Record<string, unknown>>) => {
    const data = event.data;
    if (data.type === 'progress' && progressHandler) {
      progressHandler(
        Number(data.progressPercent ?? 0),
        String(data.progressMessage ?? 'Loading...')
      );
    } else if (data.type === 'loaded' && loadResolver) {
      loadResolver({ backend: (data.backend as 'webgpu' | 'wasm') ?? 'wasm' });
      loadResolver = null;
      loadRejecter = null;
    } else if (data.type === 'load_error' && loadRejecter) {
      loadRejecter(new Error(String(data.error ?? 'Model load error')));
      loadResolver = null;
      loadRejecter = null;
    } else if (data.type === 'token' && typeof data.requestId === 'string') {
      genCallbacks.get(data.requestId)?.onToken(String(data.fullText ?? ''));
    } else if (data.type === 'generate_done' && typeof data.requestId === 'string') {
      const cb = genCallbacks.get(data.requestId);
      if (cb) {
        genCallbacks.delete(data.requestId);
        cb.resolve(String(data.fullText ?? ''));
      }
    } else if (data.type === 'generate_error' && typeof data.requestId === 'string') {
      const cb = genCallbacks.get(data.requestId);
      if (cb) {
        genCallbacks.delete(data.requestId);
        cb.reject(new Error(String(data.error ?? 'Generation error')));
      }
    }
  };

  return {
    loadModel(
      preset: LocalModelPreset,
      onProgress: (percent: number, message: string) => void
    ): Promise<{ backend: 'webgpu' | 'wasm' }> {
      progressHandler = onProgress;
      return new Promise((resolve, reject) => {
        loadResolver = resolve;
        loadRejecter = reject;
        worker.postMessage({
          type: 'load',
          repoId: preset.hfRepoId,
          webgpuDtype: preset.webgpuDtype,
          wasmDtype: preset.wasmDtype,
        });
      });
    },
    generateText(
      messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
      onToken: (fullText: string) => void
    ): Promise<string> {
      const requestId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      return new Promise((resolve, reject) => {
        genCallbacks.set(requestId, { onToken, resolve, reject });
        worker.postMessage({ type: 'generate', requestId, messages, maxNewTokens: 512 });
      });
    },
    abortGeneration(): void {
      worker.postMessage({ type: 'abort' });
    },
    unloadModel(): void {
      worker.postMessage({ type: 'unload' });
    },
    dispose(): void {
      worker.terminate();
    },
  };
}
