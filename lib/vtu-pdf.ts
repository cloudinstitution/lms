import { jsPDF } from "jspdf"
import type { LetterImage } from "./internship-pdf"
import { vtuScope } from "./vtu-scope"

export const VTU_ORG = {
  name: "Cloud Institution", website: "www.cloudinstitution.com", email: "info@cloudinstitution.com", phone: "+91 63619 58074",
  address: "2, HB Complex, 4th Floor, 100 Feet Ring Road, Near Silk Board, Dollar Scheme Colony, BTM 1st Stage, Bengaluru, Karnataka 560068",
  signatory: "Dilip D",
}

export type VtuLetter = {
  vtu_id: string; candidate_name: string; usn?: string; college?: string; program: string; weeks: number; offer_date: string
  coordinator_name: string; coordinator_title: string
  /** Set once the intern has signed online. */
  signature?: { data: string; name: string; at: string } | null
}

const longDate = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : iso)

/**
 * One-page "VTU Internship Offer Letter": header, subject, internship details (role from the designation), available domains,
 * a scope of work that changes with the designation, acceptance steps, sign-off with seal and the HOD authorisation box.
 * Pure (no DOM / network), so it runs in the browser or on the server.
 */
export function buildVtuOfferPdf(o: VtuLetter, images: { logo?: LetterImage | null; seal?: LetterImage | null } = {}): jsPDF {
  const doc = new jsPDF({ unit: "pt", format: "a4" })
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight()
  const L = 44, R = W - 44
  const { logo, seal } = images
  const blue: [number, number, number] = [31, 56, 110]
  const { role, scope } = vtuScope(o.program)
  const line = 13.5

  // faint watermark
  if (logo) {
    const g = (doc as any).GState ? new (doc as any).GState({ opacity: 0.07 }) : null
    if (g) { doc.saveGraphicsState(); doc.setGState(g); const w = 300, h = (logo.h / logo.w) * w; doc.addImage(logo.data, logo.fmt, (W - w) / 2, H / 2 - h / 2, w, h); doc.restoreGraphicsState() }
  }
  // header: logo (left), address + contact (right), rule underneath
  if (logo) { const h = 26; doc.addImage(logo.data, logo.fmt, L - 4, 38, (logo.w / logo.h) * h, h) } else doc.setFont("times", "bold").setFontSize(18).text(VTU_ORG.name, L, 58)
  doc.setFont("times", "normal").setFontSize(9).setTextColor(110)
  let hy = 40
  for (const l of [...(doc.splitTextToSize(VTU_ORG.address, 230) as string[]), `${VTU_ORG.phone}  |  ${VTU_ORG.email}`]) { doc.text(l, R, hy, { align: "right" }); hy += 11.5 }
  doc.setTextColor(0).setDrawColor(...blue).setLineWidth(1.6).line(L - 4, 92, R + 4, 92).setLineWidth(0.5).line(L - 4, 95, R + 4, 95)

  let y = 124
  doc.setFont("times", "bold").setFontSize(18).setTextColor(...blue).text("VTU INTERNSHIP OFFER LETTER", W / 2, y, { align: "center" }); doc.setTextColor(0)
  y += 24
  doc.setFont("times", "normal").setFontSize(11).text(`Dear ${o.candidate_name || "Student"},`, L, y)
  doc.setFont("times", "bold").text("Date:", R - doc.getTextWidth(longDate(o.offer_date)) - 6, y, { align: "right" }); doc.setFont("times", "normal").text(longDate(o.offer_date), R, y, { align: "right" })
  doc.setFontSize(8).setTextColor(110).text(`Ref: ${o.vtu_id}`, R, y + 11, { align: "right" }); doc.setTextColor(0)
  y += 20
  const who = [o.usn ? `USN: ${o.usn}` : "", o.college].filter(Boolean).join("  |  ")
  if (who) { doc.setFontSize(9.5).setTextColor(90).text(who, L, y - 4); doc.setTextColor(0); y += 8 }

  const rich = (runs: [string, boolean][], gap = 8, x0 = L, size = 11) => {
    doc.setFontSize(size); let x = x0
    for (const [text, bold] of runs) {
      doc.setFont("times", bold ? "bold" : "normal")
      for (const word of text.split(/(\s+)/)) {
        if (!word) continue
        const w = doc.getTextWidth(word)
        if (x + w > R && word.trim()) { y += line; x = x0 }
        if (x === x0 && !word.trim()) continue
        doc.text(word, x, y); x += w
      }
    }
    y += line + gap
  }
  const heading = (t: string) => { doc.setFont("times", "bold").setFontSize(12).setTextColor(...blue).text(t, L, y); doc.setTextColor(0); y += 16 }

  rich([[`Subject: Internship Offer – ${role}`, true]], 6)
  rich([["We are pleased to offer you an internship opportunity at ", false], [VTU_ORG.name, true], [" under the VTU Internship Programme. Cloud Institution is a registered Memorandum of Understanding (MoU) partner of Visvesvaraya Technological University (VTU) and provides internship opportunities to VTU students under this programme.", false]], 6)

  heading("Internship Details")
  const rows: [string, string][] = [["Role", role], ["Duration", `${o.weeks} weeks`], ["Start Date", "Immediate"]]
  const rh = 19, lw = 100
  doc.setDrawColor(200).setLineWidth(0.5)
  rows.forEach(([k, v], i) => {
    const ry = y + i * rh
    doc.setFillColor(243, 246, 252).rect(L, ry, lw, rh, "F"); doc.rect(L, ry, R - L, rh); doc.line(L + lw, ry, L + lw, ry + rh)
    doc.setFont("times", "bold").setFontSize(11).setTextColor(...blue).text(k, L + 8, ry + 13); doc.setTextColor(0)
    doc.setFont("times", "normal").text(v, L + lw + 8, ry + 13, { maxWidth: R - L - lw - 14 })
  })
  y += rows.length * rh + 18

  heading("Scope of Work")
  rich([[`As a ${role}, you will work on live projects in your chosen domain. Your responsibilities will include:`, false]], 2)
  for (const b of scope) {
    doc.setFont("times", "normal").setFontSize(10.5).text("•", L + 8, y)
    for (const l of doc.splitTextToSize(b, R - L - 30) as string[]) { doc.text(l, L + 20, y); y += 13 }
  }
  y += 4
  rich([["All internship policies and professional guidelines are set out in the ", false], ["Internship Manual", true], [", which will be shared with you on the day the programme begins.", false]], 6)

  heading("Acceptance Process")
  const steps: [string, string, string][] = [["Sign this offer letter as the intern to confirm your acceptance ", "(compulsory).", ""], ["Optional: obtain the signature and seal of your HOD / Internship Coordinator in the section below.", "", ""]]
  steps.forEach(([a, b, c], i) => {
    doc.setFont("times", "normal").setFontSize(10.5).text(`${i + 1}.`, L + 8, y)
    let x = L + 24; doc.text(a, x, y); x += doc.getTextWidth(a)
    if (b) { doc.setFont("times", "bold").text(b, x, y); x += doc.getTextWidth(b); doc.setFont("times", "normal") }
    if (c) doc.text(c, x, y)
    y += 14
  })
  y += 4
  rich([["We look forward to your participation and wish you a productive internship.", false]], 10)

  // sign-off: coordinator (left), seal + signatory (right)
  const sy = y
  doc.setFont("times", "normal").setFontSize(11).text("Warm regards,", L, y); y += 22
  doc.setFont("times", "bold").text(o.coordinator_name, L, y); y += line
  doc.setFont("times", "normal").text(o.coordinator_title, L, y); y += line
  doc.text(VTU_ORG.name, L, y); y += line
  if (seal) { const s = 62; doc.addImage(seal.data, seal.fmt, R - s - 22, sy - 14, s, (seal.h / seal.w) * s) }
  doc.setFont("times", "bold").setFontSize(10).text(VTU_ORG.signatory, R - 53, sy + 60, { align: "center" })
  doc.setFont("times", "normal").setFontSize(9).setTextColor(110).text(VTU_ORG.name, R - 53, sy + 72, { align: "center" }); doc.setTextColor(0)
  y = Math.max(y, sy + 72) + 6

  // intern signature (compulsory)
  doc.setFont("times", "bold").setFontSize(10.5).setTextColor(...blue).text("Intern's Acceptance (compulsory)", L, y + 10); doc.setTextColor(0)
  doc.setFont("times", "normal").setFontSize(10).setDrawColor(120).setLineWidth(0.4)
  const hw = (R - L) / 2
  const f2 = (label: string, x: number, fy: number, w: number) => { doc.text(label, x, fy); doc.line(x + doc.getTextWidth(label) + 6, fy + 2, x + w, fy + 2) }
  f2("Intern's Signature:", L, y + 34, hw - 14); f2("Date:", L + hw, y + 34, hw)
  if (o.signature) {
    const sg = o.signature, sx = L + doc.getTextWidth("Intern's Signature:") + 10
    try { doc.addImage(sg.data, "PNG", sx, y + 14, 80, 24) } catch {}
    const when = new Date(sg.at)
    const day = when.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" })
    const stamp = `${day}, ${when.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })} IST`
    doc.setFont("times", "normal").setFontSize(10).text(day, L + hw + doc.getTextWidth("Date:") + 6, y + 32)
    doc.setFontSize(7.5).setTextColor(90).text(`Digitally signed by ${sg.name} on ${stamp} · Ref ${o.vtu_id}`, L, y + 46); doc.setTextColor(0)
  }
  y += 52

  // HOD authorisation box
  const bh = 90
  doc.setDrawColor(...blue).setLineWidth(0.8).rect(L, y, R - L, bh)
  doc.setFillColor(238, 242, 250).rect(L, y, R - L, 17, "F"); doc.rect(L, y, R - L, 17)
  doc.setFont("times", "bold").setFontSize(10.5).setTextColor(...blue).text("Authorisation by Internship In-charge Faculty / HOD (optional)", L + 8, y + 12); doc.setTextColor(0)
  doc.setFont("times", "normal").setFontSize(10).setDrawColor(120).setLineWidth(0.4)
  const half = (R - L) / 2
  const field = (label: string, x: number, fy: number) => { doc.text(label, x, fy); const lx = x + doc.getTextWidth(label) + 6; doc.line(lx, fy + 2, x + half - 14, fy + 2) }
  field("Name:", L + 8, y + 36); field("Designation:", L + half, y + 36)
  field("Department:", L + 8, y + 54); field("Contact No.:", L + half, y + 54)
  field("Email:", L + 8, y + 72); field("Date:", L + half, y + 72)
  doc.text("Sign & Seal:", L + 8, y + 88 - 1)

  // footer
  doc.setDrawColor(...blue).setLineWidth(0.6).line(L - 4, H - 40, R + 4, H - 40)
  doc.setFont("times", "normal").setFontSize(8.5).setTextColor(110).text(`${VTU_ORG.website}   |   ${VTU_ORG.email}   |   ${VTU_ORG.phone}`, W / 2, H - 27, { align: "center" })
  return doc
}
