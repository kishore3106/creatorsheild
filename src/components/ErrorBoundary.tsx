import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = error.message || 'Unexpected application error.';
    try {
      const parsed = JSON.parse(message) as { error?: string; operationType?: string; path?: string };
      if (parsed && typeof parsed === 'object' && parsed.error) {
        message = `Cloud sync permission or connectivity error (${parsed.operationType ?? 'operation'} on ${parsed.path ?? 'workspace'}): ${parsed.error}`;
      }
    } catch {
      // Keep plain error message
    }
    return { hasError: true, message };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#101010] text-white flex items-center justify-center p-6">
          <div className="max-w-lg w-full p-6 rounded-2xl border border-[#F05252]/40 bg-[#191919] space-y-4">
            <div className="flex items-center gap-3 text-[#F05252]">
              <ShieldAlert className="w-6 h-6 shrink-0" />
              <h1 className="font-display text-lg font-bold text-white">
                Workspace Recovery Needed
              </h1>
            </div>
            <p className="text-sm text-[#A3A3A3] break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] text-[#101010] text-sm font-semibold"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Reload CreatorShield</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
