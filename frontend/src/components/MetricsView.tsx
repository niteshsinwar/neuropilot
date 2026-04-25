'use client'

import { useEffect, useRef, useState } from 'react'
import { getMetrics } from '@/lib/api'
import type { Curriculum, MetricsData } from '@/lib/api'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js'
import { Line, Doughnut, Bar } from 'react-chartjs-2'

ChartJS.register(
  CategoryScale, LinearScale, PointElement, LineElement,
  BarElement, ArcElement, Tooltip, Legend, Filler
)

interface Props {
  userId: string
  curriculum: Curriculum | null
}

export default function MetricsView({ userId, curriculum }: Props) {
  const [data, setData]     = useState<MetricsData | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    getMetrics(userId)
      .then(setData)
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [userId])

  if (loading) return <div className="text-center text-zinc-500 py-20">Loading metrics…</div>
  if (!data)   return <div className="text-center text-zinc-500 py-20">No metrics yet. Complete a topic first!</div>

  const topics = curriculum?.topics ?? []
  const topicScores = topics.map(t => {
    const scores = data.firestore[t.id] ?? []
    return {
      title: t.title.length > 18 ? t.title.slice(0, 16) + '…' : t.title,
      avg: scores.length ? +(scores.reduce((a, b) => a + b, 0) / scores.length * 100).toFixed(1) : 0,
      count: scores.length,
    }
  }).filter(t => t.count > 0)

  const allScores: number[] = data.firestore['all_scores'] ?? []
  const overallAvg = allScores.length
    ? +(allScores.reduce((a, b) => a + b, 0) / allScores.length * 100).toFixed(1)
    : 0

  const completedCount = topics.filter(t => t.status === 'completed').length
  const streakDays     = 0 // from user profile if available

  return (
    <section className="max-w-4xl mx-auto space-y-6" aria-label="Learning metrics">
      <h1 className="text-2xl font-bold text-zinc-100">Your Learning Dashboard</h1>

      {/* KPI row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <KPI label="Overall Score" value={`${overallAvg}%`} color="brand" />
        <KPI label="Topics Done"   value={`${completedCount}/${topics.length}`} color="emerald" />
        <KPI label="Assessments"   value={String(allScores.length)} color="amber" />
        <KPI label="Streak"        value={`${streakDays}d`} color="purple" />
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        {/* Learning trend */}
        {data.trend.length > 0 && (
          <div className="bg-surface-800 border border-surface-600 rounded-2xl p-4">
            <h2 className="text-sm font-semibold text-zinc-300 mb-4">Daily Score Trend</h2>
            <Line
              data={{
                labels: data.trend.map(d => d.day.slice(5)),
                datasets: [{
                  label: 'Avg Score',
                  data: data.trend.map(d => +(d.avg_score * 100).toFixed(1)),
                  borderColor: '#6366f1',
                  backgroundColor: 'rgba(99,102,241,0.15)',
                  fill: true,
                  tension: 0.4,
                  pointBackgroundColor: '#6366f1',
                  pointRadius: 4,
                }],
              }}
              options={{
                responsive: true,
                scales: {
                  y: { min: 0, max: 100, grid: { color: '#27273a' }, ticks: { color: '#71717a' } },
                  x: { grid: { color: '#27273a' }, ticks: { color: '#71717a' } },
                },
                plugins: { legend: { display: false } },
              }}
              aria-label="Daily score trend chart"
            />
          </div>
        )}

        {/* Per-topic bar */}
        {topicScores.length > 0 && (
          <div className="bg-surface-800 border border-surface-600 rounded-2xl p-4">
            <h2 className="text-sm font-semibold text-zinc-300 mb-4">Topic Mastery</h2>
            <Bar
              data={{
                labels: topicScores.map(t => t.title),
                datasets: [{
                  label: 'Avg Score %',
                  data: topicScores.map(t => t.avg),
                  backgroundColor: topicScores.map(t =>
                    t.avg >= 80 ? 'rgba(52,211,153,0.7)' :
                    t.avg >= 60 ? 'rgba(251,191,36,0.7)' :
                    'rgba(248,113,113,0.7)'
                  ),
                  borderRadius: 6,
                }],
              }}
              options={{
                responsive: true,
                scales: {
                  y: { min: 0, max: 100, grid: { color: '#27273a' }, ticks: { color: '#71717a' } },
                  x: { grid: { color: 'transparent' }, ticks: { color: '#71717a', font: { size: 11 } } },
                },
                plugins: { legend: { display: false } },
              }}
              aria-label="Topic mastery bar chart"
            />
          </div>
        )}

        {/* Progress donut */}
        {topics.length > 0 && (
          <div className="bg-surface-800 border border-surface-600 rounded-2xl p-4 flex flex-col items-center">
            <h2 className="text-sm font-semibold text-zinc-300 mb-4 self-start">Curriculum Progress</h2>
            <div className="w-40 h-40">
              <Doughnut
                data={{
                  labels: ['Completed', 'Remaining'],
                  datasets: [{
                    data: [completedCount, topics.length - completedCount],
                    backgroundColor: ['rgba(99,102,241,0.8)', 'rgba(39,39,58,0.8)'],
                    borderColor: ['#6366f1', '#27273a'],
                    borderWidth: 2,
                  }],
                }}
                options={{
                  cutout: '72%',
                  plugins: { legend: { display: false } },
                }}
                aria-label={`${completedCount} of ${topics.length} topics completed`}
              />
            </div>
            <p className="text-3xl font-bold text-brand-400 mt-2">
              {topics.length ? Math.round(completedCount / topics.length * 100) : 0}%
            </p>
            <p className="text-xs text-zinc-500 mt-1">complete</p>
          </div>
        )}

        {/* Score distribution */}
        {allScores.length > 0 && (
          <div className="bg-surface-800 border border-surface-600 rounded-2xl p-4">
            <h2 className="text-sm font-semibold text-zinc-300 mb-4">Score Distribution</h2>
            <ScoreHistogram scores={allScores} />
          </div>
        )}
      </div>
    </section>
  )
}

