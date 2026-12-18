import { NextResponse } from "next/server"
import { withApi } from "@/lib/server/http"
import { siteBaseUrl } from "@/lib/server/certificate-config"
import { requireAnySection } from "@/lib/server/session"
import { ensureSignToken, signUrl } from "@/lib/server/vtu-service"

/** The private link the intern uses to sign this offer online. */
export const GET = withApi<{ id: string }>(async (req, { id }) => {
  await requireAnySection(req, ["vtu", "hr"])
  const o = await ensureSignToken(id)
  return NextResponse.json({ url: signUrl(o, siteBaseUrl(req)), signed: !!o.signature })
})
