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
    <div className='space-y-3.5'>
      <div className='cn-stadium-panel backdrop-blur-xl p-5 rounded-3xl'>
        <h4 className='text-xs font-black uppercase italic text-sky-300 mb-1.5'>1. Ligas Nacionales (1ª y 2ª División)</h4>
        <p className='text-[11px] font-bold text-slate-200 leading-relaxed'>
          Hay 8 ligas nacionales (de 18 o 20 clubes según campeonato). Al cierre de la temporada, los <strong className='text-white'>3 últimos de 1ª descienden</strong> y los <strong className='text-white'>3 primeros de 2ª ascienden</strong>. El desempate oficial sigue Puntos → Diferencia de Goles → Goles a Favor.
        </p>
      </div>
      <div className='cn-stadium-panel backdrop-blur-xl p-5 rounded-3xl'>
        <h4 className='text-xs font-black uppercase italic text-cyan-300 mb-1.5'>2. Motor de Dados (ATT · OPP · DEF)</h4>
        <p className='text-[11px] font-bold text-slate-200 leading-relaxed'>
          Cada club genera tantas ocasiones por partido como su <strong className='text-white'>OPP</strong>. En cada ocasión, el atacante tira 1D6 y dispara si saca <strong className='text-white'>≤ ATT</strong>; el portero rival tira 1D6 y detiene el tiro si saca <strong className='text-white'>≤ DEF</strong>.
        </p>
      </div>
      <div className='cn-stadium-panel backdrop-blur-xl p-5 rounded-3xl'>
        <h4 className='text-xs font-black uppercase italic text-amber-300 mb-1.5'>3. Calendario de 42 Semanas y Copas UEFA</h4>
        <p className='text-[11px] font-bold text-slate-200 leading-relaxed'>
          La temporada dura 42 semanas con liga regular, <strong className='text-white'>Champions League</strong> (Top 4 de cada 1ª División), <strong className='text-white'>UEFA Europa League</strong> (5º–6º + 3º de grupo UCL), <strong className='text-white'>Copa Mundial</strong> y dos ventanas de mercado (Verano Sem. 1–2 e Invierno Sem. 21–24).
        </p>
      </div>
      <div className='cn-stadium-panel backdrop-blur-xl p-5 rounded-3xl'>
        <h4 className='text-xs font-black uppercase italic text-emerald-300 mb-1.5'>4. Modo Carrera DT</h4>
        <p className='text-[11px] font-bold text-slate-200 leading-relaxed'>
          Ajusta tu distribución táctica sin alterar la fuerza total, acumula <strong className='text-white'>PE</strong> para entrenar atributos hasta el tope estándar (<strong className='text-white'>5/5/4</strong>), sube tu reputación de <em>Desconocido</em> a <em>Leyenda</em> y cumple los objetivos de tu directiva.
        </p>
      </div>
      <div className='cn-stadium-panel backdrop-blur-xl p-5 rounded-3xl'>
        <h4 className='text-xs font-black uppercase italic text-indigo-300 mb-1.5'>5. Modo 100% Offline y Guardado Local</h4>
        <p className='text-[11px] font-bold text-slate-200 leading-relaxed'>
          Todas las simulaciones, tablas, carreras y palmarés se ejecutan y guardan automáticamente en tu dispositivo sin necesitar conexión a Internet.
        </p>
      </div>
    </div>
  </div>
);
