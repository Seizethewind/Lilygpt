import { useState } from 'react';
import type {
  CustomTool,
  ExecutionRuntimeState,
  GoogleAccountState,
  VirtualFileEntry,
  WorkspaceConfirmRequest,
} from '../agentTypes/agentTypes.ts';
import type { RoutinesPanelState } from '../assistantSuiteTypes/assistantSuiteTypes.ts';
import { executeHybridTool } from '../executeHybridTool/executeHybridTool.ts';
import { formatByteSize } from '../formatByteSize/formatByteSize.ts';
import { RenderCalendarTasksPanel } from '../renderCalendarTasksPanel/renderCalendarTasksPanel.tsx';
import { RenderGmailPanel } from '../renderGmailPanel/renderGmailPanel.tsx';
import { RenderRoutinesPanel } from '../renderRoutinesPanel/renderRoutinesPanel.tsx';
import { RenderToolEditorCard } from '../renderToolEditorCard/renderToolEditorCard.tsx';

const BUILTIN_TOOLS = [
  { name: 'Math', iconPath: 'M4 4h16v16H4z M8 10h8M8 14h8' },
  { name: 'Files', iconPath: 'M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z' },
  { name: 'Agenda', iconPath: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z' },
  { name: 'Gmail AI', iconPath: 'M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z M22 6l-10 7L2 6' },
  { name: 'Drive AI', iconPath: 'M12 2L2 19h20L12 2z' },
];

export function RenderToolsView(props: {
  customTools: CustomTool[];
  runtimeState: ExecutionRuntimeState;
  virtualFiles: VirtualFileEntry[];
  googleAccount: GoogleAccountState;
  routinesState: RoutinesPanelState;
  getAccessToken: () => string | null;
  invalidateToken: () => void;
  onGoogleSignIn: () => Promise<string | null>;
  onRequestConfirm: (req: WorkspaceConfirmRequest) => void;
  onNotifyResult: (kind: 'Complete' | 'Failed', title: string, detail: string) => void;
  onToggleTool: (id: string) => void;
  onDeleteTool: (id: string) => void;
  onSaveNewTool: (tool: CustomTool) => void;
  onVirtualFilesUpdated: (files: VirtualFileEntry[]) => void;
}) {
  const [showEditor, setShowEditor] = useState(false);
  const [quickTestOutput, setQuickTestOutput] = useState<string | null>(null);

  const runSavedToolTest = async (tool: CustomTool) => {
    try {
      const executed = await executeHybridTool({
        name: tool.name,
        code: tool.code,
        args: { sample: true },
        targetRuntime: 'js-sandbox',
      });
      setQuickTestOutput(executed.outputText);
    } catch (err) {
      setQuickTestOutput(err instanceof Error ? err.message : 'Failed');
    }
  };

  return (
    <section className="mx-auto w-full max-w-4xl p-4 sm:p-6 space-y-5">
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-[#252A41] pb-3.5">
        <div className="flex items-center gap-2">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5 text-indigo-600 dark:text-indigo-400" aria-hidden="true">
            <path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z" />
          </svg>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Tools
          </h1>
        </div>

        <button
          type="button"
          onClick={() => setShowEditor((prev) => !prev)}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 text-xs font-medium text-white shadow-sm shadow-indigo-500/20 hover:from-indigo-500 hover:to-violet-500 whitespace-nowrap shrink-0"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
            <path d={showEditor ? 'M18 6L6 18M6 6l12 12' : 'M12 5v14M5 12h14'} />
          </svg>
          <span>{showEditor ? 'Close' : 'Create'}</span>
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {BUILTIN_TOOLS.map((tool) => (
          <div
            key={tool.name}
            className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-[#252A41] bg-white/90 dark:bg-[#11131F]/90 px-3 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true">
              <path d={tool.iconPath} />
            </svg>
            <span className="truncate">{tool.name}</span>
          </div>
        ))}
      </div>

      <RenderCalendarTasksPanel
        account={props.googleAccount}
        getAccessToken={props.getAccessToken}
        invalidateToken={props.invalidateToken}
        onGoogleSignIn={props.onGoogleSignIn}
        onRequestConfirm={props.onRequestConfirm}
      />

      <RenderRoutinesPanel
        routines={props.routinesState.routines}
        runningId={props.routinesState.runningId}
        errorText={props.routinesState.routineError}
        onToggleRoutine={props.routinesState.toggleRoutine}
        onToggleDigestEmail={props.routinesState.toggleDigestEmail}
        onToggleDigestTelegram={props.routinesState.toggleDigestTelegram}
        onRunRoutine={(r) => { void props.routinesState.executeRoutine(r); }}
        onAddRoutine={props.routinesState.addCustomRoutine}
        onDeleteRoutine={props.routinesState.deleteRoutine}
      />

      <RenderGmailPanel
        account={props.googleAccount}
        getAccessToken={props.getAccessToken}
        invalidateToken={props.invalidateToken}
        onGoogleSignIn={props.onGoogleSignIn}
        onRequestConfirm={props.onRequestConfirm}
        onNotifyResult={props.onNotifyResult}
      />

      {showEditor && (
        <RenderToolEditorCard
          runtimeState={props.runtimeState}
          onSaveNewTool={(tool) => {
            props.onSaveNewTool(tool);
            setShowEditor(false);
          }}
          onVirtualFilesUpdated={props.onVirtualFilesUpdated}
        />
      )}

      {quickTestOutput && (
        <pre className="overflow-auto rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0B0D16] p-3 font-mono text-xs text-slate-800 dark:text-slate-200">
          {quickTestOutput}
        </pre>
      )}

      {props.customTools.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/90 dark:bg-[#11131F]/90 px-4 py-10 text-center">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">No custom tools</p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-[#252A41] rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95">
          {props.customTools.map((tool) => (
            <div key={tool.id} className="p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <span className="truncate font-mono text-xs font-semibold text-slate-900 dark:text-white">{tool.name}</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button type="button" onClick={() => props.onToggleTool(tool.id)} className="min-h-[36px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#181B2C] px-2.5 text-xs text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0">
                    {tool.enabled ? 'On' : 'Off'}
                  </button>
                  <button type="button" onClick={() => runSavedToolTest(tool)} className="min-h-[36px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#181B2C] px-2.5 text-xs text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0">
                    Test
                  </button>
                  <button type="button" onClick={() => props.onDeleteTool(tool.id)} className="min-h-[36px] px-2 text-xs text-red-600 dark:text-red-400 hover:underline whitespace-nowrap shrink-0">
                    Delete
                  </button>
                </div>
              </div>
              <pre className="max-h-28 overflow-auto rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0B0D16] p-2.5 font-mono text-[11px] text-slate-800 dark:text-slate-200">{tool.code}</pre>
            </div>
          ))}
        </div>
      )}

      {props.virtualFiles.length > 0 && (
        <div className="divide-y divide-slate-100 dark:divide-[#252A41] rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95">
          {props.virtualFiles.map((file) => (
            <div key={file.path} className="p-3.5 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono font-medium text-slate-900 dark:text-slate-100">{file.path}</span>
                <span className="text-slate-500 dark:text-slate-400 tabular-nums">{formatByteSize(file.sizeBytes)}</span>
              </div>
              <pre className="max-h-24 overflow-auto rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0B0D16] p-2 font-mono text-[11px] text-slate-700 dark:text-slate-200">{file.content}</pre>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
