import type {
  AgentSession,
  PendingToolProposal,
} from '../agentTypes/agentTypes.ts';
import { RenderMessageItem } from '../renderMessageItem/renderMessageItem.tsx';
import { RenderPromptComposer } from '../renderPromptComposer/renderPromptComposer.tsx';

const STARTER_PROMPTS = [
  {
    label: 'Calculate',
    prompt: 'Use evaluateMath to calculate (1480 * 0.185) + 275 and explain.',
    iconPath: 'M4 4h16v16H4z M8 8h8M8 12h2M14 12h2M8 16h2M14 16h2',
  },
  {
    label: 'Build Tool',
    prompt: 'Create a custom JavaScript tool to parse CSV rows into JSON objects.',
    iconPath: 'M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z',
  },
  {
    label: 'Summarize',
    prompt: 'Summarize the attached file and list key points.',
    iconPath: 'M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z M14 2v6h6 M8 13h8M8 17h5',
  },
];

export function RenderConversationPane(props: {
  session: AgentSession;
  prompt: string;
  webSearchEnabled: boolean;
  jsonOutputMode: boolean;
  isStreaming: boolean;
  onPromptChange: (value: string) => void;
  onToggleWebSearch: () => void;
  onToggleJsonOutput: () => void;
  onAttachFiles: (files: FileList) => void;
  onRemoveDocument: (id: string) => void;
  onSendPrompt: (overridePrompt?: string) => void;
  onStopStreaming: () => void;
  onApproveToolProposal: (
    messageId: string,
    proposal: PendingToolProposal,
    editedCode: string
  ) => void;
  onRejectToolProposal: (messageId: string, proposalId: string) => void;
  onEditPrompt?: (messageId: string, content: string) => void;
  onRegenerateReply?: (messageId: string) => void;
}) {
  return (
    <div className="mx-auto flex h-full w-full max-w-3xl min-h-0 flex-col justify-between gap-3">
      <div className="flex-1 overflow-y-auto pr-1 flex flex-col">
        {props.session.messages.length === 0 ? (
          <div className="my-auto flex flex-col items-center justify-center py-8 text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/25">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6" aria-hidden="true">
                <path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z" />
              </svg>
            </div>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-950 dark:text-white">
              Lilygpt
            </h1>

            <div className="mt-6 grid w-full max-w-lg grid-cols-3 gap-2.5">
              {STARTER_PROMPTS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => props.onSendPrompt(item.prompt)}
                  className="flex min-h-[76px] flex-col items-center justify-center gap-2 rounded-2xl border border-slate-200/90 dark:border-[#252A41] bg-white/90 dark:bg-[#11131F]/90 px-3 py-3 text-xs font-medium text-slate-800 dark:text-slate-100 transition-colors hover:border-indigo-400 dark:hover:border-indigo-500 hover:bg-indigo-50/40 dark:hover:bg-[#181B2C]"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true">
                    <path d={item.iconPath} />
                  </svg>
                  <span className="whitespace-nowrap">{item.label}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-3 py-1">
            {props.session.messages.map((message, idx) => (
              <RenderMessageItem
                key={message.id}
                message={message}
                isStreaming={props.isStreaming && idx === props.session.messages.length - 1}
                onApproveToolProposal={props.onApproveToolProposal}
                onRejectToolProposal={props.onRejectToolProposal}
                onEditPrompt={props.onEditPrompt}
                onRegenerateReply={props.onRegenerateReply}
              />
            ))}
          </div>
        )}
      </div>

      <RenderPromptComposer
        prompt={props.prompt}
        documents={props.session.documents}
        webSearchEnabled={props.webSearchEnabled}
        jsonOutputMode={props.jsonOutputMode}
        isStreaming={props.isStreaming}
        onPromptChange={props.onPromptChange}
        onToggleWebSearch={props.onToggleWebSearch}
        onToggleJsonOutput={props.onToggleJsonOutput}
        onAttachFiles={props.onAttachFiles}
        onRemoveDocument={props.onRemoveDocument}
        onSubmit={() => props.onSendPrompt()}
        onStop={props.onStopStreaming}
      />
    </div>
  );
}
