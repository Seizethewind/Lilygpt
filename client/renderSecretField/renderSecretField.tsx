import { useId, useState } from 'react';

export function RenderSecretField(props: {
  label: string;
  value: string;
  placeholder?: string;
  hint?: string;
  isSecret?: boolean;
  onChange: (value: string) => void;
  onRemove?: () => void;
}) {
  const inputId = useId();
  const [isRevealed, setIsRevealed] = useState(false);
  const hidden = props.isSecret && !isRevealed;

  return (
    <div className="space-y-1.5">
      <label htmlFor={inputId} className="block text-xs font-medium text-slate-700 dark:text-slate-300">
        {props.label}
      </label>
      <div className="flex items-stretch gap-2">
        <input
          id={inputId}
          type={hidden ? 'password' : 'text'}
          value={props.value}
          placeholder={props.placeholder}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          onChange={(event) => props.onChange(event.target.value)}
          className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-600 dark:border-[#252A41] dark:bg-[#0D0F1A] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus-visible:outline-indigo-400"
        />
        {props.isSecret && (
          <button
            type="button"
            onClick={() => setIsRevealed((v) => !v)}
            aria-pressed={isRevealed}
            className="min-h-[44px] shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#252A41] dark:bg-[#16192A] dark:text-slate-200 dark:hover:bg-[#1E2238]"
          >
            {isRevealed ? 'Hide' : 'Show'}
          </button>
        )}
        {props.onRemove && (
          <button
            type="button"
            onClick={props.onRemove}
            aria-label={`Remove ${props.label}`}
            className="min-h-[44px] shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:border-[#252A41] dark:bg-[#16192A] dark:text-rose-400 dark:hover:bg-[#2A1620]"
          >
            Remove
          </button>
        )}
      </div>
      {props.hint && <p className="text-xs text-slate-500 dark:text-slate-400">{props.hint}</p>}
    </div>
  );
}
