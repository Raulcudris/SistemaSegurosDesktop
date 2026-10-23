import { Component, type ErrorInfo, type ReactNode } from 'react';

import { Icon } from './Icon';
import { Button } from './ui';

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[renderer] Error no controlado:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f4f6fb] p-6">
        <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <Icon name="alert" size={22} />
          </div>
          <h1 className="mt-4 text-lg font-bold text-slate-900">Algo salió mal</h1>
          <p className="mt-1 text-sm text-slate-500">
            La pantalla encontró un error inesperado. Tus datos están a salvo en la base de datos.
          </p>
          <pre className="mt-4 max-h-32 overflow-auto rounded-xl bg-slate-50 p-3 text-left text-[11px] text-slate-600">
            {this.state.error.message}
          </pre>
          <div className="mt-5 flex justify-center gap-2">
            <Button variant="secondary" onClick={() => this.setState({ error: null })}>
              Reintentar
            </Button>
            <Button variant="primary" icon="refresh" onClick={() => window.location.reload()}>
              Recargar aplicación
            </Button>
          </div>
        </div>
      </div>
    );
  }
}
