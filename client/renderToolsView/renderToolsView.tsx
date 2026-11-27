import { useState } from 'react';
import type {
  CustomTool,
  ExecutionRuntimeState,
  VirtualFileEntry,
} from '../agentTypes/agentTypes.ts';
import { executeHybridTool } from '../executeHybridTool/executeHybridTool.ts';
import { formatByteSize } from '../formatByteSize/formatByteSize.ts';
import { RenderToolEditorCard } from '../renderToolEditorCard/renderToolEditorCard.tsx';

export function RenderToolsView(props: {
  customTools: CustomTool[];
  runtimeState: ExecutionRuntimeState;
  virtualFiles: VirtualFileEntry[];
  onToggleTool: (id: string) => void;
  onDeleteTool: (id: string) => void;
  onSaveNewTool: (tool: CustomTool) => void;
  onVirtualFilesUpdated: (files: VirtualFileEntry[]) => void;
}) {
  const [quickTestOutput, setQuickTestOutput] = useState<string | null>(null);

  const runSavedToolTest = async (tool: CustomTool) => {
    try {
      const executed = await executeHybridTool({
        name: tool.name,
        code: tool.code,
        args: { sample: true },
        targetRuntime: 'js-sandbox',
      });
      setQuickTestOutput(`[${tool.name} · ${executed.usedRuntime}] ${executed.outputText}`);
    } catch (err) {
      setQuickTestOutput(`Error testing ${tool.name}: ${err instanceof Error ? err.message : 'Failed'}`);
    }
  };

  return (
    <section className="mx-auto w-full max-w-5xl p-4 sm:p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-[#252A41] pb-4">
        <div>
          <h1 className="font-editorial text-2xl font-semibold text-slate-900 dark:text-white">
            Lilygpt Tool Registry
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Hybrid runtime: {props.runtimeState.crossOriginIsolated ? 'WebContainer (Node.js Ready)' : 'Worker Sandbox (Iframe Fallback)'}
          </p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {[
          { name: 'evaluateMath', desc: 'Safe arithmetic expression evaluator.' },
          { name: 'searchSessionDocuments', desc: 'Keyword search across attached files.' },
          { name: 'structureChecklist', desc: 'Formats ordered verification checklists.' },
        ].map((tool) => (
          <div key={tool.name} className="rounded-xl border border-slate-200 dark:border-[#252A41] bg-white/90 dark:bg-[#11131F]/90 p-4">
            <div className="font-mono text-xs font-semibold text-slate-900 dark:text-white">{tool.name}</div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{tool.desc}</p>
          </div>
        ))}
      </div>

      {quickTestOutput && (
        <pre className="overflow-auto rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0B0D16] p-3 font-mono text-xs text-slate-800 dark:text-slate-200">
          {quickTestOutput}
        </pre>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <h2 className="font-editorial text-lg font-semibold text-slate-900 dark:text-white">
            Custom Sandboxed Tools ({props.customTools.length})
          </h2>
          {props.customTools.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-[#252A41] bg-white/90 dark:bg-[#11131F]/90 p-6 text-sm text-slate-500 dark:text-slate-400">
              No custom tools saved yet. Ask Lilygpt to create a JS or Node.js tool.
            </div>
          ) : (
            props.customTools.map((tool) => (
              <div key={tool.id} className="rounded-xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate font-mono text-xs font-semibold text-slate-900 dark:text-white">{tool.name}</div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{tool.description}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => props.onToggleTool(tool.id)}
                      className="min-h-[36px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#181B2C] px-2.5 py-1 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2235] whitespace-nowrap shrink-0"
                    >
                      {tool.enabled ? 'Enabled' : 'Disabled'}
                    </button>
                    <button
                      type="button"
                      onClick={() => runSavedToolTest(tool)}
                      className="min-h-[36px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#181B2C] px-2.5 py-1 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2235] whitespace-nowrap shrink-0"
                    >
                      Test
                    </button>
                    <button
                      type="button"
                      onClick={() => props.onDeleteTool(tool.id)}
                      className="min-h-[36px] px-1.5 text-xs text-red-600 dark:text-red-400 hover:underline whitespace-nowrap shrink-0"
                    >
                      Delete
                    </button>
                  </div>
                </div>
                <pre className="max-h-32 overflow-auto rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0B0D16] p-2.5 font-mono text-[11px] text-slate-800 dark:text-slate-200">
                  {tool.code}
                </pre>
              </div>
            ))
          )}

          <div className="space-y-2 pt-2">
            <h2 className="font-editorial text-lg font-semibold text-slate-900 dark:text-white">
              Virtual Workspace Files ({props.virtualFiles.length})
            </h2>
            {props.virtualFiles.length === 0 ? (
              <p className="rounded-xl border border-slate-200 dark:border-[#252A41] bg-white/90 dark:bg-[#11131F]/90 p-4 text-xs text-slate-500 dark:text-slate-400">
                No files created in WebContainer /workspace yet.
              </p>
            ) : (
              props.virtualFiles.map((file) => (
                <div key={file.path} className="rounded-xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95 p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-medium text-slate-900 dark:text-slate-100">{file.path}</span>
                    <span className="text-slate-500 dark:text-slate-400 tabular-nums">{formatByteSize(file.sizeBytes)}</span>
                  </div>
                  <pre className="max-h-28 overflow-auto rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0B0D16] p-2 font-mono text-[11px] text-slate-700 dark:text-slate-200">
                    {file.content}
                  </pre>
                </div>
              ))
            )}
          </div>
        </div>

        <RenderToolEditorCard
          runtimeState={props.runtimeState}
          onSaveNewTool={props.onSaveNewTool}
          onVirtualFilesUpdated={props.onVirtualFilesUpdated}
        />
      </div>
    </section>
  );
}
