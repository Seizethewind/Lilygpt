export function executeSandboxedJsTool(
  code: string,
  args: Record<string, unknown>,
  timeoutMs = 2500
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const workerSource = `
      self.onmessage = async (event) => {
        const { toolCode, toolArgs } = event.data;
        try {
          const fn = new Function(
            'args',
            'fetch',
            'XMLHttpRequest',
            'WebSocket',
            'EventSource',
            'importScripts',
            'indexedDB',
            '"use strict";\\n' + toolCode + '\\nif (typeof run === "function") return run(args);'
          );
          const result = await fn(
            toolArgs,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined
          );
          self.postMessage({ ok: true, result });
        } catch (err) {
          self.postMessage({
            ok: false,
            error: err && err.message ? String(err.message) : 'Sandbox execution error',
          });
        }
      };
    `;

    const blob = new Blob([workerSource], { type: 'application/javascript' });
    const blobUrl = URL.createObjectURL(blob);
    const worker = new Worker(blobUrl);

    const cleanup = () => {
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(blobUrl);
    };

    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`Sandboxed tool exceeded ${timeoutMs}ms timeout.`));
    }, timeoutMs);

    worker.onmessage = (event: MessageEvent<{ ok: boolean; result?: unknown; error?: string }>) => {
      cleanup();
      if (event.data.ok) {
        resolve(event.data.result);
      } else {
        reject(new Error(event.data.error || 'Sandboxed tool failed.'));
      }
    };

    worker.onerror = (err) => {
      cleanup();
      reject(new Error(err.message || 'Sandboxed worker error.'));
    };

    worker.postMessage({ toolCode: code, toolArgs: args });
  });
}
