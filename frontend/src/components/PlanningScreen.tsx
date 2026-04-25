'use client'

import { useEffect, useState } from 'react'

const STEPS = [
  { id: 1, label: 'Understanding your goals',     ms: 400  },
  { id: 2, label: 'Analysing your background',    ms: 1100 },
  { id: 3, label: 'Mapping knowledge graph',      ms: 1900 },
  { id: 4, label: 'Sequencing optimal path',      ms: 2700 },
  { id: 5, label: 'Generating your curriculum',   ms: 3400 },
]

interface Props { concept: string; topicCount: number; onReady: () => void }

export default function PlanningScreen({ concept, topicCount, onReady }: Props) {
  const [step, setStep] = useState(0)
  const [done, setDone] = useState(false)

  useEffect(() => {
    const timers = STEPS.map((s, i) =>
      setTimeout(() => setStep(i + 1), s.ms)
    )
    const finish = setTimeout(() => {
      setDone(true)
      setTimeout(onReady, 600)
    }, 4200)
    return () => { timers.forEach(clearTimeout); clearTimeout(finish) }
  }, [onReady])

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#080810]"
      role="status"
      aria-label="Building your personalised learning curriculum"
    >
      {/* Neural network SVG */}
      <div className="mb-10 relative w-64 h-40" aria-hidden="true">
        <svg viewBox="0 0 260 160" className="w-full h-full" style={{ animation: 'brainPulse 2.5s ease-in-out infinite' }}>
          {/* Connections */}
          {[
            [40,80, 130,30], [40,80, 130,80], [40,80, 130,130],
            [130,30, 220,55], [130,80, 220,55], [130,80, 220,105],
            [130,130, 220,105],
          ].map(([x1,y1,x2,y2], i) => (
            <line
              key={i} x1={x1} y1={y1} x2={x2} y2={y2}
              stroke={step >= i ? '#6366f1' : '#27273a'}
              strokeWidth="1.5"
              strokeDasharray="200"
              strokeDashoffset={step >= i ? 0 : 200}
              style={{ transition: `stroke-dashoffset .5s ease ${i * .1}s, stroke .3s` }}
            />
          ))}
          {/* Nodes */}
          {[
            [40,80, 0], [130,30, 1], [130,80, 2], [130,130, 3], [220,55, 4], [220,105, 5],
          ].map(([cx,cy,si], i) => (
            <circle
              key={i} cx={cx} cy={cy} r={step > (si as number) ? 10 : 6}
              fill={step > (si as number) ? '#6366f1' : '#1e1e2e'}
              stroke={step > (si as number) ? '#818cf8' : '#3f3f56'}
              strokeWidth="1.5"
              style={{ transition: 'r .3s ease, fill .3s ease' }}
            />
          ))}
          {/* Gemini label */}
          <text x="130" y="175" textAnchor="middle" fill="#6366f1" fontSize="10" fontFamily="monospace">
            Gemini 2.5 Flash
          </text>
        </svg>
      </div>

      {/* Concept */}
      <p className="text-zinc-500 text-xs uppercase tracking-widest mb-1">Building path for</p>
      <h1 className="text-2xl font-bold text-white mb-8 text-center px-8">{concept}</h1>

      {/* Steps */}
      <div className="space-y-3 w-72" role="list">
        {STEPS.map((s, i) => {
          const active  = step === i + 1
          const passed  = step > i + 1
          const pending = step < i + 1
          return (
            <div
              key={s.id}
              role="listitem"
              className={`flex items-center gap-3 transition-all duration-300 ${pending ? 'opacity-30' : 'opacity-100'}`}
            >
              <div className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-all duration-300 ${
                passed  ? 'bg-brand-600' :
                active  ? 'ring-2 ring-brand-500 ring-offset-1 ring-offset-[#080810] bg-brand-600/20' :
                          'bg-surface-700'
              }`}>
                {passed ? (
                  <svg viewBox="0 0 10 10" className="w-3 h-3" aria-hidden="true">
                    <polyline points="1.5,5 4,7.5 8.5,2.5" fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                ) : active ? (
                  <span className="w-1.5 h-1.5 rounded-full bg-brand-400 animate-pulse" />
                ) : null}
              </div>
              <span className={`text-sm ${active ? 'text-white font-medium' : passed ? 'text-zinc-400' : 'text-zinc-600'}`}>
                {s.label}
              </span>
              {active && (
                <span className="ml-auto flex gap-0.5">
                  <span className="typing-dot" /><span className="typing-dot" /><span className="typing-dot" />
                </span>
              )}
            </div>
          )
        })}
      </div>

      {/* Done flash */}
      {done && (
        <div className="mt-8 animate-fade-in">
          <p className="text-brand-400 text-sm font-semibold text-center">
            ✦ {topicCount} topics ready — launching your path
          </p>
        </div>
      )}
    </div>
  )
}
