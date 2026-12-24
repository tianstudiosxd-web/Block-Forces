import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="ore-bg flex min-h-screen items-center justify-center p-6 text-white">
          <div className="ore-panel w-full max-w-md overflow-hidden text-center">
            <div className="ore-header px-5 py-3">
              <h1 className="font-mc-ten text-xl tracking-wider text-white uppercase [text-shadow:0_2px_0_#1e1e1f]">
                Something went wrong
              </h1>
            </div>
            <div className="p-6">
              <p className="font-mc-ten text-xs leading-relaxed text-[#cfd4dc]">
                {this.state.message}
              </p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="ore-btn-green font-mc-ten mt-6 inline-flex cursor-pointer items-center gap-2 px-6 py-3 text-sm tracking-wider uppercase"
              >
                <RefreshCw className="h-4 w-4" />
                Reload Game
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
