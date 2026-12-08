import { buildVtuOfferPdf } from "../vtu-pdf"
import { vtuScope } from "../vtu-scope"
import { getDb } from "./firebase-admin"
import { ApiError } from "./http"
import { LETTER_IMAGES } from "./letter-assets"
import { sendMail } from "./mailer"

const LOGO = "/vtu_logo.png", SEAL = "/vtu_seal.jpg"
const MAX_SIGNATURE = 150_000 // characters of the PNG data URL

async function byToken(token: string) {
  const t = String(token ?? "")
  if (!/^[a-f0-9]{48}$/.test(t)) throw new ApiError(404, "This signing link is not valid.")
  const snap = await getDb().collection("vtu_internships").where("sign_token", "==", t).get()
  if (snap.empty) throw new ApiError(404, "This signing link is not valid.")
  return { id: snap.docs[0].id, o: snap.docs[0].data() as any }
}

const letterOf = (o: any) => buildVtuOfferPdf(o.signature ? { ...o, signature: { data: o.signature, name: o.signed_name || o.candidate_name, at: o.signed_at } } : o, { logo: LETTER_IMAGES[LOGO] ?? null, seal: LETTER_IMAGES[SEAL] ?? null })

/** What the intern sees on the signing page. Nothing private (no email, no token, no signature image). */
export async function signingInfo(token: string) {
  const { o } = await byToken(token)
  const { role, scope } = vtuScope(o.program)
  return { vtu_id: o.vtu_id, name: o.candidate_name, usn: o.usn || "", college: o.college || "", role, scope, weeks: o.weeks, offer_date: o.offer_date, signed: !!o.signature, signed_at: o.signed_at || "", signed_name: o.signed_name || "" }
}

export async function signedLetterPdf(token: string) {
  const { o } = await byToken(token)
  return { bytes: Buffer.from(letterOf(o).output("arraybuffer")), filename: `VTU-Internship-Offer-${o.vtu_id}${o.signature ? "-signed" : ""}.pdf` }
}

/** Records the intern's signature once; afterwards the letter can no longer be changed. Mails the signed copy to the intern and to the institute. */
export async function submitSignature(token: string, input: any, ip: string) {
  const { id, o } = await byToken(token)
  if (o.signature) throw new ApiError(409, "This offer letter has already been signed.")
  if (input?.accept !== true) throw new ApiError(400, "Tick the box to accept the offer.")
  const name = typeof input?.name === "string" ? input.name.trim().slice(0, 80) : ""
  if (name.length < 2) throw new ApiError(400, "Type your full name.")
  const sig = typeof input?.signature === "string" ? input.signature : ""
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(sig) || sig.length > MAX_SIGNATURE) throw new ApiError(400, "Draw your signature in the box.")
  const bin = Buffer.from(sig.split(",")[1], "base64")
  if (bin.length < 400 || bin.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") throw new ApiError(400, "Draw your signature in the box.")
  const signed_at = new Date().toISOString()
  const patch = { signature: sig, signed_name: name, signed_at, signed_ip: ip.slice(0, 64) }
  await getDb().collection("vtu_internships").doc(id).update(patch)
  const done = { ...o, ...patch }
  let emailed = true
  try {
    const bytes = Buffer.from(letterOf(done).output("arraybuffer"))
    await sendMail({
      to: o.candidate_email, cc: "info@cloudinstitution.com", replyTo: "info@cloudinstitution.com",
      subject: `Signed internship offer letter – ${o.vtu_id}`,
      text: `Dear ${o.candidate_name},\n\nThank you for signing your VTU internship offer letter (${o.vtu_id}). Your signed copy is attached for your records.\n\nWarm regards,\nCloud Institution`,
      html: `<p>Dear ${o.candidate_name.replace(/[<>&]/g, "")},</p><p>Thank you for signing your VTU internship offer letter (<b>${o.vtu_id}</b>). Your signed copy is attached for your records.</p><p>Warm regards,<br>Cloud Institution</p>`,
      attachments: [{ filename: `VTU-Internship-Offer-${o.vtu_id}-signed.pdf`, content: bytes, contentType: "application/pdf" }],
    }, "Cloud Institution")
  } catch { emailed = false }
  return { signed: true, signed_at, emailed }
}
