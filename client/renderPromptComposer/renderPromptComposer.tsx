import { useRef, useState } from 'react';
import type { AttachedDocument } from '../agentTypes/agentTypes.ts';
import { formatByteSize } from '../formatByteSize/formatByteSize.ts';
import {
  filterSlashCommands,
  handleSlashComposerKeyDown,
  RenderSlashCommandMenu,
} from '../renderSlashCommandMenu/renderSlashCommandMenu.tsx';
import { useVoiceDictation } from '../useVoiceDictation/useVoiceDictation.ts';

export function RenderPromptComposer(props: {
  prompt: string;
  documents: AttachedDocument[];
  webSearchEnabled: boolean;
  jsonOutputMode: boolean;
  isStreaming: boolean;
  onPromptChange: (value: string) => void;
  onToggleWebSearch: () => void;
  onToggleJsonOutput: () => void;
  onAttachFiles: (files: FileList) => void;
  onRemoveDocument: (id: string) => void;
  onSubmit: () => void;
  onStop: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [slashMenuDismissed, setSlashMenuDismissed] = useState(false);
  const [activeSlashIndex, setActiveSlashIndex] = useState(0);
  const voice = useVoiceDictation((chunk) => {
    const base = props.prompt.trimEnd();
    props.onPromptChange(base ? `${base} ${chunk}` : chunk);
  });
  const slashItems = slashMenuDismissed ? [] : filterSlashCommands(props.prompt);
  const safeSlashIndex = slashItems.length > 0 ? activeSlashIndex % slashItems.length : 0;
  const hasImages = props.documents.some((d) => d.mimeType.startsWith('image/'));

  const insertSlashTemplate = (template: string) => {
    props.onPromptChange(template);
    setSlashMenuDismissed(true);
    setActiveSlashIndex(0);
  };

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        if (e.dataTransfer.files.length > 0) props.onAttachFiles(e.dataTransfer.files);
      }}
      className={`relative rounded-2xl border p-3 transition-colors focus-within:border-indigo-500 dark:focus-within:border-indigo-400 ${
        isDragOver
          ? 'border-indigo-500 bg-indigo-50/60 dark:border-indigo-400 dark:bg-indigo-950/30'
          : 'border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95'
      }`}
    >
      <RenderSlashCommandMenu items={slashItems} activeIndex={safeSlashIndex} onSelect={insertSlashTemplate} />
      {props.documents.length > 0 && (
        <div className="mb-2.5 flex flex-wrap items-center gap-3 border-b border-slate-100 dark:border-[#252A41] pb-2 text-xs text-slate-600 dark:text-slate-300">
          {props.documents.map((doc) => (
            <div key={doc.id} className="inline-flex items-center gap-1.5">
              {doc.mimeType.startsWith('image/') && doc.base64Data && (
                <img src={`data:${doc.mimeType};base64,${doc.base64Data}`} alt={doc.name} className="h-6 w-6 rounded object-cover border border-slate-200 dark:border-[#252A41]" />
              )}
              <span className="font-medium text-slate-800 dark:text-slate-100">{doc.name}</span>
              <span className="text-slate-400 dark:text-slate-500 tabular-nums">({formatByteSize(doc.sizeBytes)})</span>
              <button type="button" onClick={() => props.onRemoveDocument(doc.id)} aria-label={`Remove ${doc.name}`} className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 whitespace-nowrap shrink-0">
                Remove
              </button>
            </div>
          ))}
        </div>
      )}

      <textarea
        value={props.prompt}
        onChange={(e) => { setSlashMenuDismissed(false); setActiveSlashIndex(0); props.onPromptChange(e.target.value); }}
        onKeyDown={(e) => handleSlashComposerKeyDown({
          key: e.key, shiftKey: e.shiftKey, prompt: props.prompt, items: slashItems,
          activeIndex: safeSlashIndex, isStreaming: props.isStreaming,
          onPreventDefault: () => e.preventDefault(), onChangeIndex: setActiveSlashIndex,
          onDismiss: () => setSlashMenuDismissed(true), onSelect: insertSlashTemplate, onSubmit: props.onSubmit,
        })}
        rows={2}
        placeholder={hasImages ? (props.jsonOutputMode ? 'Optional JSON fields (e.g. merchant, date, total)...' : 'Ask about this image or press Send to recognize...') : 'Message Lilygpt or type / for commands...'}
        className="w-full resize-none bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
      />

      <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 dark:border-[#252A41] pt-2">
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
          <button type="button" onClick={() => fileInputRef.current?.click()} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#181B2C] px-3 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-[#1E2238] whitespace-nowrap shrink-0">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true"><path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" /></svg>
            <span>Attach</span>
          </button>

          <button type="button" aria-pressed={props.webSearchEnabled} onClick={props.onToggleWebSearch} className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${props.webSearchEnabled ? 'border-indigo-500/40 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300' : 'border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#11131F] text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-[#181B2C]'}`}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3.6 9h16.8M3.6 15h16.8M12 3a14 14 0 010 18M12 3a14 14 0 000 18" /></svg>
            <span>Search</span>
          </button>

          {(hasImages || props.jsonOutputMode) && (
            <button type="button" aria-pressed={props.jsonOutputMode} onClick={props.onToggleJsonOutput} className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${props.jsonOutputMode ? 'border-indigo-500/40 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300' : 'border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#11131F] text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-[#181B2C]'}`}>
              <span className="font-mono text-[11px]">{'{}'}</span>
              <span>JSON</span>
            </button>
          )}

          {voice.isSupported && (
            <button type="button" aria-pressed={voice.isListening} onClick={voice.toggleListening} className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${voice.isListening ? 'border-red-400 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300' : 'border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#11131F] text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-[#181B2C]'}`}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true"><path d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3z" /><path d="M19 10v2a7 7 0 01-14 0v-2M12 19v4M8 23h8" /></svg>
              <span>{voice.isListening ? 'Listening' : 'Mic'}</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {voice.voiceError && <span className="hidden sm:inline text-[11px] text-amber-600 dark:text-amber-400">{voice.voiceError}</span>}
          {props.isStreaming ? (
            <button type="button" onClick={props.onStop} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 px-3.5 text-xs font-medium text-red-700 dark:text-red-300 transition-colors hover:bg-red-100 dark:hover:bg-red-950/70 whitespace-nowrap shrink-0">
              <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" /></svg>
              <span>Stop</span>
            </button>
          ) : (
            <button type="button" disabled={!props.prompt.trim() && !hasImages} onClick={props.onSubmit} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 text-xs font-medium text-white shadow-sm shadow-indigo-500/20 transition-all hover:from-indigo-500 hover:to-violet-500 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
              <span>Send</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
