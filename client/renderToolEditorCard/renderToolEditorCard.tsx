import { useState } from 'react';
import type {
  CustomTool,
  ExecutionRuntimeState,
  VirtualFileEntry,
} from '../agentTypes/agentTypes.ts';
import { executeHybridTool } from '../executeHybridTool/executeHybridTool.ts';

export function RenderToolEditorCard(props: {
  runtimeState: ExecutionRuntimeState;
  onSaveNewTool: (tool: CustomTool) => void;
  onVirtualFilesUpdated: (files: VirtualFileEntry[]) => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [code, setCode] = useState('function run(args) {\n  return { received: args };\n}');
  const [testArgs, setTestArgs] = useState('{"sample": true}');
  const [testRuntime, setTestRuntime] = useState<'js-sandbox' | 'node-webcontainer'>('js-sandbox');
  const [testResult, setTestResult] = useState<string | null>(null);

  const handleRunTest = async () => {
    try {
      const parsedArgs = JSON.parse(testArgs || '{}') as Record<string, unknown>;
      const executed = await executeHybridTool({
        name: name || 'sandboxTest',
        code,
        args: parsedArgs,
        targetRuntime: testRuntime,
      });
      if (executed.virtualFiles.length > 0) {
        props.onVirtualFilesUpdated(executed.virtualFiles);
      }
      setTestResult(`[${executed.usedRuntime}]\n${executed.outputText}`);
    } catch (err) {
      setTestResult(`Error: ${err instanceof Error ? err.message : 'Test failed'}`);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95 p-4 sm:p-5 space-y-3 h-fit">
      <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">
        Create & Test Script
      </h2>
      <input
        type="text"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Tool or filename (e.g. parseCsvColumn)"
        className="w-full min-h-[38px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#181B2C] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
      />
      <input
        type="text"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="Short description for Lilygpt"
        className="w-full min-h-[38px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#181B2C] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
      />
      <select
        value={testRuntime}
        onChange={(e) => setTestRuntime(e.target.value as 'js-sandbox' | 'node-webcontainer')}
        className="w-full min-h-[38px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#181B2C] px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none"
      >
        <option value="js-sandbox">Worker Sandbox (Pure JS function run(args))</option>
        <option value="node-webcontainer">
          WebContainer Node.js {props.runtimeState.crossOriginIsolated ? '(Available)' : '(Falls back to Worker)'}
        </option>
      </select>
      <textarea
        rows={5}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        className="w-full rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0B0D16] p-3 font-mono text-xs text-slate-800 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
      />
      <input
        type="text"
        value={testArgs}
        onChange={(e) => setTestArgs(e.target.value)}
        placeholder='Test JSON args e.g. {"x": 5}'
        className="w-full min-h-[38px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#181B2C] px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
      />
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleRunTest}
          className="min-h-[40px] rounded-lg border border-slate-200 dark:border-[#252A41] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#181B2C] whitespace-nowrap shrink-0"
        >
          Run Sandbox Test
        </button>
        <button
          type="button"
          disabled={!name.trim() || !code.trim()}
          onClick={() => {
            props.onSaveNewTool({
              id: `tool-${Date.now()}`,
              name: name.trim(),
              description: description.trim() || 'Custom sandboxed JavaScript tool',
              parametersSchema: '{"args": "object"}',
              code,
              enabled: true,
              createdAt: new Date().toISOString(),
            });
            setName('');
            setDescription('');
          }}
          className="min-h-[40px] rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-medium text-white hover:from-indigo-500 hover:to-violet-500 disabled:opacity-40 whitespace-nowrap shrink-0"
        >
          Save Tool
        </button>
      </div>
      {testResult && (
        <pre className="overflow-auto rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0B0D16] p-3 font-mono text-xs text-slate-800 dark:text-slate-200">
          {testResult}
        </pre>
      )}
    </div>
  );
}
