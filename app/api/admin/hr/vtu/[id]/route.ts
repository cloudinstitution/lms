import { NextResponse } from "next/server"
import { withApi } from "@/lib/server/http"
import { assertSameOrigin, requireAnySection } from "@/lib/server/session"
import { deleteVtuInternship } from "@/lib/server/vtu-service"

export const DELETE = withApi<{ id: string }>(async (req, { id }) => {
  assertSameOrigin(req)
  await requireAnySection(req, ["vtu", "hr"])
  await deleteVtuInternship(id)
  return NextResponse.json({ ok: true })
})
