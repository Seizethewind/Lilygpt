import type { StandingRule, StandingRuleCategory } from '../assistantSuiteTypes/assistantSuiteTypes.ts';
import { buildFirebaseAuthHeaders } from '../buildFirebaseAuthHeaders/buildFirebaseAuthHeaders.ts';

const STORAGE_KEY = 'lilygpt.rules.v1';

export function loadStandingRules(): StandingRule[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as StandingRule[]) : [];
  } catch {
    return [];
  }
}

export function saveStandingRules(rules: StandingRule[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rules));
  } catch {
    // Ignore storage quota issues
  }
}

export function createStandingRule(text: string, category: StandingRuleCategory): StandingRule {
  return {
    id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    category,
    text: text.trim().slice(0, 240),
    enabled: true,
    createdAt: new Date().toISOString(),
  };
}

export function formatStandingRulesBlock(rules: StandingRule[]): string {
  const active = rules.filter((r) => r.enabled && r.text.trim());
  if (active.length === 0) return '';
  const lines = active.map((r) => `- [${r.category}] ${r.text.trim()}`);
  return `User Standing Rules & Preferences (always follow these):\n${lines.join('\n')}`;
}

export async function syncStandingRuleToCloud(rule: StandingRule): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  try {
    const headers = { 'Content-Type': 'application/json', ...(await buildFirebaseAuthHeaders()) };
    await fetch('/api/memory/store', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        id: rule.id,
        memoryType: 'preference',
        prompt: `Standing rule (${rule.category})`,
        content: rule.text,
        lesson: rule.text,
        wasCorrection: false,
      }),
    });
  } catch {
    // Best-effort sync; localStorage holds canonical state offline
  }
}
