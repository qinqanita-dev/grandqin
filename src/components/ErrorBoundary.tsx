import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'Terjadi kesalahan tak terduga.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Application ErrorBoundary:', error, info);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      let friendly =
        'Terjadi kesalahan saat memproses data Firebase. Silakan muat ulang halaman.';
      try {
        const parsed = JSON.parse(this.state.message) as {
          error?: string;
          operationType?: string;
        };
        if (parsed?.error) {
          friendly = `Akses Firebase ditolak atau terputus (${parsed.operationType || 'read/write'}): ${parsed.error}`;
        }
      } catch {
        if (this.state.message) {
          friendly = this.state.message;
        }
      }

      return (
        <div className="min-h-screen w-full bg-[#0b1118] text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-3xl bg-slate-900/95 border border-white/15 p-6 text-center space-y-4 shadow-2xl">
            <h1 className="text-lg font-bold">Gangguan Koneksi Halaman</h1>
            <p className="text-xs text-slate-300 leading-relaxed break-words">
              {friendly}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-10 px-5 rounded-xl bg-white text-slate-950 font-semibold text-xs hover:bg-slate-100 cursor-pointer"
            >
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
