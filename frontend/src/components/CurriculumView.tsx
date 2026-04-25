'use client'

import { useEffect, useState } from 'react'
import type { Curriculum, Topic, TopicChange } from '@/lib/api'

interface Props {
  curriculum: Curriculum
  recentChanges: TopicChange[]
  onStartTopic: (t: Topic) => void
  onRefresh: () => Promise<void>
}

const DIFF_CHIP: Record<string, string> = {
  easy:   'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
  medium: 'text-amber-400  bg-amber-500/10  border-amber-500/20',
  hard:   'text-rose-400   bg-rose-500/10   border-rose-500/20',
}

const STATUS_META: Record<string, { icon: string; color: string; label: string }> = {
  completed:   { icon: '✓', color: 'text-emerald-400 border-emerald-500/30 bg-emerald-950/40', label: 'Done'       },
  review:      { icon: '↺', color: 'text-amber-400  border-amber-500/30  bg-amber-950/40',  label: 'Review'     },
  in_progress: { icon: '▶', color: 'text-indigo-400 border-indigo-500/30 bg-indigo-950/40', label: 'In progress'},
  pending:     { icon: '○', color: 'text-zinc-500   border-zinc-700      bg-transparent',   label: 'Pending'    },
}

const CHANGE_BADGE: Record<string, string> = {
  added:              'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  removed:            'bg-rose-500/15   text-rose-300   border-rose-500/30',
  difficulty_changed: 'bg-amber-500/15  text-amber-300  border-amber-500/30',
}
const CHANGE_LABEL: Record<string, string> = {
  added:              'AI added',
  removed:            'AI removed',
  difficulty_changed: 'AI adjusted',
}

