import React from 'react';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';

interface AdminErrorBoundaryProps {
  resetKey: string;
  onResetToDashboard?: () => void;
  children: React.ReactNode;
}

interface AdminErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class AdminErrorBoundary extends React.Component<
  AdminErrorBoundaryProps,
  AdminErrorBoundaryState
> {
  constructor(props: AdminErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): AdminErrorBoundaryState {
    const message =
      error instanceof Error
        ? error.message
        : 'Une erreur inattendue est survenue lors du rendu de cette vue.';
    return { hasError: true, errorMessage: message };
  }

  static isChunkOrDispatcherError(message: string): boolean {
    return /resolveDispatcher|Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk/i.test(
      message
    );
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('[AdminErrorBoundary]', error, info.componentStack);
    const msg = error instanceof Error ? error.message : String(error || '');
    if (typeof window !== 'undefined' && AdminErrorBoundary.isChunkOrDispatcherError(msg)) {
      try {
        const key = 'erp_chunk_reload_ts';
        const last = Number(sessionStorage.getItem(key) || '0');
        if (Date.now() - last > 8000) {
          sessionStorage.setItem(key, String(Date.now()));
          window.location.reload();
        }
      } catch {
        // ignore storage errors
      }
    }
  }

  componentDidUpdate(prevProps: AdminErrorBoundaryProps): void {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  handleRetry = () => {
    if (
      typeof window !== 'undefined' &&
      AdminErrorBoundary.isChunkOrDispatcherError(this.state.errorMessage)
    ) {
      window.location.reload();
      return;
    }
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="bg-white border border-rose-200 rounded-2xl p-6 sm:p-8 shadow-sm max-w-2xl mx-auto my-8">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-base font-bold text-slate-900">
                Cette vue a rencontré une erreur d&apos;affichage
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Votre session et vos données restent intactes. Vous pouvez recharger uniquement cette section ou revenir au tableau de bord sans perdre votre travail.
              </p>
              {this.state.errorMessage && (
                <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-700 break-words">
                  {this.state.errorMessage}
                </div>
              )}
              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={this.handleRetry}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Recharger cette vue
                </button>
                {this.props.onResetToDashboard && (
                  <button
                    type="button"
                    onClick={() => {
                      this.setState({ hasError: false, errorMessage: '' });
                      this.props.onResetToDashboard?.();
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
                  >
                    <Home className="w-3.5 h-3.5" />
                    Retour au Tableau de bord
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
