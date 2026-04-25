'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { streamTeach, getDiagram } from '@/lib/api'
import type { Topic, Assessment, Verdict } from '@/lib/api'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism'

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
  onComplete: () => void
  onBack: () => void
}

const PHASE_LABELS: Record<Phase, string> = {
  learn:    'Learn',
  practice: 'Practice',
  test:     'Test',
  feedback: 'Feedback',
}

const PHASE_ORDER: Phase[] = ['learn', 'practice', 'test', 'feedback']

export default function LessonView({ userId, topic, level, style, onComplete, onBack }: Props) {
  const [phase, setPhase]   = useState<Phase>('learn')
  const [msgs, setMsgs]     = useState<Msg[]>([])
  const [input, setInput]   = useState('')
  const [streaming, setStreaming] = useState(false)
  const [assessment, setAssessment] = useState<Assessment | null>(null)
  const [verdict, setVerdict]   = useState<Verdict | null>(null)
  const [diagram, setDiagram]   = useState<string | null>(null)
  const ctrlRef  = useRef<AbortController | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)

  const scrollBottom = useCallback(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [])

  // Auto-start LEARN phase
  useEffect(() => {
    triggerBot('learn', `Please teach me about: ${topic.title}`)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Poll for diagram after learn phase
  useEffect(() => {
    if (phase !== 'learn') return
    const interval = setInterval(async () => {
      const b64 = await getDiagram(userId, topic.id)
      if (b64) { setDiagram(b64); clearInterval(interval) }
    }, 5000)
    return () => clearInterval(interval)
  }, [phase, userId, topic.id])

  useEffect(() => { scrollBottom() }, [msgs, scrollBottom])

  const triggerBot = (p: Phase, userMsg: string) => {
    setStreaming(true)
    const botIdx = msgs.length + 1
    setMsgs(m => [
      ...m,
      { role: 'user', text: userMsg },
      { role: 'bot', text: '', streaming: true },
    ])

    ctrlRef.current = streamTeach(
      userId, topic.id, p, userMsg,
      (token) => {
        setMsgs(m => m.map((msg, i) =>
          i === m.length - 1 ? { ...msg, text: msg.text + token } : msg
        ))
        scrollBottom()
      },
      (a) => setAssessment(a),
      (v) => setVerdict(v),
      () => {
        setStreaming(false)
        setMsgs(m => m.map((msg, i) =>
          i === m.length - 1 ? { ...msg, streaming: false } : msg
        ))
      },
      (err) => {
        setStreaming(false)
        setMsgs(m => m.map((msg, i) =>
          i === m.length - 1 ? { ...msg, text: `Error: ${err}`, streaming: false } : msg
        ))
      }
    )
  }

  const send = () => {
    const text = input.trim()
    if (!text || streaming) return
    setInput('')
    triggerBot(phase, text)
  }

  const advancePhase = () => {
    const next = PHASE_ORDER[PHASE_ORDER.indexOf(phase) + 1]
    if (!next) { onComplete(); return }
    setPhase(next)
    setAssessment(null)
    const starters: Record<Phase, string> = {
      learn:    '',
      practice: "I'm ready to practice!",
      test:     "I'm ready for the test!",
      feedback: "Please give me feedback on my performance.",
    }
    triggerBot(next, starters[next])
  }

  const phaseIdx = PHASE_ORDER.indexOf(phase)

  return (
    <section className="max-w-3xl mx-auto flex flex-col h-[calc(100vh-5rem)]" aria-label={`Lesson: ${topic.title}`}>
      {/* Header */}
      <div className="mb-4">
        <div className="flex items-center gap-2 mb-2">
          <button
            onClick={onBack}
            aria-label="Back to curriculum"
            className="text-zinc-500 hover:text-zinc-200 transition-colors text-sm"
          >
            ← Back
          </button>
          <span className="text-zinc-600">·</span>
          <span className="text-zinc-300 text-sm font-medium truncate">{topic.title}</span>
        </div>

        {/* Phase stepper */}
        <nav aria-label="Lesson phases" className="flex gap-1">
          {PHASE_ORDER.map((p, i) => (
            <div
              key={p}
              className={`flex-1 text-center text-xs py-1.5 rounded-lg border font-medium transition-colors ${
                i < phaseIdx
                  ? 'border-brand-700/50 bg-brand-900/40 text-brand-400'
                  : i === phaseIdx
                  ? 'border-brand-500 bg-brand-600/20 text-brand-300'
                  : 'border-surface-600 bg-surface-800 text-zinc-600'
              }`}
              aria-current={i === phaseIdx ? 'step' : undefined}
            >
              {PHASE_LABELS[p]}
            </div>
          ))}
        </nav>
      </div>

      {/* Chat */}
      <div
        className="flex-1 overflow-y-auto space-y-3 pr-1"
        role="log"
        aria-live="polite"
        aria-label="Lesson conversation"
      >
        {msgs.map((m, i) => (
          <div
            key={i}
            className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'} animate-fade-in`}
          >
            <div
              className={`max-w-[90%] px-4 py-3 rounded-2xl text-sm ${
                m.role === 'user'
                  ? 'bg-brand-600 text-white rounded-br-sm'
                  : 'bg-surface-800 text-zinc-100 rounded-bl-sm prose-chat w-full'
              }`}
            >
              {m.role === 'bot' ? (
                <>
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      code({ node, className, children, ...props }: any) {
                        const match = /language-(\w+)/.exec(className || '')
                        const inline = !match
                        return inline ? (
                          <code className={className} {...props}>{children}</code>
                        ) : (
                          <SyntaxHighlighter
                            style={vscDarkPlus as any}
                            language={match[1]}
                            PreTag="div"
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
                    <span className="inline-flex gap-1 ml-1">
                      <span className="typing-dot" />
                      <span className="typing-dot" />
                      <span className="typing-dot" />
                    </span>
                  )}
                </>
              ) : m.text}
            </div>
          </div>
        ))}

        {/* Concept diagram */}
        {diagram && phase === 'learn' && (
          <div className="flex justify-start animate-fade-in">
            <div className="bg-surface-800 rounded-2xl p-3 border border-surface-600">
              <p className="text-xs text-zinc-500 mb-2">🖼 Concept diagram</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`data:image/png;base64,${diagram}`}
                alt={`Concept diagram for ${topic.title}`}
                className="max-w-xs rounded-lg"
              />
            </div>
          </div>
        )}

        {/* Assessment card */}
        {assessment && (
          <div className="animate-slide-up bg-surface-700/50 border border-surface-600 rounded-xl p-4 text-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="font-semibold text-zinc-300">Assessment</span>
              <ScorePill score={assessment.score} />
            </div>
            <p className="text-zinc-400 text-xs italic">{assessment.encouragement}</p>
            {assessment.misconceptions.length > 0 && (
              <div className="mt-2">
                <p className="text-xs text-amber-400 font-medium">Watch out for:</p>
                <ul className="text-xs text-zinc-400 list-disc ml-4 mt-1 space-y-0.5">
                  {assessment.misconceptions.map((m, i) => <li key={i}>{m}</li>)}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Verdict card */}
        {verdict && (
          <div className={`animate-slide-up border rounded-xl p-4 text-sm ${
            verdict.verdict === 'ready_to_advance'
              ? 'bg-emerald-900/20 border-emerald-500/40'
              : 'bg-amber-900/20 border-amber-500/40'
          }`}>
            <div className="flex items-center justify-between mb-2">
              <span className="font-semibold">
                {verdict.verdict === 'ready_to_advance' ? '🎉 Ready to advance!' : '🔄 Needs review'}
              </span>
              <ScorePill score={verdict.score} />
            </div>
            {verdict.strengths.length > 0 && (
              <div className="mb-2">
                <p className="text-xs text-emerald-400 font-medium">Strengths</p>
                <ul className="text-xs text-zinc-300 list-disc ml-4 mt-1 space-y-0.5">
                  {verdict.strengths.map((s, i) => <li key={i}>{s}</li>)}
                </ul>
              </div>
            )}
            {verdict.gaps.length > 0 && (
              <div>
                <p className="text-xs text-amber-400 font-medium">Gaps</p>
                <ul className="text-xs text-zinc-300 list-disc ml-4 mt-1 space-y-0.5">
                  {verdict.gaps.map((g, i) => <li key={i}>{g}</li>)}
                </ul>
              </div>
            )}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Phase advance button */}
      {!streaming && msgs.length > 0 && (
        <div className="mt-2 flex gap-2">
          {phase !== 'feedback' ? (
            <button
              onClick={advancePhase}
              className="ml-auto bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium px-4 py-2 rounded-xl transition-colors"
            >
              Next: {PHASE_LABELS[PHASE_ORDER[phaseIdx + 1] ?? 'feedback']} →
            </button>
          ) : verdict && (
            <button
              onClick={onComplete}
              className="ml-auto bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium px-4 py-2 rounded-xl transition-colors"
            >
              Complete Topic ✓
            </button>
          )}
        </div>
      )}

      {/* Input — shown during interactive phases */}
      {(phase === 'practice' || phase === 'test') && (
        <form
          onSubmit={e => { e.preventDefault(); send() }}
          className="mt-2 flex gap-2"
          aria-label="Answer input"
        >
          <input
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder={phase === 'practice' ? 'Submit your exercise solution…' : 'Enter your answer…'}
            disabled={streaming}
            aria-label="Your answer"
            className="flex-1 bg-surface-800 border border-surface-600 rounded-xl px-4 py-3 text-sm placeholder-zinc-500 focus:outline-none focus:border-brand-500 transition-colors disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={streaming || !input.trim()}
            aria-label="Submit answer"
            className="bg-brand-600 hover:bg-brand-700 disabled:opacity-40 text-white rounded-xl px-5 py-3 text-sm font-medium transition-colors"
          >
            Submit
          </button>
        </form>
      )}
    </section>
  )
}

function ScorePill({ score }: { score: number }) {
  const color = score >= 80
    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
    : score >= 60
    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
    : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
  return (
    <span className={`text-xs font-bold px-2 py-0.5 rounded-full border ${color}`}>
      {score}/100
    </span>
  )
}
