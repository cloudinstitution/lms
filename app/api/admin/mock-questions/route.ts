import { NextResponse } from "next/server"
import { readJson, withApi } from "@/lib/server/http"
import { TOPICS } from "@/lib/server/interview-service"
import { createMockQuestion, extractQuestionsFromPdf, importMockQuestions, listMockQuestions, seedAwsScenarioQuestions, QUESTION_LEVELS } from "@/lib/server/mock-questions-service"
import { assertSameOrigin, requireSection } from "@/lib/server/session"

const TOPIC_IDS = TOPICS.map((t) => t.id)

/** GET ?topic= → topics, levels and the questions (all, or one topic's). */
export const maxDuration = 120

export const GET = withApi(async (req) => {
  await requireSection(req, "mock-questions")
  return NextResponse.json({ topics: TOPICS.map((t) => ({ id: t.id, label: t.label })), levels: QUESTION_LEVELS, questions: await listMockQuestions(new URL(req.url).searchParams.get("topic")) })
})

/** POST { topic, section?, question, model_answer, level?, active? }  or  { action: "seed-aws" }  or  { action: "pdf-preview", data: base64 }  or  { action: "pdf-import", topic, level, questions, filename } */
export const POST = withApi(async (req) => {
  assertSameOrigin(req)
  await requireSection(req, "mock-questions")
  const b = await readJson<any>(req)
  if (b?.action === "pdf-preview") return NextResponse.json(await extractQuestionsFromPdf(b.data))
  if (b?.action === "pdf-import") return NextResponse.json(await importMockQuestions(b.topic, b.level, b.questions, TOPIC_IDS, `PDF: ${String(b.filename ?? "").slice(0, 100)}`))
  if (b?.action === "seed-aws") return NextResponse.json(await seedAwsScenarioQuestions())
  return NextResponse.json({ question: await createMockQuestion(b, TOPIC_IDS) }, { status: 201 })
})
