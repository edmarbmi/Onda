import { Component, type ErrorInfo, type ReactNode } from 'react';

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
    return {
      hasError: true,
      message: error?.message || 'Erro inesperado ao iniciar a interface.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Onda Global runtime error:', error, info);
  }

  private handleReload = () => {
    window.location.reload();
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0E0F12] text-[#F2F3F5] flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-xl bg-[#15171C] border border-white/[0.1] p-6 text-center space-y-4">
            <h1 className="text-xl font-semibold text-[#F2F3F5]">
              Não foi possível abrir o Onda Global
            </h1>
            <p className="text-sm text-[#989FA9] leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="px-5 py-2.5 rounded-lg bg-[#E5A93C] hover:bg-[#F3C15D] text-[#0E0F12] text-sm font-semibold transition-colors cursor-pointer"
            >
              Tentar novamente
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
