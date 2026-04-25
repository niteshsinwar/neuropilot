const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080'

export async function startOnboarding(userId: string): Promise<{ message: string }> {
  const r = await fetch(`${BASE}/api/onboard/start?user_id=${encodeURIComponent(userId)}`)
  if (!r.ok) throw new Error(await r.text())
  return r.json()
}

export async function sendOnboardMessage(
  userId: string,
  message: string
): Promise<{ type: 'message' | 'curriculum'; text?: string; data?: Curriculum }> {
  const r = await fetch(`${BASE}/api/onboard/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: userId, message }),
  })
  if (!r.ok) throw new Error(await r.text())
  return r.json()
}

export async function getCurriculum(userId: string): Promise<Curriculum> {
  const r = await fetch(`${BASE}/api/curriculum/${encodeURIComponent(userId)}`)
  if (!r.ok) throw new Error(await r.text())
  return r.json()
}

export async function getCurriculumDiff(
  userId: string,
  since: string
): Promise<{ changed: false } | { changed: true; updated_at: string; curriculum: Curriculum }> {
  const r = await fetch(
    `${BASE}/api/curriculum/${encodeURIComponent(userId)}/diff?since=${encodeURIComponent(since)}`
  )
  if (!r.ok) return { changed: false }
  return r.json()
}

export async function getMetrics(userId: string): Promise<MetricsData> {
  const r = await fetch(`${BASE}/api/metrics/${encodeURIComponent(userId)}`)
  if (!r.ok) throw new Error(await r.text())
  return r.json()
}

export async function getDiagram(userId: string, topicId: string): Promise<string | null> {
  const r = await fetch(
    `${BASE}/api/diagram/${encodeURIComponent(userId)}/${encodeURIComponent(topicId)}`
  )
  if (!r.ok) return null
  const d = await r.json()
  return d.image_b64 ?? null
}

export async function getPlannerStatus(userId: string): Promise<boolean> {
  try {
    const r = await fetch(`${BASE}/api/planner/status/${encodeURIComponent(userId)}`)
    if (!r.ok) return false
    const d = await r.json()
    return d.in_progress ?? false
  } catch {
    return false
  }
}

/**
 * Poll until the planner finishes (or timeout).
 * Resolves with the updated curriculum.
 */
export async function waitForPlanner(
  userId: string,
  knownTs: string,
  timeoutMs = 25_000
): Promise<Curriculum | null> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 2000))
    const result = await getCurriculumDiff(userId, knownTs)
    if (result.changed) return result.curriculum
  }
  // Timeout — just return current curriculum
  try { return getCurriculum(userId) } catch { return null }
}

export function streamTeach(
  userId: string,
  topicId: string,
  phase: string,
  message: string,
  callbacks: {
    onToken:          (t: string) => void
    onAssessment:     (a: Assessment) => void
    onVerdict:        (v: Verdict) => void
    onServicesActive: (s: GcpService[]) => void
    onServiceFired:     (s: GcpService) => void
    onAllTopicsComplete?: () => void
    onDone:             () => void
    onError:            (e: string) => void
  }
): AbortController {
  const ctrl = new AbortController()
  const run = async () => {
    try {
      const r = await fetch(`${BASE}/api/teach/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: userId, topic_id: topicId, phase, message }),
        signal: ctrl.signal,
      })
      if (!r.ok) { callbacks.onError(await r.text()); return }
      const reader = r.body!.getReader()
      const decoder = new TextDecoder()
      let buf = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buf += decoder.decode(value, { stream: true })
        const lines = buf.split('\n')
        buf = lines.pop() ?? ''
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          const payload = JSON.parse(line.slice(6))
          if      (payload.type === 'token')              callbacks.onToken(payload.text)
          else if (payload.type === 'assessment')         callbacks.onAssessment(payload.data)
          else if (payload.type === 'verdict')            callbacks.onVerdict(payload.data)
          else if (payload.type === 'services_active')    callbacks.onServicesActive(payload.services)
          else if (payload.type === 'service_fired')      callbacks.onServiceFired(payload.name)
          else if (payload.type === 'all_topics_complete') callbacks.onAllTopicsComplete?.()
          else if (payload.type === 'done')               callbacks.onDone()
        }
      }
    } catch (e: any) {
      if (e.name !== 'AbortError') callbacks.onError(String(e))
    }
  }
  run()
  return ctrl
}

// ── Types ─────────────────────────────────────────────────────────────────────

export type GcpService = 'gemini' | 'imagen' | 'nlp' | 'translation' | 'bigquery' | 'firestore'

export interface Topic {
  id: string
  title: string
  description: string
  estimated_minutes: number
  difficulty: 'easy' | 'medium' | 'hard'
  status: 'pending' | 'completed' | 'review' | 'in_progress'
  completion_score?: number
  updated_at?: string
}

export interface Curriculum {
  concept: string
  experience_level: string
  learning_style: string
  topics: Topic[]
  summary: string
  updated_at?: string
}

export interface Assessment {
  score: number
  understanding_level: string
  key_concepts_demonstrated: string[]
  misconceptions: string[]
  encouragement: string
}

export interface Verdict {
  score: number
  verdict: 'ready_to_advance' | 'needs_review'
  strengths: string[]
  gaps: string[]
}

export interface MetricsData {
  firestore: Record<string, number[]>
  trend: Array<{ day: string; avg_score: number; events: number }>
}

export type TopicChangeType = 'added' | 'removed' | 'difficulty_changed' | 'status_changed'

export interface TopicChange {
  type: TopicChangeType
  topic: Topic
  old?: Partial<Topic>
}

export function diffCurricula(oldC: Curriculum, newC: Curriculum): TopicChange[] {
  const changes: TopicChange[] = []
  const oldMap = new Map(oldC.topics.map(t => [t.id, t]))
  const newMap = new Map(newC.topics.map(t => [t.id, t]))

  for (const [id, newTopic] of newMap) {
    const old = oldMap.get(id)
    if (!old) {
      changes.push({ type: 'added', topic: newTopic })
    } else {
      if (old.difficulty !== newTopic.difficulty) {
        changes.push({ type: 'difficulty_changed', topic: newTopic, old: { difficulty: old.difficulty } })
      }
      if (old.status !== newTopic.status && newTopic.status === 'completed') {
        changes.push({ type: 'status_changed', topic: newTopic, old: { status: old.status } })
      }
    }
  }
  for (const [id, oldTopic] of oldMap) {
    if (!newMap.has(id)) {
      changes.push({ type: 'removed', topic: oldTopic })
    }
  }
  return changes
}
