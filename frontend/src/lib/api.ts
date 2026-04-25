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

export async function getMetrics(userId: string): Promise<MetricsData> {
  const r = await fetch(`${BASE}/api/metrics/${encodeURIComponent(userId)}`)
  if (!r.ok) throw new Error(await r.text())
  return r.json()
}

export async function getDiagram(userId: string, topicId: string): Promise<string | null> {
  const r = await fetch(`${BASE}/api/diagram/${encodeURIComponent(userId)}/${encodeURIComponent(topicId)}`)
  if (!r.ok) return null
  const d = await r.json()
  return d.image_b64 ?? null
}

export function streamTeach(
  userId: string,
  topicId: string,
  phase: string,
  message: string,
  onToken: (t: string) => void,
  onAssessment: (a: Assessment) => void,
  onVerdict: (v: Verdict) => void,
  onDone: () => void,
  onError: (e: string) => void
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
      if (!r.ok) { onError(await r.text()); return }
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
          if (payload.type === 'token')      onToken(payload.text)
          else if (payload.type === 'assessment') onAssessment(payload.data)
          else if (payload.type === 'verdict')    onVerdict(payload.data)
          else if (payload.type === 'done')       onDone()
        }
      }
    } catch (e: any) {
      if (e.name !== 'AbortError') onError(String(e))
    }
  }
  run()
  return ctrl
}

// ── Types ─────────────────────────────────────────────────────────────────────

export interface Topic {
  id: string
  title: string
  description: string
  estimated_minutes: number
  difficulty: 'easy' | 'medium' | 'hard'
  status: 'pending' | 'completed' | 'review' | 'in_progress'
  completion_score?: number
}

export interface Curriculum {
  concept: string
  experience_level: string
  learning_style: string
  topics: Topic[]
  summary: string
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
