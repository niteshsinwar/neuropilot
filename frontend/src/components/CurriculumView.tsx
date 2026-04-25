'use client'

import type { Curriculum, Topic } from '@/lib/api'

interface Props {
  curriculum: Curriculum
  onStartTopic: (t: Topic) => void
  onRefresh: () => void
}

const DIFF_COLOR = {
  easy:   'text-emerald-400 bg-emerald-400/10 border-emerald-400/20',
  medium: 'text-amber-400  bg-amber-400/10  border-amber-400/20',
  hard:   'text-rose-400   bg-rose-400/10   border-rose-400/20',
}

const STATUS_ICON: Record<string, string> = {
  completed: '✅',
  review:    '🔄',
  in_progress: '📖',
  pending:   '○',
}

export default function CurriculumView({ curriculum, onStartTopic, onRefresh }: Props) {
  const total     = curriculum.topics.length
  const completed = curriculum.topics.filter(t => t.status === 'completed').length
  const pct       = total ? Math.round((completed / total) * 100) : 0

  return (
    <section className="max-w-3xl mx-auto" aria-label="Learning curriculum">
      {/* Header */}
      <div className="mb-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-zinc-100">{curriculum.concept}</h1>
            <p className="text-zinc-400 text-sm mt-1">{curriculum.summary}</p>
          </div>
          <button
            onClick={onRefresh}
            aria-label="Refresh curriculum"
            className="shrink-0 text-zinc-500 hover:text-zinc-200 transition-colors p-2 rounded-lg hover:bg-surface-700"
          >
            ↻
          </button>
        </div>

        {/* Progress bar */}
        <div className="mt-4">
          <div className="flex items-center justify-between text-xs text-zinc-500 mb-1.5">
            <span>{completed} of {total} topics complete</span>
            <span className="font-medium text-brand-400">{pct}%</span>
          </div>
          <div
            className="h-2 bg-surface-700 rounded-full overflow-hidden"
            role="progressbar"
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Overall progress"
          >
            <div
              className="h-full bg-gradient-to-r from-brand-600 to-brand-400 rounded-full transition-all duration-500"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {/* Badges */}
        <div className="flex gap-2 mt-3 flex-wrap">
          <Badge label={curriculum.experience_level} color="brand" />
          <Badge label={curriculum.learning_style.replace('_', ' ')} color="zinc" />
          <Badge label={`${total} topics`} color="zinc" />
        </div>
      </div>

      {/* Topic list */}
      <ol className="space-y-3" aria-label="Topics list">
        {curriculum.topics.map((topic, idx) => {
          const isCompleted = topic.status === 'completed'
          const canStart    = !isCompleted

          return (
            <li key={topic.id} className="animate-slide-up" style={{ animationDelay: `${idx * 40}ms` }}>
              <div
                className={`border rounded-xl p-4 transition-colors ${
                  isCompleted
                    ? 'border-surface-600 bg-surface-800/40 opacity-75'
                    : 'border-surface-600 bg-surface-800 hover:border-brand-500/50'
                }`}
              >
                <div className="flex items-start gap-3">
                  <span className="text-lg mt-0.5 shrink-0" aria-hidden="true">
                    {STATUS_ICON[topic.status] ?? '○'}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs text-zinc-500 font-mono">#{String(idx + 1).padStart(2, '0')}</span>
                      <h2 className="text-sm font-semibold text-zinc-100 truncate">{topic.title}</h2>
                      <span className={`text-xs px-1.5 py-0.5 rounded border font-medium ${DIFF_COLOR[topic.difficulty]}`}>
                        {topic.difficulty}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 mt-1 line-clamp-2">{topic.description}</p>
                    <div className="flex items-center gap-3 mt-2">
                      <span className="text-xs text-zinc-500">⏱ {topic.estimated_minutes} min</span>
                      {topic.completion_score !== undefined && (
                        <span className="text-xs text-emerald-400">
                          Score: {Math.round(topic.completion_score * 100)}%
                        </span>
                      )}
                    </div>
                  </div>
                  {canStart && (
                    <button
                      onClick={() => onStartTopic(topic)}
                      aria-label={`Start topic: ${topic.title}`}
                      className="shrink-0 bg-brand-600 hover:bg-brand-700 text-white text-xs font-medium px-3 py-1.5 rounded-lg transition-colors"
                    >
                      {topic.status === 'review' ? 'Review' : 'Start'}
                    </button>
                  )}
                </div>
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function Badge({ label, color }: { label: string; color: 'brand' | 'zinc' }) {
  const cls = color === 'brand'
    ? 'bg-brand-900/60 text-brand-300 border-brand-700/50'
    : 'bg-surface-700 text-zinc-400 border-surface-600'
  return (
    <span className={`text-xs px-2 py-0.5 rounded-full border capitalize ${cls}`}>{label}</span>
  )
}
