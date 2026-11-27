import { useRef, useState } from 'react';
import type { AttachedDocument } from '../agentTypes/agentTypes.ts';
import { formatByteSize } from '../formatByteSize/formatByteSize.ts';

export function RenderPromptComposer(props: {
  prompt: string;
  documents: AttachedDocument[];
  webSearchEnabled: boolean;
  isStreaming: boolean;
  onPromptChange: (value: string) => void;
  onToggleWebSearch: () => void;
  onAttachFiles: (files: FileList) => void;
  onRemoveDocument: (id: string) => void;
  onSubmit: () => void;
  onStop: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        if (e.dataTransfer.files.length > 0) {
          props.onAttachFiles(e.dataTransfer.files);
        }
      }}
      className={`rounded-2xl border p-3.5 transition-colors focus-within:border-indigo-500 dark:focus-within:border-indigo-400 ${
        isDragOver
          ? 'border-indigo-500 bg-indigo-50/60 dark:border-indigo-400 dark:bg-indigo-950/30'
          : 'border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95'
      }`}
    >
      {props.documents.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-3 border-b border-slate-100 dark:border-[#252A41] pb-2.5 text-xs text-slate-600 dark:text-slate-300">
          {props.documents.map((doc) => (
            <div key={doc.id} className="inline-flex items-center gap-1.5">
              <span className="font-medium text-slate-800 dark:text-slate-100">{doc.name}</span>
              <span className="text-slate-400 dark:text-slate-500 tabular-nums">
                ({formatByteSize(doc.sizeBytes)})
              </span>
              <button
                type="button"
                onClick={() => props.onRemoveDocument(doc.id)}
                aria-label={`Remove ${doc.name}`}
                className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 whitespace-nowrap shrink-0"
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      )}

      <textarea
        value={props.prompt}
        onChange={(e) => props.onPromptChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            if (!props.isStreaming && props.prompt.trim()) props.onSubmit();
          }
        }}
        rows={3}
        placeholder="Ask Lilygpt a question, analyze an attached file, or drop a document here..."
        className="w-full resize-none bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
      />

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 dark:border-[#252A41] pt-2.5">
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".txt,.md,.csv,.json,.ts,.tsx,.js,.jsx,.py,.yaml,.yml,.pdf,image/*"
            onChange={(e) => {
              if (e.target.files?.length) {
                props.onAttachFiles(e.target.files);
                e.target.value = '';
              }
            }}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[40px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#181B2C] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-[#1E2238] whitespace-nowrap shrink-0"
          >
            Attach file
          </button>

          <button
            type="button"
            aria-pressed={props.webSearchEnabled}
            onClick={props.onToggleWebSearch}
            className={`min-h-[40px] rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              props.webSearchEnabled
                ? 'border-indigo-500/40 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                : 'border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#11131F] text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-[#181B2C]'
            }`}
          >
            Web Search: {props.webSearchEnabled ? 'On' : 'Off'}
          </button>
        </div>

        <div className="flex items-center gap-2">
          {props.isStreaming ? (
            <button
              type="button"
              onClick={props.onStop}
              className="min-h-[40px] rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 px-4 py-2 text-xs font-medium text-red-700 dark:text-red-300 transition-colors hover:bg-red-100 dark:hover:bg-red-950/70 whitespace-nowrap shrink-0"
            >
              Stop
            </button>
          ) : (
            <button
              type="button"
              disabled={!props.prompt.trim()}
              onClick={props.onSubmit}
              className="min-h-[40px] rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-medium text-white shadow-sm shadow-indigo-500/20 transition-all hover:from-indigo-500 hover:to-violet-500 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              Send Prompt
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
