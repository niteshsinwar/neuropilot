'use client'

import { useEffect, useState } from 'react'
import OnboardingView from '@/components/OnboardingView'
import CurriculumView from '@/components/CurriculumView'
import LessonView from '@/components/LessonView'
import MetricsView from '@/components/MetricsView'
import type { Curriculum, Topic } from '@/lib/api'

type View = 'onboarding' | 'curriculum' | 'lesson' | 'metrics'

export default function Home() {
  const [view, setView] = useState<View>('onboarding')
  const [userId]   = useState(() => `user_${Math.random().toString(36).slice(2, 10)}`)
  const [curriculum, setCurriculum] = useState<Curriculum | null>(null)
  const [activeTopic, setActiveTopic] = useState<Topic | null>(null)

  const handleCurriculumReady = (c: Curriculum) => {
    setCurriculum(c)
    setView('curriculum')
  }

  const handleStartTopic = (topic: Topic) => {
    setActiveTopic(topic)
    setView('lesson')
  }

  const handleTopicComplete = () => {
    setView('curriculum')
    setActiveTopic(null)
  }

  return (
    <div className="min-h-screen bg-surface-950 text-zinc-100">
      {/* Top nav */}
      <header className="border-b border-surface-700 bg-surface-900/80 backdrop-blur sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-brand-500 text-xl font-bold tracking-tight">⚡ NeuroPilot</span>
            {curriculum && (
              <span className="text-xs text-zinc-500 ml-2 hidden sm:inline">
                {curriculum.concept}
              </span>
            )}
          </div>
          <nav className="flex gap-1" aria-label="Main navigation">
            {curriculum && (
              <>
                <NavBtn label="Path" active={view === 'curriculum'} onClick={() => setView('curriculum')} />
                <NavBtn label="Metrics" active={view === 'metrics'}  onClick={() => setView('metrics')} />
              </>
            )}
          </nav>
        </div>
      </header>

      {/* Views */}
      <div className="max-w-6xl mx-auto px-4 py-6">
        {view === 'onboarding' && (
          <OnboardingView userId={userId} onComplete={handleCurriculumReady} />
        )}
        {view === 'curriculum' && curriculum && (
          <CurriculumView
            curriculum={curriculum}
            onStartTopic={handleStartTopic}
            onRefresh={async () => {
              const { getCurriculum } = await import('@/lib/api')
              const c = await getCurriculum(userId)
              setCurriculum(c)
            }}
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
      </div>
    </div>
  )
}

function NavBtn({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors focus-visible:ring-2 ring-brand-500 ${
        active
          ? 'bg-brand-600 text-white'
          : 'text-zinc-400 hover:text-zinc-100 hover:bg-surface-700'
      }`}
    >
      {label}
    </button>
  )
}
