import React, { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected error occurred.',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('JOY & BITHI ErrorBoundary caught:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      let friendly = this.state.errorMessage;
      try {
        const parsed = JSON.parse(this.state.errorMessage);
        if (parsed && parsed.error) {
          friendly = `Database access notice (${parsed.operationType || 'operation'}): ${parsed.error}`;
        }
      } catch {
        // non-JSON error
      }

      return (
        <div className="min-h-screen bg-[#FAF8F4] text-[#141414] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#E5DEC9] rounded-xl p-8 text-center shadow-sm">
            <p className="text-xs uppercase tracking-[0.2em] text-[#7A6332] mb-2">JOY &amp; BITHI</p>
            <h2 className="font-display text-3xl font-semibold mb-3">Something paused unexpectedly</h2>
            <p className="text-sm text-[#525252] mb-6 leading-relaxed">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-6 py-2.5 bg-[#141414] text-[#FAF8F4] text-sm font-medium rounded-lg hover:bg-[#2A2A2A] transition-colors"
            >
              Reload Storefront
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
