"use client"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { BadgeCheck, Download, Loader2, ShieldX } from "lucide-react"
import { useParams } from "next/navigation"
import { useEffect, useRef, useState } from "react"

const when = (iso?: string) => (iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }) + " IST" : "")

/** Public page the intern opens from the email: read the offer, draw a signature, accept. */
export default function SignVtuPage() {
  const { token } = useParams() as { token: string }
  const [info, setInfo] = useState<any>(null)
  const [error, setError] = useState("")
  const [name, setName] = useState("")
  const [accept, setAccept] = useState(false)
  const [drawn, setDrawn] = useState(false)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<any>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)

  useEffect(() => {
    fetch(`/api/sign/vtu/${token}`, { cache: "no-store" })
      .then(async (r) => { const d = await r.json().catch(() => null); if (!r.ok) throw new Error(d?.error || "This signing link is not valid."); setInfo(d); setName(d.name || "") })
      .catch((e) => setError(e.message))
  }, [token])

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => { const c = canvas.current!, r = c.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height } }
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => { const c = canvas.current!; c.setPointerCapture(e.pointerId); drawing.current = true; const g = c.getContext("2d")!; const p = pos(e); g.beginPath(); g.moveTo(p.x, p.y); g.lineWidth = 3; g.lineCap = "round"; g.lineJoin = "round"; g.strokeStyle = "#111827" }
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => { if (!drawing.current) return; const g = canvas.current!.getContext("2d")!; const p = pos(e); g.lineTo(p.x, p.y); g.stroke(); setDrawn(true) }
  const up = () => { drawing.current = false }
  const clear = () => { const c = canvas.current!; c.getContext("2d")!.clearRect(0, 0, c.width, c.height); setDrawn(false) }

  const submit = async () => {
    setError("")
    if (!drawn) return setError("Draw your signature in the box first.")
    if (name.trim().length < 2) return setError("Type your full name.")
    if (!accept) return setError("Tick the box to accept the offer.")
    setBusy(true)
    try {
      const r = await fetch(`/api/sign/vtu/${token}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: name.trim(), accept: true, signature: canvas.current!.toDataURL("image/png") }) })
      const d = await r.json().catch(() => null)
      if (!r.ok) throw new Error(d?.error || "Could not save your signature. Please try again.")
      setDone(d); setInfo({ ...info, signed: true, signed_at: d.signed_at, signed_name: name.trim() })
    } catch (e: any) { setError(e.message) } finally { setBusy(false) }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-2xl">
        <CardContent className="space-y-5 p-6 sm:p-8">
          <p className="text-center text-sm font-semibold uppercase tracking-widest text-muted-foreground">Cloud Institution · VTU Internship Offer</p>
          {!info && !error && <Loader2 className="mx-auto h-8 w-8 animate-spin text-muted-foreground" />}
          {!info && error && <div className="space-y-2 text-center"><ShieldX className="mx-auto h-10 w-10 text-red-500" /><p className="text-red-600">{error}</p><p className="text-sm text-muted-foreground">Please use the link from your offer email, or write to info@cloudinstitution.com.</p></div>}
          {info && (
            <>
              <div className="space-y-1">
                <h1 className="text-xl font-semibold">Hello {info.name},</h1>
                <p className="text-sm text-muted-foreground">Offer ID {info.vtu_id}{info.usn ? ` · ${info.usn}` : ""}{info.college ? ` · ${info.college}` : ""}</p>
              </div>
              <div className="space-y-2 rounded-md border p-4 text-sm">
                <div><b>Role:</b> {info.role}</div>
                <div><b>Duration:</b> {info.weeks} weeks · <b>Start:</b> Immediate</div>
                <div><b>Scope of work</b></div>
                <ul className="list-disc space-y-1 pl-5">{info.scope.map((s: string) => <li key={s}>{s}</li>)}</ul>
              </div>
              <a className="inline-flex items-center gap-1 text-sm text-blue-600 underline" href={`/api/sign/vtu/${token}/pdf`} target="_blank" rel="noreferrer"><Download className="h-4 w-4" />Open the full offer letter (PDF)</a>
              {info.signed ? (
                <div className="space-y-2 rounded-md border border-emerald-200 bg-emerald-50 p-4 text-center">
                  <BadgeCheck className="mx-auto h-9 w-9 text-emerald-600" />
                  <p className="font-medium text-emerald-800">Signed by {info.signed_name || info.name}</p>
                  <p className="text-sm text-emerald-800">{when(info.signed_at)}</p>
                  {done && <p className="text-xs text-muted-foreground">{done.emailed ? "A signed copy has been emailed to you." : "Your signature is saved. Download the signed copy with the link above."}</p>}
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <div className="mb-1 flex items-center justify-between text-sm font-medium"><span>Draw your signature (compulsory)</span><button type="button" className="text-xs text-blue-600 underline" onClick={clear}>Clear</button></div>
                    <canvas ref={canvas} width={600} height={180} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} className="h-36 w-full touch-none rounded-md border bg-white" aria-label="Signature box" />
                  </div>
                  <div><label className="mb-1 block text-sm font-medium" htmlFor="sg-name">Your full name</label><Input id="sg-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></div>
                  <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={accept} onChange={(e) => setAccept(e.target.checked)} />I accept this internship offer and agree to follow the internship policies in the Internship Manual. I understand my drawn signature, name, date and time will be recorded on the letter.</label>
                  {error && <p className="text-sm text-red-600">{error}</p>}
                  <Button className="w-full" onClick={submit} disabled={busy}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Sign and accept</Button>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </main>
  )
}
