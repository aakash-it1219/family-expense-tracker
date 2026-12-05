import { useInstallState, type InstallState } from './useInstallState'

export default function App() {
  const state = useInstallState()

  return (
    <main
      className="flex min-h-full flex-col items-center justify-center bg-slate-50 px-6 text-slate-900 dark:bg-slate-950 dark:text-slate-100"
      style={{
        paddingTop: 'max(2rem, env(safe-area-inset-top))',
        paddingBottom: 'max(2rem, env(safe-area-inset-bottom))',
      }}
    >
      <div className="w-full max-w-sm text-center">
        <img
          src={`${import.meta.env.BASE_URL}logo.svg`}
          alt=""
          className="mx-auto h-24 w-24 rounded-[1.6rem] shadow-lg"
        />
        <p className="mt-8 text-lg text-slate-500 dark:text-slate-400">Welcome to</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight">Family Expense Manager</h1>
        <p className="mt-3 text-slate-600 dark:text-slate-300">
          Track your family&apos;s spending in one place.
        </p>

        <InstallCard state={state} />
      </div>
    </main>
  )
}

function InstallCard({ state }: { state: InstallState }) {
  const card =
    'mt-10 rounded-2xl bg-white p-5 text-left shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800'

  switch (state.kind) {
    case 'installed':
      return (
        <div className={`${card} text-center`}>
          <p className="text-lg font-semibold text-teal-700 dark:text-teal-400">You&apos;re all set ✓</p>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            The app is installed on this device.
          </p>
        </div>
      )
    case 'ios':
      return (
        <div className={card}>
          <h2 className="font-semibold">Install on your iPhone</h2>
          <ol className="mt-3 space-y-3 text-sm text-slate-700 dark:text-slate-300">
            <li className="flex items-center gap-3">
              <Step n={1} />
              <span>
                Tap the <strong>Share</strong> button <ShareIcon /> in Safari
              </span>
            </li>
            <li className="flex items-center gap-3">
              <Step n={2} />
              <span>
                Choose <strong>Add to Home Screen</strong> <PlusIcon />
              </span>
            </li>
            <li className="flex items-center gap-3">
              <Step n={3} />
              <span>
                Tap <strong>Add</strong>, then open it from your Home Screen
              </span>
            </li>
          </ol>
        </div>
      )
    case 'prompt':
      return (
        <div className={`${card} text-center`}>
          <button
            type="button"
            onClick={state.install}
            className="w-full rounded-xl bg-teal-700 px-4 py-3 font-semibold text-white active:bg-teal-800"
          >
            Install app
          </button>
          <p className="mt-2 text-xs text-slate-500">Adds the app to your home screen.</p>
        </div>
      )
    case 'other':
      return (
        <div className={card}>
          <h2 className="font-semibold">Install on your phone</h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Open this page on your phone. On iPhone use Safari&apos;s <strong>Share → Add to Home Screen</strong>;
            on Android use the browser menu → <strong>Install app</strong>.
          </p>
        </div>
      )
  }
}

function Step({ n }: { n: number }) {
  return (
    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-700 text-xs font-bold text-white">
      {n}
    </span>
  )
}

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" className="inline h-5 w-5 -translate-y-0.5 text-blue-500" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-label="Share">
      <path d="M12 3v12M8 7l4-4 4 4" />
      <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
    </svg>
  )
}

function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" className="inline h-5 w-5 -translate-y-0.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="4" />
      <path d="M12 8v8M8 12h8" />
    </svg>
  )
}
