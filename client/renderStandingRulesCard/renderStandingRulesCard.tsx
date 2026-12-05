import { useState } from 'react';
import type { StandingRule, StandingRuleCategory } from '../assistantSuiteTypes/assistantSuiteTypes.ts';
import {
  createStandingRule,
  loadStandingRules,
  saveStandingRules,
  syncStandingRuleToCloud,
} from '../standingRulesStore/standingRulesStore.ts';

export function RenderStandingRulesCard() {
  const [rules, setRules] = useState<StandingRule[]>(() => loadStandingRules());
  const [draftText, setDraftText] = useState('');
  const [category, setCategory] = useState<StandingRuleCategory>('general');

  const commit = (next: StandingRule[]) => {
    setRules(next);
    saveStandingRules(next);
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftText.trim()) return;
    const rule = createStandingRule(draftText, category);
    commit([rule, ...rules]);
    setDraftText('');
    void syncStandingRuleToCloud(rule);
  };

  const handleToggle = (id: string) => {
    commit(rules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)));
  };

  const handleDelete = (id: string) => {
    commit(rules.filter((r) => r.id !== id));
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95 p-4 sm:p-5 space-y-3.5">
      <div>
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Standing Rules & Memory</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Instructions automatically included in every Local and Cloud conversation.
        </p>
      </div>

      <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-2">
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as StandingRuleCategory)}
          aria-label="Rule category"
          className="rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0D0F1A] px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 shrink-0"
        >
          <option value="general">General</option>
          <option value="email">Email</option>
          <option value="schedule">Schedule</option>
          <option value="style">Tone & Style</option>
        </select>
        <input
          type="text"
          value={draftText}
          onChange={(e) => setDraftText(e.target.value)}
          placeholder="e.g. Never schedule meetings before 10:00 AM"
          className="flex-1 rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0D0F1A] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
        />
        <button
          type="submit"
          disabled={!draftText.trim()}
          className="min-h-[40px] rounded-lg bg-indigo-600 px-3.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-40 whitespace-nowrap shrink-0"
        >
          Add Rule
        </button>
      </form>

      {rules.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400 py-1">No standing rules saved yet.</p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-[#252A41]">
          {rules.map((rule) => (
            <li key={rule.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <span className="text-[11px] font-medium uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
                  {rule.category}
                </span>
                <p className={`text-xs ${rule.enabled ? 'text-slate-800 dark:text-slate-100' : 'text-slate-400 line-through'}`}>
                  {rule.text}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleToggle(rule.id)}
                  className="min-h-[34px] rounded-lg border border-slate-200 dark:border-[#252A41] px-2.5 text-xs text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
                >
                  {rule.enabled ? 'Active' : 'Paused'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(rule.id)}
                  className="min-h-[34px] px-2 text-xs text-red-600 dark:text-red-400 hover:underline whitespace-nowrap shrink-0"
                >
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
