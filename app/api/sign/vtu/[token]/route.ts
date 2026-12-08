import { NextResponse } from "next/server"
import { rateLimit, readJson, withApi } from "@/lib/server/http"
import { assertSameOrigin } from "@/lib/server/session"
import { signingInfo, submitSignature } from "@/lib/server/vtu-sign"

export const dynamic = "force-dynamic"
export const maxDuration = 60

/** Public (the link in the email is the key): what the intern sees. */
export const GET = withApi<{ token: string }>(async (req, { token }) => {
  rateLimit(req, "vtu-sign-get", 60)
  return NextResponse.json(await signingInfo(token), { headers: { "Cache-Control": "no-store" } })
})

/** POST { name, accept: true, signature: "data:image/png;base64,…" } — signs once. */
export const POST = withApi<{ token: string }>(async (req, { token }) => {
  assertSameOrigin(req)
  rateLimit(req, "vtu-sign-post", 10)
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown"
  return NextResponse.json(await submitSignature(token, await readJson<any>(req), ip), { status: 201 })
})
