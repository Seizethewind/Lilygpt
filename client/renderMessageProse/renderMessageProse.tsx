import { memo } from 'react';
import { formatInlineProse } from '../formatInlineProse/formatInlineProse.tsx';

export const RenderMessageProse = memo(function RenderMessageProse(props: { content: string }) {
  const blocks = props.content.split(/```/);

  return (
    <div className="space-y-3 text-[15px] leading-relaxed text-slate-800 dark:text-slate-200 max-w-[68ch]">
      {blocks.map((block, blockIndex) => {
        if (blockIndex % 2 === 1) {
          const firstNewline = block.indexOf('\n');
          const codeBody = firstNewline >= 0 ? block.slice(firstNewline + 1) : block;
          return (
            <pre
              key={blockIndex}
              className="overflow-x-auto rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0B0D16] p-3.5 text-[13px] leading-6 text-slate-800 dark:text-slate-200"
            >
              <code>{codeBody.trimEnd()}</code>
            </pre>
          );
        }

        const lines = block.split(/\r?\n/);
        return (
          <div key={blockIndex} className="space-y-2">
            {lines.map((line, lineIndex) => {
              const trimmed = line.trim();
              if (!trimmed) return null;
              if (trimmed.startsWith('### ')) {
                return (
                  <h4 key={lineIndex} className="pt-2 text-base font-semibold text-slate-900 dark:text-white">
                    {formatInlineProse(trimmed.slice(4))}
                  </h4>
                );
              }
              if (trimmed.startsWith('## ') || trimmed.startsWith('# ')) {
                const text = trimmed.replace(/^#{1,3}\s+/, '');
                return (
                  <h3 key={lineIndex} className="font-editorial pt-2 text-lg font-semibold text-slate-900 dark:text-white">
                    {formatInlineProse(text)}
                  </h3>
                );
              }
              if (/^[-*]\s+/.test(trimmed)) {
                return (
                  <div key={lineIndex} className="flex gap-2.5 pl-1">
                    <span className="text-indigo-500 dark:text-indigo-400 select-none">•</span>
                    <span>{formatInlineProse(trimmed.replace(/^[-*]\s+/, ''))}</span>
                  </div>
                );
              }
              if (/^\d+\.\s+/.test(trimmed)) {
                const match = /^(\d+\.)\s+(.*)$/.exec(trimmed);
                if (match) {
                  return (
                    <div key={lineIndex} className="flex gap-2.5 pl-1">
                      <span className="font-mono text-xs pt-1 text-slate-500 dark:text-slate-400 tabular-nums">
                        {match[1]}
                      </span>
                      <span>{formatInlineProse(match[2])}</span>
                    </div>
                  );
                }
              }
              return <p key={lineIndex}>{formatInlineProse(trimmed)}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
});