export default function CurriculumView({ curriculum, recentChanges, onStartTopic, onRefresh }: Props) {
  const [refreshing, setRefreshing] = useState(false)
  const changedIds = new Set(recentChanges.map(c => c.topic.id))

  const total     = curriculum.topics.length
  const completed = curriculum.topics.filter(t => t.status === 'completed').length
  const pct       = total ? Math.round((completed / total) * 100) : 0

  const handleRefresh = async () => {
    setRefreshing(true)
    await onRefresh()
    setRefreshing(false)
  }

  return (
    <section className="max-w-3xl mx-auto" aria-label="Your learning curriculum">
      {/* ── Header ── */}
      <div className="mb-8">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs text-zinc-600 uppercase tracking-widest">Learning path</span>
              <span className="text-zinc-700">·</span>
              <span className="text-xs text-zinc-500 capitalize">{curriculum.experience_level}</span>
              <span className="text-zinc-700">·</span>
              <span className="text-xs text-zinc-500 capitalize">{curriculum.learning_style.replace('_', ' ')}</span>
            </div>
            <h1 className="text-2xl font-bold text-white leading-tight">{curriculum.concept}</h1>
            <p className="text-zinc-500 text-sm mt-1 leading-snug">{curriculum.summary}</p>
          </div>
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            aria-label="Refresh curriculum"
            className="shrink-0 w-8 h-8 flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-200 hover:bg-[#1e1e2e] transition-colors disabled:opacity-40"
          >
            <span className={refreshing ? 'animate-spin' : ''}>↻</span>
          </button>
        </div>

        {/* Progress */}
        <div className="p-4 rounded-2xl bg-[#0f0f18] border border-[#1e1e2e]">
          <div className="flex items-end justify-between mb-2">
            <div>
              <span className="text-3xl font-bold text-white">{pct}%</span>
              <span className="text-zinc-500 text-sm ml-2">complete</span>
            </div>
            <span className="text-xs text-zinc-600">{completed} / {total} topics</span>
          </div>
          <div
            className="h-2 bg-[#1a1a2a] rounded-full overflow-hidden"
            role="progressbar"
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Overall curriculum progress"
          >
            <div
              className="h-full rounded-full transition-all duration-700"
              style={{
                width: `${pct}%`,
                background: 'linear-gradient(90deg, #4f46e5, #7c3aed, #a855f7)',
              }}
            />
          </div>

          {/* Mini stats row */}
          <div className="flex gap-4 mt-3">
            <Stat value={curriculum.topics.filter(t=>t.status==='completed').length} label="Done" color="text-emerald-400" />
            <Stat value={curriculum.topics.filter(t=>t.status==='review').length}    label="Review" color="text-amber-400" />
            <Stat value={curriculum.topics.filter(t=>t.status==='pending').length}   label="Upcoming" color="text-zinc-500" />
            <Stat value={`${curriculum.topics.reduce((s,t) => s + t.estimated_minutes, 0)} min`} label="Total" color="text-indigo-400" />
          </div>
        </div>

        {/* AI Planner banner */}
        {recentChanges.length > 0 && (
          <div className="mt-3 flex items-center gap-2 px-3 py-2 rounded-xl bg-indigo-950/40 border border-indigo-500/25 animate-fade-in">
            <span className="text-indigo-400 text-sm" aria-hidden="true">✦</span>
            <p className="text-xs text-indigo-300">
              AI Planner adjusted your path ({recentChanges.length} change{recentChanges.length > 1 ? 's' : ''}) based on your progress
            </p>
          </div>
        )}
      </div>

      {/* ── Topic list ── */}
      <ol className="space-y-2" aria-label="Topics">
        {curriculum.topics.map((topic, idx) => {
          const sm     = STATUS_META[topic.status] ?? STATUS_META.pending
          const done   = topic.status === 'completed'
          const change = recentChanges.find(c => c.topic.id === topic.id)
          const isNew  = changedIds.has(topic.id)

          return (
            <li
              key={topic.id}
              className={`group relative rounded-2xl border transition-all duration-300 ${
                done
                  ? 'border-[#1a1a2a] bg-[#0e0e16]/60'
                  : isNew
                  ? 'border-indigo-500/40 bg-[#10101e] topic-changed'
                  : 'border-[#1c1c2e] bg-[#0f0f18] hover:border-[#2a2a40] hover:bg-[#121220]'
              }`}
              style={{ animationDelay: `${idx * 40}ms` }}
            >
              <div className="flex items-start gap-3 p-4">
                {/* Step number + status */}
                <div className="shrink-0 flex flex-col items-center gap-1 pt-0.5">
                  <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border transition-all ${sm.color}`}>
                    {sm.icon}
                  </div>
                  <span className="text-[10px] text-zinc-700 font-mono">{String(idx+1).padStart(2,'0')}</span>
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center flex-wrap gap-1.5 mb-1">
                    <h2 className={`text-sm font-semibold leading-snug ${done ? 'text-zinc-500 line-through' : 'text-zinc-100'}`}>
                      {topic.title}
                    </h2>
                    <span className={`text-[11px] px-1.5 py-0.5 rounded border font-medium shrink-0 ${DIFF_CHIP[topic.difficulty]}`}>
                      {topic.difficulty}
                    </span>
                    {change && (
                      <span className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold uppercase tracking-wide ${CHANGE_BADGE[change.type] ?? ''}`}>
                        {CHANGE_LABEL[change.type]}
                      </span>
                    )}
                  </div>
                  <p className={`text-xs leading-relaxed ${done ? 'text-zinc-700' : 'text-zinc-500'}`}>
                    {topic.description}
                  </p>
                  <div className="flex items-center gap-3 mt-2">
                    <span className="text-[11px] text-zinc-700">⏱ {topic.estimated_minutes}m</span>
                    {topic.completion_score !== undefined && (
                      <ScorePill score={Math.round(topic.completion_score * 100)} />
                    )}
                    {change?.type === 'difficulty_changed' && change.old?.difficulty && (
                      <span className="text-[11px] text-zinc-600">
                        was <span className="line-through">{change.old.difficulty}</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* CTA */}
                {!done && (
                  <button
                    onClick={() => onStartTopic(topic)}
                    aria-label={`Start ${topic.title}`}
                    className="shrink-0 self-center bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white text-xs font-semibold px-3 py-2 rounded-xl transition-all opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                  >
                    {topic.status === 'review' ? '↺ Review' : '▶ Start'}
                  </button>
                )}
                {done && topic.completion_score !== undefined && (
                  <div className="shrink-0 self-center">
                    <CircleScore score={Math.round(topic.completion_score * 100)} />
                  </div>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function Stat({ value, label, color }: { value: string | number; label: string; color: string }) {
  return (
    <div className="flex-1 text-center">
      <div className={`text-base font-bold ${color}`}>{value}</div>
      <div className="text-[10px] text-zinc-700 uppercase tracking-wide">{label}</div>
    </div>
  )
}

function ScorePill({ score }: { score: number }) {
  const c = score >= 80 ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
          : score >= 60 ? 'text-amber-400  bg-amber-500/10  border-amber-500/20'
          :               'text-rose-400   bg-rose-500/10   border-rose-500/20'
  return <span className={`text-[11px] px-1.5 py-0.5 rounded border font-semibold ${c}`}>{score}%</span>
}

function CircleScore({ score }: { score: number }) {
  const r = 14
  const circ = 2 * Math.PI * r
  const offset = circ - (score / 100) * circ
  const color = score >= 80 ? '#34d399' : score >= 60 ? '#fbbf24' : '#f87171'
  return (
    <svg width="38" height="38" viewBox="0 0 38 38" aria-label={`Score ${score}%`}>
      <circle cx="19" cy="19" r={r} className="score-ring-track" strokeWidth="3" />
      <circle
        cx="19" cy="19" r={r}
        className="score-ring-fill"
        strokeWidth="3"
        stroke={color}
        strokeDasharray={circ}
        strokeDashoffset={offset}
        transform="rotate(-90 19 19)"
      />
      <text x="19" y="23" textAnchor="middle" fill={color} fontSize="9" fontWeight="700">{score}</text>
    </svg>
  )
}
