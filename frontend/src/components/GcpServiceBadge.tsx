'use client'

import type { GcpService } from '@/lib/api'

const SERVICE_META: Record<GcpService, { label: string; icon: string; color: string }> = {
  gemini:      { label: 'Gemini 2.5 Flash', icon: '✦',  color: 'text-indigo-400  border-indigo-500/30  bg-indigo-950/50' },
  imagen:      { label: 'Imagen 3',          icon: '🖼', color: 'text-purple-400  border-purple-500/30  bg-purple-950/50' },
  nlp:         { label: 'Cloud NLP',         icon: '💬', color: 'text-sky-400     border-sky-500/30     bg-sky-950/50'    },
  translation: { label: 'Translation',       icon: '🌐', color: 'text-teal-400    border-teal-500/30    bg-teal-950/50'   },
  bigquery:    { label: 'BigQuery',          icon: '📊', color: 'text-amber-400   border-amber-500/30   bg-amber-950/50'  },
  firestore:   { label: 'Firestore',         icon: '🔥', color: 'text-orange-400  border-orange-500/30  bg-orange-950/50' },
}

interface Props {
  active: GcpService[]
  fired?: GcpService | null
  className?: string
}

export default function GcpServiceBadge({ active, fired, className = '' }: Props) {
  if (!active.length) return null
  return (
    <div
      className={`flex flex-wrap gap-1.5 ${className}`}
      aria-label="Active Google Cloud services"
      role="status"
    >
      {active.map(svc => {
        const m   = SERVICE_META[svc]
        const hot = svc === fired
        return (
          <span
            key={svc}
            title={`${m.label} — active`}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-medium transition-all duration-300 ${m.color} ${hot ? 'gcp-active scale-105' : 'opacity-70'}`}
          >
            <span aria-hidden="true">{m.icon}</span>
            {m.label}
          </span>
        )
      })}
    </div>
  )
}
