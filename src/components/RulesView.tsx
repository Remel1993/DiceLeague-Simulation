// Rules View Component (offline-ready)
import React from 'react';
import { ChevronLeft } from 'lucide-react';

export const RulesView = ({ setView }: { setView: (v: string) => void }) => (
  <div className='flex-grow px-4 pb-8 flex flex-col'>
    <header className='flex items-center gap-3 mb-6 pt-4'>
      <button onClick={() => setView('hub')} className='p-3 bg-[#0E1730]/80 backdrop-blur-md rounded-2xl text-slate-200 hover:text-white active:scale-95 transition-all border border-sky-400/20'>
        <ChevronLeft />
      </button>
      <h2 className='text-xl font-black uppercase italic text-transparent bg-clip-text bg-gradient-to-r from-white via-slate-100 to-sky-300 drop-shadow-md'>Reglas del Juego</h2>
    </header>
    <div className='space-y-4'>
      <div className='cn-stadium-panel backdrop-blur-xl p-6 rounded-3xl'>
        <h4 className='text-xs font-black uppercase italic text-sky-300 mb-2'>1. Dos Divisiones</h4>
        <p className='text-[11px] font-bold text-slate-200 leading-relaxed'>Cada liga tiene 1ª y 2ª división. Al finalizar ambas, los 3 últimos de Primera descienden y los 3 primeros de Segunda ascienden, heredando e intercambiando estadísticas.</p>
      </div>
      <div className='cn-stadium-panel backdrop-blur-xl p-6 rounded-3xl'>
        <h4 className='text-xs font-black uppercase italic text-cyan-300 mb-2'>2. Ataque y Defensa</h4>
        <p className='text-[11px] font-bold text-slate-200 leading-relaxed'>Para marcar gol, el atacante debe sacar un número menor o igual a su ATK. Si lo logra, el portero rival debe sacar un número <strong className='text-white'>menor o igual a su DEF</strong> para detenerlo.</p>
      </div>
      <div className='cn-stadium-panel backdrop-blur-xl p-6 rounded-3xl'>
        <h4 className='text-xs font-black uppercase italic text-indigo-300 mb-2'>3. Guardado Automático</h4>
        <p className='text-[11px] font-bold text-slate-200 leading-relaxed'>Tu progreso de todas las ligas se guarda automáticamente. Cualquier edición que hagas en los equipos perdurará durante tus temporadas.</p>
      </div>
    </div>
  </div>
);
