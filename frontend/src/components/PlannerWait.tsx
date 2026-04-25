'use client'

import { useEffect, useState } from 'react'

const MESSAGES = [
  'Analysing your performance…',
  'Identifying knowledge gaps…',
  'Recalibrating difficulty…',
  'Optimising topic sequence…',
  'Personalising your next steps…',
]

interface Props {
  topicTitle: string
  onReady: () => void
}

export default function PlannerWait({ topicTitle, onReady }: Props) {
  const [msgIdx, setMsgIdx] = useState(0)
  const [dots, setDots]     = useState(0)

  useEffect(() => {
    const msg = setInterval(() => setMsgIdx(i => (i + 1) % MESSAGES.length), 1800)
    const dot = setInterval(() => setDots(d => (d + 1) % 4), 500)
    return () => { clearInterval(msg); clearInterval(dot) }
  }, [])

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#080810]/95 backdrop-blur-sm"
      role="status"
      aria-label="AI Planner is refining your curriculum"
      aria-live="polite"
    >
      {/* Animated orbit rings */}
      <div className="relative w-32 h-32 mb-10" aria-hidden="true">
        {[0, 1, 2].map(i => (
          <div
            key={i}
            className="absolute inset-0 rounded-full border border-indigo-500/30"
            style={{
              animation: `spin ${3 + i * 1.5}s linear infinite ${i % 2 === 0 ? '' : 'reverse'}`,
              transform: `scale(${0.55 + i * 0.22})`,
            }}
          />
        ))}
        {/* Centre node */}
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="w-10 h-10 rounded-full bg-indigo-600/20 border border-indigo-500/50 flex items-center justify-center">
            <span className="text-indigo-400 text-lg">✦</span>
          </div>
        </div>
        {/* Orbiting dots */}
        {[0, 1, 2].map(i => (
          <div
            key={i}
            className="absolute w-2 h-2 rounded-full bg-indigo-500"
            style={{
              top: '50%',
              left: '50%',
              marginTop: '-4px',
              marginLeft: '-4px',
              animation: `orbit ${2 + i}s linear infinite`,
              transformOrigin: `0 ${28 + i * 18}px`,
            }}
          />
        ))}
      </div>

      <style>{`
        @keyframes orbit {
          from { transform: rotate(0deg) translateY(-38px); }
          to   { transform: rotate(360deg) translateY(-38px); }
        }
        @keyframes spin {
          from { transform: rotate(0deg); }
          to   { transform: rotate(360deg); }
        }
      `}</style>

      {/* Text */}
      <div className="flex items-center gap-2 mb-3">
        <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse" />
        <span className="text-xs text-indigo-400 font-semibold uppercase tracking-widest">AI Planner</span>
      </div>

      <h2 className="text-xl font-bold text-white mb-2 text-center px-8">
        Refining your curriculum
      </h2>
      <p className="text-sm text-zinc-500 mb-6 text-center px-8">
        Based on your <span className="text-zinc-300">"{topicTitle}"</span> session
      </p>

      <p className="text-sm text-zinc-400 h-5 transition-all duration-500 text-center">
        {MESSAGES[msgIdx]}{'.'.repeat(dots)}
      </p>

      <div className="mt-10 flex flex-col items-center gap-2">
        <div className="flex gap-1.5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="h-1 w-8 rounded-full bg-indigo-500/30 overflow-hidden"
            >
              <div
                className="h-full bg-indigo-500 rounded-full"
                style={{ animation: `fillBar 2.5s ease-in-out ${i * 0.4}s infinite` }}
              />
            </div>
          ))}
        </div>
        <p className="text-xs text-zinc-700 mt-1">Gemini 2.5 Flash · Service 2 Planner</p>
      </div>

      <style>{`
        @keyframes fillBar {
          0%  { width: 0%; }
          50% { width: 100%; }
          100%{ width: 0%; }
        }
      `}</style>

      {/* Skip after 20s */}
      <button
        onClick={onReady}
        className="mt-8 text-xs text-zinc-700 hover:text-zinc-500 transition-colors underline underline-offset-2"
        aria-label="Skip and continue to next topic"
      >
        Skip and continue anyway
      </button>
    </div>
  )
}