function KPI({ label, value, color }: { label: string; value: string; color: string }) {
  const colors: Record<string, string> = {
    brand:   'text-brand-400',
    emerald: 'text-emerald-400',
    amber:   'text-amber-400',
    purple:  'text-purple-400',
  }
  return (
    <div className="bg-surface-800 border border-surface-600 rounded-xl p-4 text-center">
      <div className={`text-2xl font-bold ${colors[color] ?? 'text-zinc-100'}`}>{value}</div>
      <div className="text-xs text-zinc-500 mt-1">{label}</div>
    </div>
  )
}

function ScoreHistogram({ scores }: { scores: number[] }) {
  const buckets = [0, 0, 0, 0, 0]
  scores.forEach(s => {
    const pct = s * 100
    const idx = Math.min(4, Math.floor(pct / 20))
    buckets[idx]++
  })
  const labels = ['0–20', '20–40', '40–60', '60–80', '80–100']
  return (
    <Bar
      data={{
        labels,
        datasets: [{
          label: 'Count',
          data: buckets,
          backgroundColor: [
            'rgba(248,113,113,0.7)',
            'rgba(251,146,60,0.7)',
            'rgba(251,191,36,0.7)',
            'rgba(52,211,153,0.7)',
            'rgba(99,102,241,0.7)',
          ],
          borderRadius: 6,
        }],
      }}
      options={{
        responsive: true,
        scales: {
          y: { min: 0, grid: { color: '#27273a' }, ticks: { color: '#71717a', precision: 0 } },
          x: { grid: { color: 'transparent' }, ticks: { color: '#71717a', font: { size: 11 } } },
        },
        plugins: { legend: { display: false } },
      }}
      aria-label="Score distribution histogram"
    />
  )
}
