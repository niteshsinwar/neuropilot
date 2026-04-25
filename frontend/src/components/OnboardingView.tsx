'use client'

import { useEffect, useRef, useState } from 'react'
import { startOnboarding, sendOnboardMessage } from '@/lib/api'
import type { Curriculum } from '@/lib/api'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

interface Props {
  userId: string
  onComplete: (c: Curriculum) => void
}

interface Msg { role: 'user' | 'bot'; text: string }

export default function OnboardingView({ userId, onComplete }: Props) {
  const [msgs, setMsgs]   = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    startOnboarding(userId).then(({ message }) => {
      setMsgs([{ role: 'bot', text: message }])
    })
  }, [userId])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [msgs])

  const send = async () => {
    const text = input.trim()
    if (!text || loading) return
    setInput('')
    setMsgs(m => [...m, { role: 'user', text }])
    setLoading(true)
    try {
      const res = await sendOnboardMessage(userId, text)
      if (res.type === 'curriculum' && res.data) {
        setMsgs(m => [...m, { role: 'bot', text: '🎉 Your personalised learning path is ready!' }])
        setTimeout(() => onComplete(res.data!), 800)
      } else {
        setMsgs(m => [...m, { role: 'bot', text: res.text ?? '' }])
      }
    } catch (e: any) {
      setMsgs(m => [...m, { role: 'bot', text: `Error: ${e.message}` }])
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="max-w-2xl mx-auto flex flex-col h-[calc(100vh-5rem)]" aria-label="Onboarding chat">
      <div className="mb-4 text-center">
        <h1 className="text-2xl font-bold text-brand-100">Welcome to NeuroPilot</h1>
        <p className="text-zinc-400 text-sm mt-1">Answer a few questions and I'll build your learning path</p>
      </div>

      {/* Chat window */}
      <div
        className="flex-1 overflow-y-auto space-y-3 pr-1"
        role="log"
        aria-live="polite"
        aria-label="Conversation"
      >
        {msgs.map((m, i) => (
          <div
            key={i}
            className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'} animate-fade-in`}
          >
            <div
              className={`max-w-[85%] px-4 py-3 rounded-2xl text-sm leading-relaxed ${
                m.role === 'user'
                  ? 'bg-brand-600 text-white rounded-br-sm'
                  : 'bg-surface-800 text-zinc-100 rounded-bl-sm prose-chat'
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
            <div className="bg-surface-800 px-4 py-3 rounded-2xl rounded-bl-sm flex gap-1 items-center">
              <span className="typing-dot" />
              <span className="typing-dot" />
              <span className="typing-dot" />
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <form
        onSubmit={e => { e.preventDefault(); send() }}
        className="mt-3 flex gap-2"
        aria-label="Message input"
      >
        <input
          value={input}
          onChange={e => setInput(e.target.value)}
          placeholder="Type your answer…"
          disabled={loading}
          aria-label="Your message"
          className="flex-1 bg-surface-800 border border-surface-600 rounded-xl px-4 py-3 text-sm placeholder-zinc-500 focus:outline-none focus:border-brand-500 transition-colors disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          aria-label="Send message"
          className="bg-brand-600 hover:bg-brand-700 disabled:opacity-40 text-white rounded-xl px-5 py-3 text-sm font-medium transition-colors"
        >
          Send
        </button>
      </form>
    </section>
  )
}
