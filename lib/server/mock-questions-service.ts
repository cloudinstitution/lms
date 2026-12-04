import { getDb } from "./firebase-admin"
import { ApiError } from "./http"
import { AWS_SCENARIO_QUESTIONS } from "./mock-seed-aws"

/**
 * The admin's own interview questions (with model answers), grouped by interview topic and section (e.g. AWS → EC2 / S3 / VPC).
 * The AI mock interview asks these first and judges the student's answer against the model answer.
 */
export const QUESTION_LEVELS = ["Any", "Fresher", "Intermediate", "Advanced"] as const
const COL = "mock_questions"
const cap = (v: unknown, n: number) => String(v ?? "").replace(/\u0000/g, "").trim().slice(0, n)
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
const nowIso = () => new Date().toISOString()

export interface MockQuestion { id: string; topic: string; section: string; question: string; model_answer: string; level: string; active: boolean; source?: string; created_at?: string }
const ofDoc = (d: { id: string; data: () => any }): MockQuestion => ({ id: d.id, ...(d.data() as any) })

export async function listMockQuestions(topic?: string | null): Promise<MockQuestion[]> {
  const rows = (await getDb().collection(COL).get()).docs.map(ofDoc)
  return rows.filter((q) => !topic || q.topic === topic).sort((a, b) => a.topic.localeCompare(b.topic) || a.section.localeCompare(b.section) || String(a.created_at).localeCompare(String(b.created_at)) || a.question.localeCompare(b.question))
}

function clean(input: any, topics: readonly string[]) {
  const topic = cap(input?.topic, 40); if (!topics.includes(topic)) throw new ApiError(400, "Choose the interview topic")
  const question = cap(input?.question, 600); if (question.length < 10) throw new ApiError(400, "Type the question (at least 10 characters)")
  const model_answer = cap(input?.model_answer, 3000); if (model_answer.length < 10) throw new ApiError(400, "Add the model answer — the AI uses it to judge the student's answer")
  const level = (QUESTION_LEVELS as readonly string[]).includes(input?.level) ? String(input.level) : "Any"
  return { topic, section: cap(input?.section, 40), question, model_answer, level, active: input?.active !== false }
}

export async function createMockQuestion(input: any, topics: readonly string[]) {
  const v = clean(input, topics)
  const dup = (await listMockQuestions(v.topic)).find((q) => norm(q.question) === norm(v.question))
  if (dup) throw new ApiError(409, "That question is already in this topic")
  const ref = getDb().collection(COL).doc(); const doc = { ...v, source: "admin", created_at: nowIso() }
  await ref.set(doc); return { id: ref.id, ...doc }
}

export async function updateMockQuestion(id: string, input: any, topics: readonly string[]) {
  const ref = getDb().collection(COL).doc(id), cur = await ref.get()
  if (!cur.exists) throw new ApiError(404, "Question not found")
  const v = clean({ ...(cur.data() as any), ...input }, topics)
  const dup = (await listMockQuestions(v.topic)).find((q) => q.id !== id && norm(q.question) === norm(v.question))
  if (dup) throw new ApiError(409, "That question is already in this topic")
  await ref.update(v); return { id, ...(cur.data() as any), ...v }
}

export async function deleteMockQuestion(id: string) {
  const ref = getDb().collection(COL).doc(id)
  if (!(await ref.get()).exists) throw new ApiError(404, "Question not found")
  await ref.delete()
}

/** Adds the 21 AWS scenario questions (EC2, S3, VPC). Questions already present are skipped, so it is safe to run again. */
export async function seedAwsScenarioQuestions() {
  const have = new Set((await listMockQuestions("aws")).map((q) => norm(q.question)))
  let added = 0, skipped = 0
  for (const q of AWS_SCENARIO_QUESTIONS) {
    if (have.has(norm(q.question))) { skipped++; continue }
    await getDb().collection(COL).doc().set({ topic: "aws", section: q.section, question: q.question, model_answer: q.model_answer, level: "Any", active: true, source: "AWS Scenario-Based Interview Questions", created_at: nowIso() })
    added++
  }
  return { added, skipped }
}

/** Active questions the AI interviewer may use for a topic (and optionally one section / level). */
export async function questionBank(topic: string, section?: string, level?: string): Promise<MockQuestion[]> {
  return (await listMockQuestions(topic)).filter((q) => q.active && (!section || q.section === section) && (!level || q.level === "Any" || q.level === level))
}

/** topic → sections that have active questions, for the student's "Focus on" choice. */
export async function bankSections(): Promise<Record<string, { section: string; count: number }[]>> {
  const out: Record<string, Map<string, number>> = {}
  for (const q of await listMockQuestions()) { if (!q.active) continue; ((out[q.topic] ??= new Map()).set(q.section, (out[q.topic].get(q.section) ?? 0) + 1)) }
  return Object.fromEntries(Object.entries(out).map(([t, m]) => [t, [...m].map(([section, count]) => ({ section, count })).filter((x) => x.section).sort((a, b) => a.section.localeCompare(b.section))]))
}

export const sameQuestion = (a: string, b: string) => norm(a) === norm(b)
