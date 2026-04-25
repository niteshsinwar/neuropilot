'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import OnboardingView from '@/components/OnboardingView'
import CurriculumView from '@/components/CurriculumView'
import LessonView from '@/components/LessonView'
import MetricsView from '@/components/MetricsView'
import ConceptSummary from '@/components/ConceptSummary'
import PlannerWait from '@/components/PlannerWait'
import ToastContainer, { type ToastItem } from '@/components/Toast'
import { getCurriculumDiff, waitForPlanner, diffCurricula } from '@/lib/api'
import type { Curriculum, Topic, TopicChange } from '@/lib/api'

type View = 'onboarding' | 'curriculum' | 'lesson' | 'metrics' | 'summary'

const POLL_INTERVAL = 15_000

export default function Home() {
  const [view, setView]               = useState<View>('onboarding')
  const [userId]                      = useState(() => `user_${Math.random().toString(36).slice(2, 10)}`)
  const [curriculum, setCurriculum]   = useState<Curriculum | null>(null)
  const [activeTopic, setActiveTopic] = useState<Topic | null>(null)
  const [recentChanges, setRecentChanges] = useState<TopicChange[]>([])
  const [toasts, setToasts]           = useState<ToastItem[]>([])
  const [plannerWaiting, setPlannerWaiting] = useState(false)
  const [completedTopicTitle, setCompletedTopicTitle] = useState('')
  const curriculumRef = useRef<Curriculum | null>(null)
  const pendingNextTopicRef = useRef<boolean>(false)

  useEffect(() => { curriculumRef.current = curriculum }, [curriculum])

  // Background curriculum diff polling (every 15s when not in planner-wait state)
  useEffect(() => {
    if (!curriculum || view === 'onboarding' || plannerWaiting) return
    const poll = setInterval(async () => {
      const knownTs = curriculumRef.current?.updated_at ?? ''
      if (!knownTs) return
      const result = await getCurriculumDiff(userId, knownTs)
      if (!result.changed) return
      const newCurriculum = result.curriculum
      const changes = curriculumRef.current ? diffCurricula(curriculumRef.current, newCurriculum) : []
      if (!changes.length) return
      setCurriculum(newCurriculum)
      setRecentChanges(changes)
      setToasts(t => [
        ...t,
        ...changes.slice(0, 3).map(c => ({
          id: `${c.topic.id}-${c.type}-${Date.now()}`,
          change: c,
        })),
      ])
    }, POLL_INTERVAL)
    return () => clearInterval(poll)
  }, [curriculum, userId, view, plannerWaiting])

  const handleCurriculumReady = useCallback((c: Curriculum) => {
    setCurriculum(c)
    setView('curriculum')
  }, [])

  const handleStartTopic = useCallback((topic: Topic) => {
    setActiveTopic(topic)
    setRecentChanges([])
    setView('lesson')
  }, [])

  // Called when topic lesson completes
  // allDone = true when the SSE emitted all_topics_complete
  const handleTopicComplete = useCallback(async (allDone?: boolean) => {
    if (allDone) {
      setView('summary')
      setActiveTopic(null)
      return
    }

    // Show planner wait screen while Service 2 replans
    const knownTs = curriculumRef.current?.updated_at ?? ''
    const topicTitle = activeTopic?.title ?? ''
    setCompletedTopicTitle(topicTitle)
    setActiveTopic(null)
    setPlannerWaiting(true)

    // Poll for curriculum update (planner may finish in 3-8s)
    const updated = await waitForPlanner(userId, knownTs, 25_000)
    if (updated && curriculumRef.current) {
      const changes = diffCurricula(curriculumRef.current, updated)
      setCurriculum(updated)
      if (changes.length) {
        setRecentChanges(changes)
        setToasts(t => [
          ...t,
          ...changes.slice(0, 3).map(c => ({
            id: `${c.topic.id}-${c.type}-${Date.now()}`,
            change: c,
          })),
        ])
      }
    }

    setPlannerWaiting(false)
    setView('curriculum')
  }, [userId, activeTopic])

  const handleRefreshCurriculum = useCallback(async () => {
    const { getCurriculum } = await import('@/lib/api')
    const c = await getCurriculum(userId)
    if (curriculumRef.current) {
      const changes = diffCurricula(curriculumRef.current, c)
      setRecentChanges(changes)
    }
    setCurriculum(c)
  }, [userId])

  const dismissToast = useCallback((id: string) => {
    setToasts(t => t.filter(x => x.id !== id))
  }, [])

  const handleRestart = useCallback(() => {
    setCurriculum(null)
    setActiveTopic(null)
    setRecentChanges([])
    setToasts([])
    setView('onboarding')
  }, [])

  return (
    <div className="min-h-screen bg-[#080810] text-zinc-100">
      <a href="#main-content" className="skip-link">Skip to main content</a>

      {/* Planner wait overlay */}
      {plannerWaiting && (
        <PlannerWait
          topicTitle={completedTopicTitle}
          onReady={() => { setPlannerWaiting(false); setView('curriculum') }}
        />
      )}

      {/* Top nav */}
      {view !== 'onboarding' && view !== 'summary' && (
        <header className="sticky top-0 z-40 border-b border-[#16162a] bg-[#09090f]/90 backdrop-blur">
          <div className="max-w-4xl mx-auto px-4 h-13 flex items-center justify-between py-3">
            <button
              onClick={() => setView('curriculum')}
              className="flex items-center gap-2 group"
              aria-label="NeuroPilot home"
            >
              <span className="text-indigo-400 font-bold text-lg tracking-tight group-hover:text-indigo-300 transition-colors">
                ⚡ NeuroPilot
              </span>
              {curriculum && (
                <span className="text-xs text-zinc-700 hidden sm:inline truncate max-w-40">{curriculum.concept}</span>
              )}
            </button>

            <nav className="flex gap-1" aria-label="Main navigation">
              <NavBtn label="Path"    active={view === 'curriculum'} onClick={() => setView('curriculum')} />
              <NavBtn label="Metrics" active={view === 'metrics'}    onClick={() => setView('metrics')} />
            </nav>
          </div>
        </header>
      )}

      {/* Main content */}
      <main id="main-content" className="max-w-4xl mx-auto px-4 py-6">
        {view === 'onboarding' && (
          <OnboardingView userId={userId} onComplete={handleCurriculumReady} />
        )}
        {view === 'curriculum' && curriculum && (
          <CurriculumView
            curriculum={curriculum}
            recentChanges={recentChanges}
            onStartTopic={handleStartTopic}
            onRefresh={handleRefreshCurriculum}
          />
        )}
        {view === 'lesson' && activeTopic && curriculum && (
          <LessonView
            userId={userId}
            topic={activeTopic}
            level={curriculum.experience_level}
            style={curriculum.learning_style}
            onComplete={handleTopicComplete}
            onBack={() => setView('curriculum')}
          />
        )}
        {view === 'metrics' && (
          <MetricsView userId={userId} curriculum={curriculum} />
        )}
        {view === 'summary' && curriculum && (
          <ConceptSummary
            userId={userId}
            concept={curriculum.concept}
            onRestart={handleRestart}
          />
        )}
      </main>

      {/* Toast notifications */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  )
}

function NavBtn({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
        active
          ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/30'
          : 'text-zinc-500 hover:text-zinc-200 hover:bg-[#1a1a2a]'
      }`}
    >
      {label}
    </button>
  )
}
