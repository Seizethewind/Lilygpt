export function RenderErrorBanner(props: {
  message: string | null;
  onDismiss: () => void;
}) {
  if (!props.message) {
    return null;
  }

  return (
    <div className="mx-auto mt-4 max-w-4xl px-4 sm:px-6">
      <div className="flex items-center justify-between gap-4 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-800 dark:text-red-200">
        <span>{props.message}</span>
        <button
          type="button"
          onClick={props.onDismiss}
          className="font-medium underline whitespace-nowrap shrink-0"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
