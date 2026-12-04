"use client"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ApiFailure, api } from "@/lib/certificate-client"
import { Download, FileUp, Pencil, Plus, Trash2 } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { toast } from "sonner"

type Q = { id: string; topic: string; section: string; question: string; model_answer: string; level: string; active: boolean }
const err = (e: unknown) => (e instanceof ApiFailure || e instanceof Error ? e.message : "Something went wrong")
const sel = "h-10 rounded-md border bg-background px-3 text-sm"
const blank = (topic = "aws", section = "") => ({ id: "", topic, section, question: "", model_answer: "", level: "Any", active: true })

/** Admin: the scenario questions the AI mock interviewer asks, by topic and section, each with a model answer. */
export default function MockQuestionsPage() {
  const [topics, setTopics] = useState<{ id: string; label: string }[]>([])
  const [levels, setLevels] = useState<string[]>(["Any"])
  const [all, setAll] = useState<Q[]>([])
  const [topic, setTopic] = useState("aws")
  const [section, setSection] = useState("")
  const [form, setForm] = useState(blank())
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  // import from a PDF: upload → the AI lists the questions it finds → review → import
  type Draft = { section: string; question: string; model_answer: string; on: boolean }
  const [pdf, setPdf] = useState<{ file: string; pages: number; truncated: boolean; drafts: Draft[]; topic: string; level: string } | null>(null)
  const pdfRef = useRef<HTMLInputElement>(null)
  const readPdf = async (file: File) => {
    if (!/\.pdf$/i.test(file.name)) return toast.error("Choose a PDF file")
    if (file.size > 3 * 1024 * 1024) return toast.error("That PDF is over 3 MB. Split it into parts and upload each.")
    setBusy(true)
    try {
      const buf = new Uint8Array(await file.arrayBuffer()); let bin = ""; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
      const d = await api("/api/admin/mock-questions", { method: "POST", body: { action: "pdf-preview", data: btoa(bin) } })
      setPdf({ file: file.name, pages: d.pages, truncated: d.truncated, topic, level: "Any", drafts: d.questions.map((q: any) => ({ ...q, on: true })) })
      toast.success(`Found ${d.questions.length} questions. Check them, then import.`)
    } catch (e) { toast.error(err(e)) } finally { setBusy(false) }
  }
  const editDraft = (i: number, patch: Partial<Draft>) => setPdf((p) => p && { ...p, drafts: p.drafts.map((d, j) => (j === i ? { ...d, ...patch } : d)) })
  const importPdf = async () => {
    if (!pdf) return
    const picked = pdf.drafts.filter((d) => d.on)
    if (picked.length === 0) return toast.error("Select at least one question")
    setBusy(true)
    try {
      const d = await api("/api/admin/mock-questions", { method: "POST", body: { action: "pdf-import", topic: pdf.topic, level: pdf.level, filename: pdf.file, questions: picked.map(({ section, question, model_answer }) => ({ section, question, model_answer })) } })
      toast.success(`Added ${d.added} question${d.added === 1 ? "" : "s"}${d.skipped ? `; ${d.skipped} were already there` : ""}${d.invalid ? `; ${d.invalid} skipped (too short)` : ""}`)
      setTopic(pdf.topic); setSection(""); setPdf(null); load()
    } catch (e) { toast.error(err(e)) } finally { setBusy(false) }
  }

  const load = useCallback(async () => { try { const d = await api("/api/admin/mock-questions"); setTopics(d.topics); setLevels(d.levels); setAll(d.questions) } catch (e) { toast.error(err(e)) } }, [])
  useEffect(() => { load() }, [load])

  const inTopic = useMemo(() => all.filter((q) => q.topic === topic), [all, topic])
  const sections = useMemo(() => [...new Set(inTopic.map((q) => q.section).filter(Boolean))].sort(), [inTopic])
  const shown = inTopic.filter((q) => !section || q.section === section)
  const counts = useMemo(() => { const m: Record<string, number> = {}; for (const q of all) m[q.topic] = (m[q.topic] ?? 0) + 1; return m }, [all])
  const label = (id: string) => topics.find((t) => t.id === id)?.label ?? id

  const save = async () => {
    setBusy(true)
    try {
      const body = { topic: form.topic, section: form.section, question: form.question, model_answer: form.model_answer, level: form.level, active: form.active }
      if (form.id) await api(`/api/admin/mock-questions/${form.id}`, { method: "PATCH", body }); else await api("/api/admin/mock-questions", { method: "POST", body })
      toast.success(form.id ? "Question updated" : "Question added"); setForm(blank(form.topic, form.section)); load()
    } catch (e) { toast.error(err(e)) } finally { setBusy(false) }
  }
  const seed = async () => {
    setBusy(true)
    try { const d = await api("/api/admin/mock-questions", { method: "POST", body: { action: "seed-aws" } }); toast.success(d.added ? `Added ${d.added} AWS scenario questions (EC2, S3, VPC)${d.skipped ? `; ${d.skipped} were already there` : ""}` : "All 21 AWS scenario questions are already added"); setTopic("aws"); load() }
    catch (e) { toast.error(err(e)) } finally { setBusy(false) }
  }
  const toggle = async (q: Q) => { try { await api(`/api/admin/mock-questions/${q.id}`, { method: "PATCH", body: { active: !q.active } }); load() } catch (e) { toast.error(err(e)) } }
  const remove = async (q: Q) => { if (!confirm("Delete this question?")) return; try { await api(`/api/admin/mock-questions/${q.id}`, { method: "DELETE" }); load() } catch (e) { toast.error(err(e)) } }

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-bold">Mock Interview Questions</h1>
        <p className="text-sm text-muted-foreground">Questions the AI interviewer asks students, with a model answer. When a topic has questions here, the interview uses them (in random order) and judges each answer against the model answer. Topics with none stay fully AI-generated.</p>
      </div>

      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0"><CardTitle className="text-base">AWS scenario questions from the PDF</CardTitle>
          <Button onClick={seed} disabled={busy}><Download className="mr-1 h-4 w-4" />Add the 21 AWS scenario questions</Button></CardHeader>
        <CardContent className="text-sm text-muted-foreground">EC2 (7), S3 (7) and VPC (7), each with its model answer. Safe to click again: questions already added are skipped.</CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0"><CardTitle className="text-base">Add questions from a PDF</CardTitle>
          <Button variant="outline" disabled={busy} onClick={() => pdfRef.current?.click()}><FileUp className="mr-1 h-4 w-4" />{busy && !pdf ? "Reading the PDF…" : "Upload a PDF"}</Button></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <input ref={pdfRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) readPdf(f) }} />
          <p className="text-muted-foreground">Upload any PDF of interview questions (up to 3 MB, text PDFs, not scans). The AI lists the questions and their answers, grouped by the headings in the PDF. You check them and choose the topic before anything is saved.</p>
          {pdf && (
            <div className="space-y-3 rounded-md border p-3">
              <div className="flex flex-wrap items-end gap-3">
                <div className="text-sm"><b>{pdf.file}</b> · {pdf.pages} page{pdf.pages === 1 ? "" : "s"} · {pdf.drafts.filter((d) => d.on).length} of {pdf.drafts.length} selected</div>
                <label className="text-xs text-muted-foreground">Add to topic<select className={`${sel} block text-foreground`} value={pdf.topic} onChange={(e) => setPdf({ ...pdf, topic: e.target.value })}>{topics.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
                <label className="text-xs text-muted-foreground">Level<select className={`${sel} block text-foreground`} value={pdf.level} onChange={(e) => setPdf({ ...pdf, level: e.target.value })}>{levels.map((l) => <option key={l}>{l}</option>)}</select></label>
                <Button onClick={importPdf} disabled={busy}>{busy ? "Importing…" : `Import ${pdf.drafts.filter((d) => d.on).length} questions`}</Button>
                <Button variant="ghost" onClick={() => setPdf(null)}>Cancel</Button>
              </div>
              {pdf.truncated && <p className="text-amber-700">The PDF is long, so only the first part was read. Split it and upload the rest separately.</p>}
              <div className="max-h-[28rem] space-y-2 overflow-y-auto">
                {pdf.drafts.map((d, i) => (
                  <div key={i} className={`space-y-2 rounded-md border p-2 ${d.on ? "" : "opacity-50"}`}>
                    <div className="flex items-center gap-2">
                      <input type="checkbox" aria-label="Include" checked={d.on} onChange={(e) => editDraft(i, { on: e.target.checked })} />
                      <Input className="w-32" placeholder="Section" value={d.section} onChange={(e) => editDraft(i, { section: e.target.value })} />
                      <span className="text-xs text-muted-foreground">#{i + 1}</span>
                    </div>
                    <Textarea rows={2} value={d.question} onChange={(e) => editDraft(i, { question: e.target.value })} />
                    <Textarea rows={3} value={d.model_answer} onChange={(e) => editDraft(i, { model_answer: e.target.value })} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-muted-foreground">Topic<select className={`${sel} block text-foreground`} value={topic} onChange={(e) => { setTopic(e.target.value); setSection(""); setForm(blank(e.target.value)) }}>
          {topics.map((t) => <option key={t.id} value={t.id}>{t.label}{counts[t.id] ? ` (${counts[t.id]})` : ""}</option>)}
        </select></label>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant={section === "" ? "default" : "outline"} onClick={() => setSection("")}>All ({inTopic.length})</Button>
          {sections.map((s) => <Button key={s} size="sm" variant={section === s ? "default" : "outline"} onClick={() => setSection(s)}>{s} ({inTopic.filter((q) => q.section === s).length})</Button>)}
        </div>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">{form.id ? "Edit question" : `Add a question to ${label(form.topic)}`}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs text-muted-foreground">Topic<select className={`${sel} block w-full text-foreground`} value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })}>{topics.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
            <label className="text-xs text-muted-foreground">Section (e.g. EC2, S3, VPC)<Input list="mq-sections" autoComplete="off" value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} /><datalist id="mq-sections">{sections.map((s) => <option key={s} value={s} />)}</datalist></label>
            <label className="text-xs text-muted-foreground">Level<select className={`${sel} block w-full text-foreground`} value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })}>{levels.map((l) => <option key={l}>{l}</option>)}</select></label>
          </div>
          <label className="block text-xs text-muted-foreground">Scenario question<Textarea rows={2} value={form.question} onChange={(e) => setForm({ ...form, question: e.target.value })} placeholder="Your EC2 instance is running, but you can't SSH into it. How do you troubleshoot?" /></label>
          <label className="block text-xs text-muted-foreground">Model answer (key points the student should cover)<Textarea rows={5} value={form.model_answer} onChange={(e) => setForm({ ...form, model_answer: e.target.value })} /></label>
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={save} disabled={busy}>{form.id ? "Save changes" : <><Plus className="mr-1 h-4 w-4" />Add question</>}</Button>
            {form.id && <Button variant="ghost" onClick={() => setForm(blank(form.topic, form.section))}>Cancel</Button>}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">{label(topic)}{section ? ` · ${section}` : ""} — {shown.length} question{shown.length === 1 ? "" : "s"}</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {shown.length === 0 && <p className="text-sm text-muted-foreground">No questions yet for this topic{topic === "aws" ? " — click “Add the 21 AWS scenario questions” above" : ""}.</p>}
          {shown.map((q, i) => (
            <div key={q.id} className={`rounded-md border p-3 ${q.active ? "" : "opacity-60"}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <button className="flex-1 text-left" onClick={() => setOpen(open === q.id ? null : q.id)}>
                  <span className="mr-2 rounded bg-muted px-1.5 py-0.5 text-xs">{q.section || "General"}</span><span className="mr-2 text-xs text-muted-foreground">{q.level}</span>
                  <span className="text-sm font-medium">{i + 1}. {q.question}</span>
                </button>
                <div className="flex gap-1">
                  <Button size="sm" variant="outline" onClick={() => toggle(q)}>{q.active ? "Turn off" : "Turn on"}</Button>
                  <Button size="icon" variant="ghost" aria-label="Edit" onClick={() => { setForm({ ...q }); window.scrollTo({ top: 0, behavior: "smooth" }) }}><Pencil className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" aria-label="Delete" onClick={() => remove(q)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </div>
              {open === q.id && <pre className="mt-2 whitespace-pre-wrap rounded bg-muted/50 p-2 font-sans text-sm">{q.model_answer}</pre>}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}
