/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React from 'react';
import DiceFootballApp from './DiceFootballApp';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Error inesperado en la interfaz.'
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('ErrorBoundary capturó un fallo de renderizado:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className='min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6 font-sans'>
          <div className='w-full max-w-sm bg-slate-900/95 border border-red-500/30 rounded-3xl p-6 text-center shadow-2xl space-y-4'>
            <div className='w-14 h-14 mx-auto rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-400 text-2xl font-black'>
              !
            </div>
            <div className='space-y-1.5'>
              <h1 className='text-lg font-black uppercase italic text-white'>
                Algo salió mal
              </h1>
              <p className='text-xs text-slate-300 leading-relaxed'>
                Se produjo un error inesperado al mostrar esta pantalla. Tus datos guardados permanecen intactos.
              </p>
              {this.state.errorMessage && (
                <p className='text-[10px] font-mono text-red-300/80 bg-black/40 rounded-xl p-2 break-words border border-white/5'>
                  {this.state.errorMessage}
                </p>
              )}
            </div>
            <div className='flex flex-col gap-2 pt-1'>
              <button
                type='button'
                onClick={() => this.setState({ hasError: false, errorMessage: '' })}
                className='w-full py-3 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-black uppercase italic tracking-wider active:scale-95 transition-all'
              >
                Reintentar
              </button>
              <button
                type='button'
                onClick={() => {
                  try {
                    if (window.location.hash) window.location.hash = '';
                  } catch {}
                  this.setState({ hasError: false, errorMessage: '' });
                }}
                className='w-full py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-200 text-xs font-black uppercase italic tracking-wider active:scale-95 transition-all'
              >
                Volver al Menú
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <DiceFootballApp />
    </ErrorBoundary>
  );
}

