'use client'

import { useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080'

interface TopicStat {
  title: string
  difficulty: string
  avg_score: number
  completion_score: number
  status: string
}

interface Props {
  userId: string
  concept: string
  onRestart?: () => void
}

export default function ConceptSummary({ userId, concept, onRestart }: Props) {
  const [text, setText]           = useState('')
  const [streaming, setStreaming] = useState(true)
  const [stats, setStats]         = useState<TopicStat[]>([])
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const ctrl = new AbortController()
    const run = async () => {
      try {
        const r = await fetch(`${BASE}/api/summary/${encodeURIComponent(userId)}`, {
          method: 'POST',
          signal: ctrl.signal,
        })
        if (!r.ok) { setStreaming(false); return }
        const reader  = r.body!.getReader()
        const decoder = new TextDecoder()
        let buf = ''
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          buf += decoder.decode(value, { stream: true })
          const lines = buf.split('\n')
          buf = lines.pop() ?? ''
          for (const line of lines) {
            if (!line.startsWith('data: ')) continue
            const payload = JSON.parse(line.slice(6))
            if (payload.type === 'token') {
              setText(t => t + payload.text)
              bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
            } else if (payload.type === 'done') {
              setStats(payload.topic_summaries ?? [])
              setStreaming(false)
            }
          }
        }
      } catch (e: any) {
        if (e.name !== 'AbortError') setStreaming(false)
      }
    }
    run()
    return () => ctrl.abort()
  }, [userId])

  const overallAvg = stats.length
    ? Math.round(stats.reduce((s, t) => s + t.completion_score, 0) / stats.length)
    : 0

  return (
    <section className="max-w-3xl mx-auto py-4" aria-label="Learning journey complete">
      {/* Hero */}
      <div className="text-center mb-8 animate-fade-in">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-950/50 border border-emerald-500/30 mb-4">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          <span className="text-xs text-emerald-300 font-semibold uppercase tracking-wide">Learning Journey Complete</span>
        </div>
        <h1 className="text-3xl font-bold text-white mb-2">{concept}</h1>
        <p className="text-zinc-500 text-sm">Mastery Report · Powered by Gemini 2.5 Flash</p>

        {/* Big score */}
        {!streaming && (
          <div className="mt-6 inline-block">
            <ConceptScoreRing score={overallAvg} />
          </div>
        )}
      </div>

      {/* Topic performance grid */}
      {stats.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-8 animate-slide-up">
          {stats.map((t, i) => {
            const score = t.completion_score
            const color = score >= 80 ? 'text-emerald-400 border-emerald-500/20 bg-emerald-950/30'
                        : score >= 60 ? 'text-amber-400  border-amber-500/20  bg-amber-950/30'
                        :               'text-rose-400   border-rose-500/20   bg-rose-950/30'
            return (
              <div
                key={i}
                className={`rounded-xl border p-3 ${color}`}
                style={{ animationDelay: `${i * 60}ms` }}
              >
                <div className="flex items-start justify-between gap-1 mb-1">
                  <p className="text-xs font-semibold text-zinc-300 leading-snug">{t.title}</p>
                  <span className="text-sm font-bold shrink-0">{score}%</span>
                </div>
                <div className="h-1 bg-black/30 rounded-full overflow-hidden mt-1.5">
                  <div
                    className="h-full rounded-full transition-all duration-700"
                    style={{
                      width: `${score}%`,
                      background: score >= 80 ? '#34d399' : score >= 60 ? '#fbbf24' : '#f87171',
                    }}
                  />
                </div>
                <p className="text-[10px] text-zinc-600 mt-1 capitalize">{t.difficulty}</p>
              </div>
            )
          })}
        </div>
      )}

      {/* AI Summary */}
      <div className="bg-[#0c0c18] border border-[#1c1c2e] rounded-2xl p-6 mb-6">
        <div className="flex items-center gap-2 mb-4">
          <div className="w-6 h-6 rounded-full bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-xs" aria-hidden="true">✦</div>
          <span className="text-sm font-semibold text-zinc-300">AI Learning Summary</span>
          {streaming && (
            <span className="ml-auto flex gap-1">
              <span className="typing-dot" /><span className="typing-dot" /><span className="typing-dot" />
            </span>
          )}
        </div>

        <div
          className="prose-chat text-sm"
          role="article"
          aria-label="Learning journey summary"
        >
          <ReactMarkdown remarkPlugins={[remarkGfm]}>
            {text || (streaming ? '' : 'Summary unavailable.')}
          </ReactMarkdown>
          {streaming && text && (
            <span className="inline-flex gap-1 ml-1" aria-hidden="true">
              <span className="typing-dot" /><span className="typing-dot" /><span className="typing-dot" />
            </span>
          )}
        </div>
        <div ref={bottomRef} />
      </div>

      {/* Actions */}
      {!streaming && onRestart && (
        <div className="flex justify-center animate-fade-in">
          <button
            onClick={onRestart}
            className="flex items-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white text-sm font-semibold transition-all"
          >
            ⚡ Start a new learning journey
          </button>
        </div>
      )}
    </section>
  )
}

function ConceptScoreRing({ score }: { score: number }) {
  const r = 42
  const circ = 2 * Math.PI * r
  const offset = circ - (score / 100) * circ
  const color = score >= 80 ? '#34d399' : score >= 60 ? '#fbbf24' : '#f87171'
  return (
    <svg width="108" height="108" viewBox="0 0 108 108" aria-label={`Overall mastery score: ${score}%`}>
      <circle cx="54" cy="54" r={r} strokeWidth="5" stroke="#1a1a2e" fill="none" />
      <circle
        cx="54" cy="54" r={r}
        strokeWidth="5"
        stroke={color}
        fill="none"
        strokeLinecap="round"
        strokeDasharray={circ}
        strokeDashoffset={offset}
        transform="rotate(-90 54 54)"
        style={{ transition: 'stroke-dashoffset 1.5s cubic-bezier(.4,0,.2,1)' }}
      />
      <text x="54" y="52" textAnchor="middle" fill={color} fontSize="20" fontWeight="800">{score}</text>
      <text x="54" y="66" textAnchor="middle" fill="#52525b" fontSize="11">/ 100</text>
      <text x="54" y="80" textAnchor="middle" fill="#6366f1" fontSize="9" fontWeight="600">MASTERY</text>
    </svg>
  )
}
