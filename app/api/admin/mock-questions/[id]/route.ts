import { NextResponse } from "next/server"
import { readJson, withApi } from "@/lib/server/http"
import { TOPICS } from "@/lib/server/interview-service"
import { deleteMockQuestion, updateMockQuestion } from "@/lib/server/mock-questions-service"
import { assertSameOrigin, requireSection } from "@/lib/server/session"

const TOPIC_IDS = TOPICS.map((t) => t.id)

export const PATCH = withApi<{ id: string }>(async (req, { id }) => {
  assertSameOrigin(req)
  await requireSection(req, "mock-questions")
  return NextResponse.json({ question: await updateMockQuestion(id, await readJson<any>(req), TOPIC_IDS) })
})

export const DELETE = withApi<{ id: string }>(async (req, { id }) => {
  assertSameOrigin(req)
  await requireSection(req, "mock-questions")
  await deleteMockQuestion(id)
  return NextResponse.json({ ok: true })
})
