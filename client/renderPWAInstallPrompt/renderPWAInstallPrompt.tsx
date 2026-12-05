export function RenderPWAInstallButton(props: {
  canInstall: boolean;
  showIosGuide: boolean;
  onPromptInstall: () => void;
  onCloseIosGuide: () => void;
}) {
  if (!props.canInstall) return null;

  return (
    <>
      <button
        type="button"
        onClick={props.onPromptInstall}
        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#16192A] px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2238] whitespace-nowrap shrink-0"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
          <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" />
        </svg>
        <span className="hidden sm:inline">Install App</span>
      </button>

      {props.showIosGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#11131F] p-5 space-y-3 shadow-xl">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Install Lilygpt on iOS</h3>
            <ol className="list-decimal pl-4 text-xs text-slate-600 dark:text-slate-300 space-y-1.5">
              <li>Tap the Safari Share button at the bottom or top of your screen.</li>
              <li>Scroll down and tap &ldquo;Add to Home Screen&rdquo;.</li>
              <li>Tap &ldquo;Add&rdquo; to launch Lilygpt fullscreen like a native app.</li>
            </ol>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={props.onCloseIosGuide}
                className="min-h-[38px] rounded-lg bg-indigo-600 px-4 text-xs font-medium text-white"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function RenderOfflineBanner(props: { isOnline: boolean }) {
  if (props.isOnline) return null;
  return (
    <div
      role="status"
      className="border-b border-amber-200/80 dark:border-amber-900/50 bg-amber-50/90 dark:bg-amber-950/40 px-4 py-1.5 text-center text-xs font-medium text-amber-800 dark:text-amber-200"
    >
      Offline Mode — Using local AI &amp; cached workspace files
    </div>
  );
}
