import type { WebContainer } from '@webcontainer/api';
import { normalizeWorkspacePath } from '../normalizeWorkspacePath/normalizeWorkspacePath.ts';

export async function runNodeInWebContainer(params: {
  instance: WebContainer;
  filename: string;
  code: string;
  args: Record<string, unknown>;
  timeoutMs?: number;
}): Promise<{ exitCode: number; output: string }> {
  const safePath = normalizeWorkspacePath(params.filename);
  const parentDir = safePath.slice(0, safePath.lastIndexOf('/')) || '/workspace';
  await params.instance.fs.mkdir(parentDir, { recursive: true });
  await params.instance.fs.writeFile(safePath, params.code);

  const relativePath = safePath.replace(/^\//, '');
  const processHandle = await params.instance.spawn('node', [relativePath], {
    env: {
      LILY_TOOL_ARGS: JSON.stringify(params.args ?? {}),
    },
  });

  let stdout = '';
  const readerPromise = processHandle.output.pipeTo(
    new WritableStream({
      write(chunk) {
        stdout += chunk;
      },
    })
  );

  const timeoutMs = params.timeoutMs ?? 8000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<number>((_, reject) => {
    timer = setTimeout(() => {
      processHandle.kill();
      reject(new Error(`Node script exceeded ${timeoutMs}ms timeout.`));
    }, timeoutMs);
  });

  try {
    const exitCode = await Promise.race([processHandle.exit, timeoutPromise]);
    await readerPromise.catch(() => undefined);
    return {
      exitCode,
      output: stdout.trim() || `(Exited with code ${exitCode})`,
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
