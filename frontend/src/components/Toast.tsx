'use client'

import { useEffect, useState } from 'react'
import type { TopicChange } from '@/lib/api'

export interface ToastItem {
  id: string
  change: TopicChange
}

interface Props {
  toasts: ToastItem[]
  onDismiss: (id: string) => void
}

const ICONS: Record<string, string> = {
  added:              '✦',
  removed:            '✂',
  difficulty_changed: '⚡',
  status_changed:     '✓',
}

const COLORS: Record<string, string> = {
  added:              'border-indigo-500/50 bg-indigo-950/80',
  removed:            'border-rose-500/50   bg-rose-950/80',
  difficulty_changed: 'border-amber-500/50  bg-amber-950/80',
  status_changed:     'border-emerald-500/50 bg-emerald-950/80',
}

const LABELS: Record<string, (c: TopicChange) => string> = {
  added:              c => `AI added: ${c.topic.title}`,
  removed:            c => `AI removed: ${c.topic.title}`,
  difficulty_changed: c => `${c.topic.title} → ${c.topic.difficulty}`,
  status_changed:     c => `${c.topic.title} marked ${c.topic.status}`,
}

function SingleToast({ item, onDismiss }: { item: ToastItem; onDismiss: () => void }) {
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => { setLeaving(true); setTimeout(onDismiss, 280) }, 5000)
    return () => clearTimeout(t)
  }, [onDismiss])

  const type = item.change.type
  return (
    <div
      role="alert"
      aria-live="assertive"
      style={{ animation: leaving ? 'toastOut .28s ease-in forwards' : 'toastIn .3s cubic-bezier(.34,1.56,.64,1) forwards' }}
      className={`flex items-start gap-3 px-4 py-3 rounded-xl border backdrop-blur-md shadow-xl cursor-pointer max-w-xs w-full ${COLORS[type] ?? 'border-surface-600 bg-surface-800/90'}`}
      onClick={() => { setLeaving(true); setTimeout(onDismiss, 280) }}
    >
      <span className="text-lg leading-none mt-0.5 shrink-0">{ICONS[type]}</span>
      <div className="min-w-0">
        <p className="text-xs font-semibold text-zinc-200 leading-snug">
          AI Planner updated curriculum
        </p>
        <p className="text-xs text-zinc-400 mt-0.5 truncate">
          {LABELS[type]?.(item.change) ?? type}
        </p>
        {type === 'difficulty_changed' && item.change.old?.difficulty && (
          <p className="text-xs text-zinc-500 mt-0.5">
            {item.change.old.difficulty} → {item.change.topic.difficulty}
          </p>
        )}
      </div>
    </div>
  )
}

export default function ToastContainer({ toasts, onDismiss }: Props) {
  if (!toasts.length) return null
  return (
    <div
      aria-label="Notifications"
      className="fixed top-16 right-4 z-50 flex flex-col gap-2 items-end pointer-events-none"
    >
      {toasts.map(t => (
        <div key={t.id} className="pointer-events-auto">
          <SingleToast item={t} onDismiss={() => onDismiss(t.id)} />
        </div>
      ))}
    </div>
  )
}
