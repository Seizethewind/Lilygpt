import {
  InterruptableStoppingCriteria,
  pipeline,
  TextStreamer,
  type TextGenerationPipeline,
} from '@huggingface/transformers';

export function runLocalModelWorker(): void {
  let generator: TextGenerationPipeline | null = null;
  let loadedRepoId = '';
  let activeBackend: 'webgpu' | 'wasm' = 'wasm';
  const stoppingCriteria = new InterruptableStoppingCriteria();

  self.onmessage = async (
    event: MessageEvent<{
      type: 'load' | 'generate' | 'abort' | 'unload';
      requestId?: string;
      repoId?: string;
      webgpuDtype?: 'q4f16' | 'q4';
      wasmDtype?: 'q4' | 'q8';
      messages?: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
      maxNewTokens?: number;
    }>
  ) => {
    const msg = event.data;

    if (msg.type === 'abort') {
      stoppingCriteria.interrupt();
      return;
    }

    if (msg.type === 'unload') {
      if (generator) {
        await generator.dispose();
        generator = null;
        loadedRepoId = '';
      }
      self.postMessage({ type: 'unloaded' });
      return;
    }

    if (msg.type === 'load' && msg.repoId) {
      try {
        if (generator && loadedRepoId !== msg.repoId) {
          await generator.dispose();
          generator = null;
        }
        const navGpu = (navigator as Navigator & {
          gpu?: { requestAdapter: () => Promise<unknown | null> };
        }).gpu;
        const hasWebGpu = Boolean(navGpu && (await navGpu.requestAdapter().catch(() => null)));

        const tryDevice = async (device: 'webgpu' | 'wasm', dtype: 'q4f16' | 'q4' | 'q8') =>
          pipeline('text-generation', msg.repoId!, {
            device,
            dtype,
            progress_callback: (info) => {
              const rawProgress =
                'progress' in info && typeof info.progress === 'number' ? info.progress : 0;
              self.postMessage({
                type: 'progress',
                progressPercent: Math.min(100, Math.round(rawProgress)),
                progressMessage: info.status || 'Downloading model weights...',
              });
            },
          });

        if (hasWebGpu) {
          try {
            generator = await tryDevice('webgpu', msg.webgpuDtype ?? 'q4f16');
            activeBackend = 'webgpu';
          } catch {
            generator = await tryDevice('wasm', msg.wasmDtype ?? 'q4');
            activeBackend = 'wasm';
          }
        } else {
          generator = await tryDevice('wasm', msg.wasmDtype ?? 'q4');
          activeBackend = 'wasm';
        }

        loadedRepoId = msg.repoId;
        self.postMessage({ type: 'loaded', backend: activeBackend, repoId: loadedRepoId });
      } catch (err) {
        self.postMessage({
          type: 'load_error',
          error: err instanceof Error ? err.message : 'Failed to load local model.',
        });
      }
      return;
    }

    if (msg.type === 'generate' && msg.requestId && msg.messages) {
      if (!generator) {
        self.postMessage({
          type: 'generate_error',
          requestId: msg.requestId,
          error: 'Local model is not loaded yet.',
        });
        return;
      }

      try {
        stoppingCriteria.reset();
        let accumulated = '';
        const streamer = new TextStreamer(generator.tokenizer, {
          skip_prompt: true,
          skip_special_tokens: false,
          callback_function: (chunk: string) => {
            const cleanChunk = chunk.replace(/<\|im_end\|>|<\|endoftext\|>/g, '');
            if (cleanChunk) {
              accumulated += cleanChunk;
              self.postMessage({
                type: 'token',
                requestId: msg.requestId,
                fullText: accumulated,
              });
            }
          },
        });

        await generator(msg.messages, {
          max_new_tokens: msg.maxNewTokens ?? 512,
          do_sample: false,
          streamer,
          stopping_criteria: [stoppingCriteria],
        });

        self.postMessage({
          type: 'generate_done',
          requestId: msg.requestId,
          fullText: accumulated,
        });
      } catch (err) {
        self.postMessage({
          type: 'generate_error',
          requestId: msg.requestId,
          error: err instanceof Error ? err.message : 'Local generation failed.',
        });
      }
    }
  };
}

runLocalModelWorker();
