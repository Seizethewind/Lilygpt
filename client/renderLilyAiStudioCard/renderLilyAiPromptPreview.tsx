import { useState } from 'react';
import type { LilyAiChannel, LilyAiProfileOverrides } from '../../LilyAi/lilyAiTypes.ts';
import { buildLilyAiCompiledPreview } from '../../LilyAi/promptBuilder.ts';

const PREVIEW_CHANNELS: Array<{ id: LilyAiChannel; label: string }> = [
  { id: 'web', label: 'Web Chat' },
  { id: 'telegram', label: 'Telegram' },
  { id: 'local', label: 'Local' },
  { id: 'verifier', label: 'Verifier' },
];

export function RenderLilyAiPromptPreview(props: { overrides: LilyAiProfileOverrides }) {
  const [channel, setChannel] = useState<LilyAiChannel>('web');
  const [copied, setCopied] = useState(false);

  const preview = buildLilyAiCompiledPreview({
    channel,
    engine: channel === 'local' ? 'local-webgpu' : 'router',
    webSearchEnabled: true,
    overrides: props.overrides,
  });

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(preview.fullPrompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard denials in sandboxed frames
    }
  };

  return (
    <div className="border-t border-slate-100 dark:border-[#252A41] pt-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Preview channel"
          className="inline-flex rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-100 dark:bg-[#0D0F1A] p-0.5"
        >
          {PREVIEW_CHANNELS.map((tab) => {
            const active = channel === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setChannel(tab.id)}
                className={`min-h-[32px] rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-slate-950 shadow-sm dark:bg-[#1E2238] dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {preview.totalChars} chars
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className="min-h-[32px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#16192A] px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2238] whitespace-nowrap shrink-0"
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>

      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
        {preview.sections.map((s) => `${s.label} (${s.chars})`).join(' · ')}
      </p>

      <pre className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0D0F1A] p-3 font-mono text-[11px] leading-relaxed text-slate-800 dark:text-slate-200">
        {preview.fullPrompt}
      </pre>
    </div>
  );
}
