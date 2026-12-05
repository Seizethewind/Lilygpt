import { useState } from 'react';

function isJsonCodeBlock(language: string, codeBody: string): boolean {
  const cleanLang = language.trim().toLowerCase();
  if (cleanLang === 'json' || cleanLang === 'jsonc') return true;
  if (cleanLang && cleanLang !== 'text') return false;
  const trimmed = codeBody.trim();
  if (!(trimmed.startsWith('{') || trimmed.startsWith('['))) return false;
  try {
    JSON.parse(trimmed);
    return true;
  } catch {
    return false;
  }
}

export function RenderJsonCodeBlock(props: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const trimmed = props.code.trimEnd();
  const isJson = isJsonCodeBlock(props.language, trimmed);
  const label = props.language.trim() ? props.language.trim().toUpperCase() : isJson ? 'JSON' : 'CODE';

  const handleCopy = () => {
    void navigator.clipboard?.writeText(trimmed).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };

  const handleDownloadJson = () => {
    let payload = trimmed;
    try {
      payload = JSON.stringify(JSON.parse(trimmed), null, 2);
    } catch {
      // Download exact code block if streaming/partial
    }
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'lilygpt-image-data.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0B0D16]">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 dark:border-[#252A41] bg-slate-100/70 dark:bg-[#11131F] px-3 py-1.5">
        <span className="font-mono text-[11px] font-medium tracking-wider text-slate-600 dark:text-slate-400">
          {label}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="rounded-md border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#181B2C] px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 transition-colors hover:border-indigo-400 dark:hover:border-indigo-500 whitespace-nowrap shrink-0"
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
          {isJson && (
            <button
              type="button"
              onClick={handleDownloadJson}
              className="rounded-md border border-indigo-200 dark:border-indigo-500/40 bg-indigo-50 dark:bg-indigo-950/40 px-2.5 py-1 text-[11px] font-medium text-indigo-700 dark:text-indigo-300 transition-colors hover:bg-indigo-100 dark:hover:bg-indigo-950/70 whitespace-nowrap shrink-0"
            >
              Download .json
            </button>
          )}
        </div>
      </div>
      <pre className="overflow-x-auto p-3.5 text-[13px] leading-6 text-slate-800 dark:text-slate-200">
        <code className="font-mono">{trimmed}</code>
      </pre>
    </div>
  );
}
