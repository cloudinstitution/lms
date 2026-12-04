import { NextResponse } from "next/server"
import { readJson, withApi } from "@/lib/server/http"
import { TOPICS } from "@/lib/server/interview-service"
import { createMockQuestion, listMockQuestions, seedAwsScenarioQuestions, QUESTION_LEVELS } from "@/lib/server/mock-questions-service"
import { assertSameOrigin, requireSection } from "@/lib/server/session"

const TOPIC_IDS = TOPICS.map((t) => t.id)

/** GET ?topic= → topics, levels and the questions (all, or one topic's). */
export const GET = withApi(async (req) => {
  await requireSection(req, "mock-questions")
  return NextResponse.json({ topics: TOPICS.map((t) => ({ id: t.id, label: t.label })), levels: QUESTION_LEVELS, questions: await listMockQuestions(new URL(req.url).searchParams.get("topic")) })
})

/** POST { topic, section?, question, model_answer, level?, active? }  or  { action: "seed-aws" } */
export const POST = withApi(async (req) => {
  assertSameOrigin(req)
  await requireSection(req, "mock-questions")
  const b = await readJson<any>(req)
  if (b?.action === "seed-aws") return NextResponse.json(await seedAwsScenarioQuestions())
  return NextResponse.json({ question: await createMockQuestion(b, TOPIC_IDS) }, { status: 201 })
})
