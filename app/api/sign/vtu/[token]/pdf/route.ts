import { rateLimit, withApi } from "@/lib/server/http"
import { signedLetterPdf } from "@/lib/server/vtu-sign"

export const dynamic = "force-dynamic"
export const maxDuration = 60

/** The letter as a PDF (with the intern's signature once signed), for whoever holds the link. */
export const GET = withApi<{ token: string }>(async (req, { token }) => {
  rateLimit(req, "vtu-sign-pdf", 20)
  const { bytes, filename } = await signedLetterPdf(token)
  return new Response(new Uint8Array(bytes), { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${filename}"`, "cache-control": "no-store" } })
})
