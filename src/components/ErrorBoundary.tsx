import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  override componentDidCatch(error: Error): void {
    console.error('[SalmonDrift ErrorBoundary]', error);
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen w-full items-center justify-center bg-[#090d16] p-6 text-slate-100">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-slate-900/90 p-6 shadow-2xl">
            <p className="text-xs font-bold tracking-[0.2em] text-amber-400 uppercase">
              Salmon Drift v5.6
            </p>
            <h1 className="font-display mt-1 text-2xl font-bold text-white">
              Something went wrong
            </h1>
            <p className="mt-2 text-sm text-slate-300 select-text">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 cursor-pointer rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold tracking-wider text-slate-950 uppercase hover:bg-amber-400"
            >
              Reload Game
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
