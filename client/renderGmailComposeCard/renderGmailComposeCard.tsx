import { useState } from 'react';
import type { GoogleAccountState, WorkspaceConfirmRequest } from '../agentTypes/agentTypes.ts';
import { runGoogleGmailAction } from '../googleGmailService/googleGmailService.ts';

export function RenderGmailComposeCard(props: {
  account: GoogleAccountState;
  getAccessToken: () => string | null;
  invalidateToken: () => void;
  onRequestConfirm: (req: WorkspaceConfirmRequest) => void;
  onNotifyResult: (kind: 'Complete' | 'Failed', title: string, detail: string) => void;
}) {
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const confirmSend = () => {
    if (!to.trim() || !body.trim()) return;
    props.onRequestConfirm({
      title: 'Send email?',
      summary: `Send message to ${to.trim()}`,
      details: [`Subject: ${subject.trim() || '(No subject)'}`, body.trim().slice(0, 140)],
      confirmLabel: 'Send',
      onConfirm: async () => {
        const token = props.getAccessToken();
        if (!token) return;
        try {
          await runGoogleGmailAction({ mode: 'send', token, to, subject, body });
          setStatusNote(`Sent to ${to.trim()}`);
          setSubject('');
          setBody('');
          props.onNotifyResult('Complete', 'Email Sent', `Sent "${subject.trim() || '(No subject)'}" to ${to.trim()}.`);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Send failed.';
          if (msg === 'GOOGLE_TOKEN_EXPIRED') props.invalidateToken();
          setStatusNote(msg);
          props.onNotifyResult('Failed', 'Email Send', msg);
        }
      },
    });
  };

  return (
    <div className="space-y-2.5">
      <input
        type="email"
        value={to}
        onChange={(e) => setTo(e.target.value)}
        placeholder="To"
        className="w-full rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0D0F1A] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
      />
      <input
        type="text"
        value={subject}
        onChange={(e) => setSubject(e.target.value)}
        placeholder="Subject"
        className="w-full rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0D0F1A] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
      />
      <textarea
        rows={4}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Message..."
        className="w-full rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0D0F1A] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
      />
      {statusNote && <p className="text-xs text-slate-600 dark:text-slate-300">{statusNote}</p>}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={() => {
            setTo(props.account.userEmail ?? '');
            setSubject((s) => s || 'Lilygpt Note');
            setBody((b) => b || 'Quick note sent from Lilygpt.');
          }}
          className="min-h-[40px] rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#16192A] px-3 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
        >
          Self
        </button>
        <button
          type="button"
          disabled={!to.trim() || !body.trim()}
          onClick={confirmSend}
          className="min-h-[40px] rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 text-xs font-medium text-white disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          Send
        </button>
      </div>
    </div>
  );
}
