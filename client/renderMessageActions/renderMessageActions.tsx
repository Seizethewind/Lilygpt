import { useEffect, useState } from 'react';
import type { ChatMessage } from '../agentTypes/agentTypes.ts';

export function RenderMessageActions(props: {
  message: ChatMessage;
  isStreaming: boolean;
  onEditPrompt?: (messageId: string, content: string) => void;
  onRegenerateReply?: (messageId: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const isUser = props.message.role === 'user';
  const hasContent = Boolean(props.message.content.trim());
  const canSpeak = !isUser && hasContent && typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    return () => {
      if (isSpeaking && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [isSpeaking]);

  if (!hasContent || (props.isStreaming && !isUser)) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(props.message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleListen = () => {
    if (!canSpeak) return;
    const synth = window.speechSynthesis;
    if (isSpeaking) {
      synth.cancel();
      setIsSpeaking(false);
      return;
    }
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(props.message.content.slice(0, 4000));
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    synth.speak(utterance);
  };

  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-3 border-t border-slate-100 dark:border-[#252A41] pt-2 text-[11px] text-slate-500 dark:text-slate-400">
      <button
        type="button"
        onClick={handleCopy}
        className="inline-flex min-h-[28px] items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
      >
        <span>{copied ? 'Copied' : 'Copy'}</span>
      </button>

      {canSpeak && (
        <button
          type="button"
          onClick={handleListen}
          className={`inline-flex min-h-[28px] items-center gap-1 whitespace-nowrap shrink-0 ${
            isSpeaking
              ? 'font-medium text-indigo-600 dark:text-indigo-400'
              : 'hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <span>{isSpeaking ? 'Stop Audio' : 'Listen'}</span>
        </button>
      )}

      {isUser && props.onEditPrompt && !props.isStreaming && (
        <button
          type="button"
          onClick={() => props.onEditPrompt?.(props.message.id, props.message.content)}
          className="inline-flex min-h-[28px] items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
        >
          <span>Edit & Resend</span>
        </button>
      )}

      {!isUser && props.onRegenerateReply && !props.isStreaming && (
        <button
          type="button"
          onClick={() => props.onRegenerateReply?.(props.message.id)}
          className="inline-flex min-h-[28px] items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
        >
          <span>Regenerate</span>
        </button>
      )}
    </div>
  );
}
