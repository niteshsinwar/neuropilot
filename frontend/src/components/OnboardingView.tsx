'use client'

import { useEffect, useRef, useState } from 'react'
import { startOnboarding, sendOnboardMessage } from '@/lib/api'
import type { Curriculum } from '@/lib/api'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import PlanningScreen from './PlanningScreen'

interface Props {
  userId: string
  onComplete: (c: Curriculum) => void
}

interface Msg { role: 'user' | 'bot'; text: string }

export default function OnboardingView({ userId, onComplete }: Props) {
  const [msgs, setMsgs]   = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [planning, setPlanning] = useState(false)
  const [pendingCurriculum, setPendingCurriculum] = useState<Curriculum | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const inputRef  = useRef<HTMLInputElement>(null)

  useEffect(() => {
    startOnboarding(userId).then(({ message }) =>
      setMsgs([{ role: 'bot', text: message }])
    )
  }, [userId])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [msgs, loading])

  const send = async () => {
    const text = input.trim()
    if (!text || loading) return
    setInput('')
    setMsgs(m => [...m, { role: 'user', text }])
    setLoading(true)
    try {
      const res = await sendOnboardMessage(userId, text)
      if (res.type === 'curriculum' && res.data) {
        setPendingCurriculum(res.data)
        setPlanning(true)
      } else {
        setMsgs(m => [...m, { role: 'bot', text: res.text ?? '' }])
        inputRef.current?.focus()
      }
    } catch (e: any) {
      setMsgs(m => [...m, { role: 'bot', text: `⚠ Error: ${e.message}` }])
    } finally {
      setLoading(false)
    }
  }

  if (planning && pendingCurriculum) {
    return (
      <PlanningScreen
        concept={pendingCurriculum.concept}
        topicCount={pendingCurriculum.topics.length}
        onReady={() => onComplete(pendingCurriculum)}
      />
    )
  }

  const turnCount = msgs.filter(m => m.role === 'user').length
  const hint = turnCount === 0 ? "What do you want to learn?" :
               turnCount === 1 ? "What's your experience level?" :
               turnCount === 2 ? "How do you prefer to learn?" : null

  return (
    <section
      className="max-w-xl mx-auto flex flex-col"
      style={{ height: 'calc(100vh - 5rem)' }}
      aria-label="Onboarding conversation"
    >
      {/* Hero header */}
      <div className="text-center py-6 shrink-0">
        <div className="inline-flex items-center gap-2 mb-3 px-3 py-1 rounded-full bg-indigo-950/60 border border-indigo-500/30">
          <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse" />
          <span className="text-xs text-indigo-300 font-medium tracking-wide">Powered by Gemini 2.5 Flash</span>
        </div>
        <h1 className="text-3xl font-bold text-white leading-tight">
          Your AI Learning<br />
          <span className="bg-gradient-to-r from-indigo-400 to-purple-400 bg-clip-text text-transparent">Co-Pilot</span>
        </h1>
        <p className="text-zinc-500 text-sm mt-2">3 quick questions to build your personalised path</p>

        {/* Progress dots */}
        <div className="flex justify-center gap-1.5 mt-4" aria-label={`Step ${Math.min(turnCount + 1, 3)} of 3`}>
          {[0,1,2].map(i => (
            <div
              key={i}
              className={`h-1 rounded-full transition-all duration-500 ${
                i < turnCount  ? 'w-6 bg-indigo-500' :
                i === turnCount ? 'w-4 bg-indigo-400 animate-pulse' :
                                  'w-2 bg-surface-700'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Chat messages */}
      <div
        className="flex-1 overflow-y-auto space-y-3 px-1 pb-2"
        role="log"
        aria-live="polite"
        aria-label="Conversation"
      >
        {msgs.map((m, i) => (
          <div
            key={i}
            className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'} animate-slide-up`}
          >
            {m.role === 'bot' && (
              <div className="w-7 h-7 rounded-full bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-xs mr-2 shrink-0 mt-1" aria-hidden="true">
                ✦
              </div>
            )}
            <div
              className={`max-w-[82%] px-4 py-3 rounded-2xl text-sm leading-relaxed ${
                m.role === 'user'
                  ? 'bg-indigo-600 text-white rounded-br-sm'
                  : 'bg-[#13131e] border border-[#22223a] text-zinc-200 rounded-bl-sm prose-chat'
              }`}
            >
              {m.role === 'bot'
                ? <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.text}</ReactMarkdown>
                : m.text}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex justify-start animate-fade-in">
            <div className="w-7 h-7 rounded-full bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-xs mr-2 shrink-0 mt-1" aria-hidden="true">✦</div>
            <div className="bg-[#13131e] border border-[#22223a] px-4 py-3.5 rounded-2xl rounded-bl-sm flex gap-1 items-center">
              <span className="typing-dot" /><span className="typing-dot" /><span className="typing-dot" />
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Context hint */}
      {hint && !loading && (
        <p className="text-center text-xs text-zinc-600 italic mb-2 animate-fade-in">{hint}</p>
      )}

      {/* Input */}
      <form
        onSubmit={e => { e.preventDefault(); send() }}
        className="flex gap-2 pt-2 pb-1 shrink-0"
        aria-label="Send message"
      >
        <input
          ref={inputRef}
          value={input}
          onChange={e => setInput(e.target.value)}
          placeholder="Type your answer…"
          disabled={loading}
          aria-label="Your message"
          maxLength={2000}
          className="flex-1 bg-[#13131e] border border-[#22223a] focus:border-indigo-500/60 rounded-xl px-4 py-3 text-sm placeholder-zinc-600 focus:outline-none transition-colors disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          aria-label="Send"
          className="bg-indigo-600 hover:bg-indigo-500 active:scale-95 disabled:opacity-40 text-white rounded-xl px-5 py-3 text-sm font-semibold transition-all"
        >
          →
        </button>
      </form>
    </section>
  )
}
