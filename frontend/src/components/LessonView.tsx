'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { streamTeach, getDiagram } from '@/lib/api'
import type { Topic, Assessment, Verdict, GcpService } from '@/lib/api'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism'
import GcpServiceBadge from './GcpServiceBadge'

type Phase = 'learn' | 'practice' | 'test' | 'feedback'

interface Msg {
  role: 'user' | 'bot'
  text: string
  streaming?: boolean
}

interface Props {
  userId: string
  topic: Topic
  level: string
  style: string
  onComplete: (allDone?: boolean) => void
  onBack: () => void
}

const PHASES: { id: Phase; label: string; desc: string }[] = [
  { id: 'learn',    label: 'Learn',    desc: 'Explanation + examples'  },
  { id: 'practice', label: 'Practice', desc: '2 hands-on exercises'     },
  { id: 'test',     label: 'Test',     desc: '3 assessment questions'   },
  { id: 'feedback', label: 'Feedback', desc: 'Score + readiness verdict'},
]

const PHASE_STARTER: Record<Phase, (topicTitle: string) => string> = {
  learn:    t => `Please teach me about: ${t}`,
  practice: _ => "I'm ready to practice!",
  test:     _ => "I'm ready for the test!",
  feedback: _ => "Please give me my final feedback and score.",
}

