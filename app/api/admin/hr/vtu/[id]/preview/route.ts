import { NextResponse } from "next/server"
import { withApi } from "@/lib/server/http"
import { siteBaseUrl } from "@/lib/server/certificate-config"
import { requireAnySection } from "@/lib/server/session"
import { getVtuInternship, renderVtuMail } from "@/lib/server/vtu-service"

/** The email exactly as this student will receive (or received) it. */
export const GET = withApi<{ id: string }>(async (req, { id }) => {
  await requireAnySection(req, ["vtu", "hr"])
  const m = renderVtuMail(await getVtuInternship(id), undefined, undefined, siteBaseUrl(req))
  return NextResponse.json({ subject: m.subject, text: m.text })
})