export default function LessonView({ userId, topic, level, style, onComplete, onBack }: Props) {
  const [phase, setPhase]       = useState<Phase>('learn')
  const [msgs, setMsgs]         = useState<Msg[]>([])
  const [input, setInput]       = useState('')
  const [streaming, setStreaming]     = useState(false)
  const [assessment, setAssessment]   = useState<Assessment | null>(null)
  const [verdict, setVerdict]         = useState<Verdict | null>(null)
  const [activeServices, setActiveServices] = useState<GcpService[]>([])
  const [firedService, setFiredService]     = useState<GcpService | null>(null)
  const [diagram, setDiagram]         = useState<string | null>(null)
  const [diagramLoading, setDiagramLoading] = useState(false)
  const [allTopicsDone, setAllTopicsDone]   = useState(false)
  const ctrlRef   = useRef<AbortController | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const inputRef  = useRef<HTMLTextAreaElement>(null)

  const scroll = useCallback(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [])

  useEffect(() => { scroll() }, [msgs, scroll])

  // Auto-start LEARN
  useEffect(() => {
    triggerBot('learn', PHASE_STARTER.learn(topic.title))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Poll for concept diagram while in learn phase
  useEffect(() => {
    if (phase !== 'learn') return
    setDiagramLoading(true)
    const poll = setInterval(async () => {
      const b64 = await getDiagram(userId, topic.id)
      if (b64) {
        setDiagram(b64)
        setDiagramLoading(false)
        clearInterval(poll)
      }
    }, 6000)
    return () => { clearInterval(poll); setDiagramLoading(false) }
  }, [phase, userId, topic.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const triggerBot = (p: Phase, userMsg: string) => {
    ctrlRef.current?.abort()
    setStreaming(true)
    setAssessment(null)
    setFiredService(null)

    setMsgs(m => [
      ...m,
      { role: 'user', text: userMsg },
      { role: 'bot',  text: '', streaming: true },
    ])

    ctrlRef.current = streamTeach(userId, topic.id, p, userMsg, {
      onToken: token => {
        setMsgs(m => m.map((msg, i) =>
          i === m.length - 1 ? { ...msg, text: msg.text + token } : msg
        ))
        scroll()
      },
      onServicesActive: svcs => setActiveServices(svcs),
      onServiceFired:   name => {
        setFiredService(name)
        setTimeout(() => setFiredService(null), 2000)
      },
      onAssessment:        a => setAssessment(a),
      onVerdict:           v => setVerdict(v),
      onAllTopicsComplete: () => setAllTopicsDone(true),
      onDone: () => {
        setStreaming(false)
        setMsgs(m => m.map((msg, i) => i === m.length - 1 ? { ...msg, streaming: false } : msg))
      },
      onError: err => {
        setStreaming(false)
        setMsgs(m => m.map((msg, i) =>
          i === m.length - 1 ? { ...msg, text: `⚠ ${err}`, streaming: false } : msg
        ))
      },
    })
  }

  const send = () => {
    const text = input.trim()
    if (!text || streaming) return
    setInput('')
    triggerBot(phase, text)
  }

  const advancePhase = () => {
    const idx  = PHASES.findIndex(p => p.id === phase)
    const next = PHASES[idx + 1]
    if (!next) { onComplete(); return }
    setPhase(next.id)
    setVerdict(null)
    setAssessment(null)
    triggerBot(next.id, PHASE_STARTER[next.id](topic.title))
  }

  const phaseIdx = PHASES.findIndex(p => p.id === phase)
  const isInteractive = phase === 'practice' || phase === 'test'

  return (
    <section
      className="max-w-3xl mx-auto flex flex-col"
      style={{ height: 'calc(100vh - 5rem)' }}
      aria-label={`Lesson: ${topic.title}`}
    >
      {/* ── Top bar ── */}
      <div className="shrink-0 mb-3">
        <div className="flex items-center gap-2 mb-3">
          <button
            onClick={onBack}
            aria-label="Back to curriculum"
            className="text-zinc-600 hover:text-zinc-300 transition-colors text-sm px-2 py-1 rounded-lg hover:bg-[#1a1a2a]"
          >
            ← Back
          </button>
          <span className="text-zinc-700 text-sm">·</span>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-zinc-200 truncate">{topic.title}</p>
            <p className="text-[11px] text-zinc-600">{topic.difficulty} · {topic.estimated_minutes}m estimated</p>
          </div>
        </div>

        {/* Phase stepper */}
        <nav aria-label="Lesson phases" className="flex gap-1">
          {PHASES.map((p, i) => {
            const past    = i < phaseIdx
            const current = i === phaseIdx
            return (
              <div
                key={p.id}
                className={`flex-1 relative rounded-xl overflow-hidden border text-center py-2 px-1 transition-all duration-300 ${
                  past    ? 'border-indigo-800/40 bg-indigo-950/20' :
                  current ? 'border-indigo-500/60 phase-pill-active' :
                            'border-[#1a1a2a] bg-[#0d0d16]'
                }`}
                aria-current={current ? 'step' : undefined}
              >
                <p className={`text-xs font-semibold ${current ? 'text-white' : past ? 'text-indigo-400' : 'text-zinc-600'}`}>
                  {p.label}
                  {past && <span className="ml-1">✓</span>}
                </p>
                <p className="text-[10px] hidden sm:block mt-0.5 truncate text-zinc-600">{p.desc}</p>
              </div>
            )
          })}
        </nav>

        {/* GCP services strip */}
        {activeServices.length > 0 && (
          <div className="mt-2">
            <GcpServiceBadge active={activeServices} fired={firedService} />
          </div>
        )}
      </div>

      {/* ── Chat ── */}
      <div
        className="flex-1 overflow-y-auto space-y-3 pr-0.5 pb-2"
        role="log"
        aria-live="polite"
        aria-label="Lesson conversation"
      >
        {msgs.map((m, i) => (
          <div
            key={i}
            className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'} animate-fade-in`}
          >
            {m.role === 'bot' && (
              <div className="w-6 h-6 rounded-full bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-[10px] mr-2 shrink-0 mt-1.5" aria-hidden="true">
                ✦
              </div>
            )}
            <div
              className={`max-w-[90%] text-sm rounded-2xl ${
                m.role === 'user'
                  ? 'bg-indigo-600 text-white px-4 py-3 rounded-br-sm'
                  : 'bg-[#0f0f18] border border-[#1c1c2e] text-zinc-200 px-4 py-3 rounded-bl-sm w-full prose-chat'
              }`}
            >
              {m.role === 'bot' ? (
                <>
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      code({ className, children, ...rest }: any) {
                        const lang = /language-(\w+)/.exec(className || '')?.[1]
                        if (!lang) {
                          return <code className={className} {...rest}>{children}</code>
                        }
                        return (
                          <SyntaxHighlighter
                            style={vscDarkPlus as any}
                            language={lang}
                            PreTag="div"
                            customStyle={{ borderRadius: '8px', fontSize: '0.82rem', margin: '0.5rem 0' }}
                          >
                            {String(children).replace(/\n$/, '')}
                          </SyntaxHighlighter>
                        )
                      },
                    }}
                  >
                    {m.text}
                  </ReactMarkdown>
                  {m.streaming && (
                    <span className="inline-flex gap-1 ml-1 mt-1" aria-hidden="true">
                      <span className="typing-dot" /><span className="typing-dot" /><span className="typing-dot" />
                    </span>
                  )}
                </>
              ) : m.text}
            </div>
          </div>
        ))}

        {/* Concept diagram slot */}
        {phase === 'learn' && (
          <div className="flex justify-start animate-fade-in ml-8">
            {diagramLoading && !diagram && (
              <div className="bg-[#0f0f18] border border-[#1c1c2e] rounded-2xl p-4 w-64">
                <div className="flex items-center gap-2 mb-3">
                  <span className="w-1.5 h-1.5 rounded-full bg-purple-500 animate-pulse" />
                  <span className="text-xs text-purple-400 font-medium">Imagen 3 generating diagram…</span>
                </div>
                <div className="shimmer h-32 rounded-lg" />
                <div className="shimmer h-2 rounded mt-2 w-3/4" />
                <div className="shimmer h-2 rounded mt-1.5 w-1/2" />
              </div>
            )}
            {diagram && (
              <div className="bg-[#0f0f18] border border-purple-500/20 rounded-2xl p-3 animate-fade-in">
                <p className="text-xs text-purple-400 font-medium mb-2 flex items-center gap-1.5">
                  <span>🖼</span> Concept diagram · Imagen 3
                </p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`data:image/png;base64,${diagram}`}
                  alt={`Visual diagram for ${topic.title}`}
                  className="max-w-xs rounded-xl"
                />
              </div>
            )}
          </div>
        )}

        {/* Assessment card */}
        {assessment && (
          <div className="ml-8 animate-slide-up">
            <AssessmentCard assessment={assessment} />
          </div>
        )}

        {/* Verdict card */}
        {verdict && (
          <div className="ml-8 animate-slide-up">
            <VerdictCard verdict={verdict} />
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* ── Phase advance / input ── */}
      <div className="shrink-0 mt-2 space-y-2">
        {/* Next phase button — shown when not streaming and not in interactive input mode */}
        {!streaming && msgs.length > 1 && !isInteractive && (
          <div className="flex justify-end">
            {phase !== 'feedback' ? (
              <button
                onClick={advancePhase}
                className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white text-sm font-semibold px-5 py-2.5 rounded-xl transition-all"
              >
                {PHASES[phaseIdx + 1]?.label ?? 'Next'}
                <span aria-hidden="true">→</span>
              </button>
            ) : verdict ? (
              <button
                onClick={() => onComplete(allTopicsDone)}
                className={`flex items-center gap-2 text-sm font-semibold px-5 py-2.5 rounded-xl transition-all active:scale-95 ${
                  allTopicsDone
                    ? 'bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white'
                    : verdict.verdict === 'ready_to_advance'
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    : 'bg-amber-600  hover:bg-amber-500  text-white'
                }`}
              >
                {allTopicsDone
                  ? '🎉 View Learning Summary'
                  : verdict.verdict === 'ready_to_advance'
                  ? '✓ Complete Topic'
                  : '↺ Review Later'}
              </button>
            ) : null}
          </div>
        )}

        {/* Text input for practice/test phases */}
        {isInteractive && (
          <form
            onSubmit={e => { e.preventDefault(); send() }}
            className="flex gap-2"
            aria-label="Submit your answer"
          >
            <textarea
              ref={inputRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }}
              placeholder={phase === 'practice' ? 'Write your solution or explanation…  (Enter to submit)' : 'Type your answer…  (Enter to submit)'}
              disabled={streaming}
              aria-label="Your answer"
              rows={3}
              maxLength={4000}
              className="flex-1 resize-none bg-[#0f0f18] border border-[#1c1c2e] focus:border-indigo-500/50 rounded-xl px-4 py-3 text-sm placeholder-zinc-600 focus:outline-none transition-colors disabled:opacity-50 font-mono"
            />
            <button
              type="submit"
              disabled={streaming || !input.trim()}
              aria-label="Submit answer"
              className="self-end bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 active:scale-95 text-white rounded-xl px-4 py-3 text-sm font-semibold transition-all"
            >
              →
            </button>
          </form>
        )}
      </div>
    </section>
  )
}

// ── Sub-components ────────────────────────────────────────────────────────────

function AssessmentCard({ assessment }: { assessment: Assessment }) {
  const score = assessment.score
  const color = score >= 80 ? '#34d399' : score >= 60 ? '#fbbf24' : '#f87171'
  const r = 20
  const circ = 2 * Math.PI * r
  const offset = circ - (score / 100) * circ

  return (
    <div className="bg-[#0c0c18] border border-[#1c1c2e] rounded-2xl p-4">
      <div className="flex items-start gap-4">
        {/* Score ring */}
        <svg width="54" height="54" viewBox="0 0 54 54" className="shrink-0" aria-label={`Score ${score} out of 100`}>
          <circle cx="27" cy="27" r={r} strokeWidth="3.5" className="score-ring-track" />
          <circle
            cx="27" cy="27" r={r}
            strokeWidth="3.5"
            stroke={color}
            strokeDasharray={circ}
            strokeDashoffset={offset}
            transform="rotate(-90 27 27)"
            className="score-ring-fill"
          />
          <text x="27" y="31" textAnchor="middle" fill={color} fontSize="11" fontWeight="700">{score}</text>
        </svg>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs font-semibold text-zinc-300 uppercase tracking-wide">Assessment</span>
            <span className={`text-[11px] px-1.5 py-0.5 rounded border capitalize font-medium ${
              assessment.understanding_level === 'high'   ? 'text-emerald-400 border-emerald-500/30 bg-emerald-950/40' :
              assessment.understanding_level === 'medium' ? 'text-amber-400  border-amber-500/30  bg-amber-950/40' :
                                                            'text-rose-400   border-rose-500/30   bg-rose-950/40'
            }`}>
              {assessment.understanding_level}
            </span>
          </div>

          <p className="text-xs text-zinc-400 italic leading-relaxed mb-2">{assessment.encouragement}</p>

          {assessment.key_concepts_demonstrated.length > 0 && (
            <div className="flex flex-wrap gap-1 mb-1">
              {assessment.key_concepts_demonstrated.slice(0, 4).map((c, i) => (
                <span key={i} className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-950/50 text-emerald-400 border border-emerald-500/20">
                  ✓ {c}
                </span>
              ))}
            </div>
          )}

          {assessment.misconceptions.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {assessment.misconceptions.slice(0, 3).map((m, i) => (
                <span key={i} className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-950/50 text-amber-400 border border-amber-500/20">
                  ⚠ {m}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function VerdictCard({ verdict }: { verdict: Verdict }) {
  const ready = verdict.verdict === 'ready_to_advance'
  const score = verdict.score
  const r = 28
  const circ = 2 * Math.PI * r
  const offset = circ - (score / 100) * circ
  const color = ready ? '#34d399' : '#fbbf24'

  return (
    <div className={`rounded-2xl border p-5 ${ready ? 'border-emerald-500/30 bg-[#0a140f]' : 'border-amber-500/30 bg-[#130f06]'}`}>
      <div className="flex items-start gap-5">
        {/* Big score ring */}
        <svg width="72" height="72" viewBox="0 0 72 72" className="shrink-0" aria-label={`Final score ${score} out of 100`}>
          <circle cx="36" cy="36" r={r} strokeWidth="4" className="score-ring-track" />
          <circle
            cx="36" cy="36" r={r}
            strokeWidth="4"
            stroke={color}
            strokeDasharray={circ}
            strokeDashoffset={offset}
            transform="rotate(-90 36 36)"
            className="score-ring-fill"
          />
          <text x="36" y="39" textAnchor="middle" fill={color} fontSize="13" fontWeight="800">{score}</text>
          <text x="36" y="50" textAnchor="middle" fill="#52525b" fontSize="8">/100</text>
        </svg>

        <div className="flex-1 min-w-0">
          <h3 className={`text-base font-bold mb-1 ${ready ? 'text-emerald-300' : 'text-amber-300'}`}>
            {ready ? '🎉 Ready to advance' : '🔄 Needs more practice'}
          </h3>

          {verdict.strengths.length > 0 && (
            <div className="mb-2">
              <p className="text-[11px] text-emerald-500 font-semibold uppercase tracking-wide mb-1">Strengths</p>
              <ul className="space-y-0.5">
                {verdict.strengths.map((s, i) => (
                  <li key={i} className="text-xs text-zinc-300 flex items-start gap-1.5">
                    <span className="text-emerald-500 mt-0.5 shrink-0">✓</span>{s}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {verdict.gaps.length > 0 && (
            <div>
              <p className="text-[11px] text-amber-500 font-semibold uppercase tracking-wide mb-1">To revisit</p>
              <ul className="space-y-0.5">
                {verdict.gaps.map((g, i) => (
                  <li key={i} className="text-xs text-zinc-400 flex items-start gap-1.5">
                    <span className="text-amber-500 mt-0.5 shrink-0">→</span>{g}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
