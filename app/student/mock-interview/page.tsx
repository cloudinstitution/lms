"use client"

import StudentLayout from "@/components/student-layout"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Textarea } from "@/components/ui/textarea"
import { ApiFailure, api } from "@/lib/certificate-client"
import { Bot, Camera, CheckCircle2, MonitorUp, Mic, MicOff, RotateCcw, Send, ShieldAlert, SkipForward, Volume2, VolumeX } from "lucide-react"
import { LEAVE_TEXT, useProctor, type LeaveReason } from "@/lib/use-proctor"
import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "react-toastify"

type Topic = { id: string; label: string }
type Turn = { question: string; answer: string; score?: number }
type Evaluation = { score: number; feedback: string; better_answer: string; model_answer?: string }
type Report = { overall_score: number; verdict: string; strengths: string[]; improvements: string[]; study_next: string[]; per_question: { score: number; summary: string }[] }

const err = (e: unknown) => (e instanceof ApiFailure || e instanceof Error ? e.message : "Something went wrong")
const MAX_LEAVES = 3 // after this many times leaving the interview it is closed for good
const SAVE_KEY = "mock-interview-session"
type Saved = { topicId: string; level: string; total: number; section: string; turns: Turn[]; question: string; number: number; answer: string; feedback: Evaluation | null; leaves: number; at: number }
const scoreColor = (n: number, of = 10) => { const p = n / of; return p >= 0.7 ? "text-emerald-600" : p >= 0.4 ? "text-amber-600" : "text-red-600" }

export default function MockInterviewPage() {
  const [ready, setReady] = useState<boolean | null>(null)
  const [loadError, setLoadError] = useState("")
  const [topics, setTopics] = useState<Topic[]>([])
  const [levels, setLevels] = useState<string[]>([])
  const [sections, setSections] = useState<Record<string, { section: string; count: number }[]>>({})
  const [section, setSection] = useState("")
  const [history, setHistory] = useState<any[]>([])
  const [phase, setPhase] = useState<"setup" | "interview" | "report">("setup")
  const [topic, setTopic] = useState<Topic | null>(null)
  const [level, setLevel] = useState("Fresher")
  const [total, setTotal] = useState(5)
  const [turns, setTurns] = useState<Turn[]>([]) // finished questions
  const [question, setQuestion] = useState("")
  const [number, setNumber] = useState(1)
  const [answer, setAnswer] = useState("")
  const [feedback, setFeedback] = useState<Evaluation | null>(null)
  const [report, setReport] = useState<Report | null>(null)
  const [busy, setBusy] = useState(false)
  const [speakOn, setSpeakOn] = useState(false)
  const [listening, setListening] = useState(false)
  const recRef = useRef<any>(null)
  const [paused, setPaused] = useState<{ reason: LeaveReason } | null>(null)
  const [closed, setClosed] = useState(false)
  const [leaves, setLeaves] = useState(0)
  const [saved, setSaved] = useState<Saved | null>(null)
  const proctor = useProctor({
    active: phase === "interview" && !paused,
    onLeave: (reason) => {
      try { recRef.current?.stop(); window.speechSynthesis?.cancel() } catch {}
      setListening(false)
      setLeaves((n) => { const next = n + 1; if (next > MAX_LEAVES) { setClosed(true); try { localStorage.removeItem(SAVE_KEY) } catch {} } return next })
      setPaused({ reason })
    },
  })
  const canSpeak = typeof window !== "undefined" && "speechSynthesis" in window
  const SR = typeof window !== "undefined" ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null

  const load = useCallback(() => api("/api/student/interview").then((d) => { setReady(d.ready); setLoadError(""); setTopics(d.topics); setLevels(d.levels); setSections(d.sections ?? {}); setHistory(d.history) }).catch((e) => { setReady(false); setLoadError(err(e)) }), [])
  useEffect(() => { load() }, [load])
  useEffect(() => { // an interview that was closed (tab closed, refreshed, left) can be resumed
    try { const raw = localStorage.getItem(SAVE_KEY); const v = raw ? (JSON.parse(raw) as Saved) : null; if (v && Date.now() - v.at < 3 * 3600_000 && v.question && v.leaves <= MAX_LEAVES) setSaved(v); else localStorage.removeItem(SAVE_KEY) } catch {}
  }, [])
  useEffect(() => { // keep the interview so it can be resumed
    if (phase !== "interview" || !topic || !question) return
    try { localStorage.setItem(SAVE_KEY, JSON.stringify({ topicId: topic.id, level, total, section, turns, question, number, answer, feedback, leaves, at: Date.now() } satisfies Saved)) } catch {}
  }, [phase, topic, level, total, section, turns, question, number, answer, feedback, leaves])

  const speak = useCallback((text: string) => {
    if (!speakOn || !canSpeak) return
    window.speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(text); u.lang = "en-IN"; u.rate = 0.95
    window.speechSynthesis.speak(u)
  }, [speakOn, canSpeak])
  useEffect(() => () => { try { window.speechSynthesis?.cancel(); recRef.current?.stop() } catch {} }, [])

  const start = async () => {
    if (!topic) return toast.error("Choose a topic first")
    if (!proctor.ready) return toast.error("Turn on your camera, microphone and screen sharing first (step 2)")
    setBusy(true)
    try {
      const d = await api("/api/student/interview", { method: "POST", body: { action: "start", topic: topic.id, level, total, section } })
      setTurns([]); setFeedback(null); setReport(null); setAnswer(""); setQuestion(d.question); setNumber(1); setLeaves(0); setPaused(null); setClosed(false); setSaved(null); setPhase("interview"); speak(d.question)
    } catch (e) { toast.error(err(e)) } finally { setBusy(false) }
  }

  const submit = async (skip = false) => {
    if (!topic || busy) return
    const text = skip ? "" : answer.trim()
    if (!skip && text.length < 2) return toast.error("Type your answer first (or press Skip)")
    try { recRef.current?.stop() } catch {}
    setBusy(true)
    const transcript = [...turns, { question, answer: text }]
    try {
      const d = await api("/api/student/interview", { method: "POST", body: { action: "answer", topic: topic.id, level, total, section, leaves, transcript } })
      const done = [...turns, { question, answer: text || "(skipped)", score: d.evaluation.score }]
      setTurns(done); setFeedback(d.evaluation); setAnswer("")
      if (d.report) { setReport(d.report); setPhase("report"); proctor.stop(); try { localStorage.removeItem(SAVE_KEY) } catch {}; load() } else { setQuestion(d.question); setNumber(d.number); speak(d.question) }
    } catch (e) { toast.error(err(e)) } finally { setBusy(false) }
  }

  const toggleMic = () => {
    if (!SR) return toast.info("Voice typing isn't supported in this browser — please type, or use Chrome.")
    if (listening) { recRef.current?.stop(); return }
    const r = new SR(); r.lang = "en-IN"; r.interimResults = false; r.continuous = true
    r.onresult = (e: any) => { let t = ""; for (let i = e.resultIndex; i < e.results.length; i++) t += e.results[i][0].transcript; setAnswer((a) => (a ? a + " " : "") + t.trim()) }
    r.onend = () => setListening(false); r.onerror = () => setListening(false)
    recRef.current = r; r.start(); setListening(true)
  }
  const turnOn = async () => { const e = await proctor.start(); if (e) toast.error(e); else toast.success("Camera, microphone and screen sharing are on") }
  /** Continue a paused or saved interview. The camera, microphone and screen must be on again first. */
  const resume = async () => {
    if (closed) return
    if (!proctor.ready) { const e = await proctor.start(); if (e) return toast.error(e) }
    if (saved && phase !== "interview") {
      const t = topics.find((x) => x.id === saved.topicId); if (!t) return toast.error("That topic isn't available any more")
      setTopic(t); setLevel(saved.level); setTotal(saved.total); setSection(saved.section); setTurns(saved.turns); setQuestion(saved.question); setNumber(saved.number); setAnswer(saved.answer); setFeedback(saved.feedback); setLeaves(saved.leaves); setSaved(null); setPhase("interview")
    }
    setPaused(null)
    speak(saved?.question ?? question)
  }
  const discardSaved = () => { try { localStorage.removeItem(SAVE_KEY) } catch {}; setSaved(null) }
  const reset = () => { proctor.stop(); setPaused(null); setClosed(false); setLeaves(0); try { localStorage.removeItem(SAVE_KEY) } catch {}; setPhase("setup"); setTurns([]); setFeedback(null); setReport(null); setQuestion(""); setAnswer(""); try { window.speechSynthesis?.cancel() } catch {} }

  return (
    <StudentLayout>
      <div className="mx-auto max-w-4xl space-y-6 p-2">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold"><Bot className="h-6 w-6 text-purple-600" />AI Mock Interview</h1>
          <p className="text-sm text-muted-foreground">Practise topic by topic. The AI interviewer asks one question at a time, scores each answer and gives you a report at the end.</p>
        </div>

        {ready === false && loadError && <Card className="border-red-300"><CardContent className="pt-6 text-sm">{loadError.toLowerCase().includes("authentication") || loadError.toLowerCase().includes("session") ? "Your session has expired. Please log out and log in again to use the mock interview." : `Couldn't load the mock interview: ${loadError}`}</CardContent></Card>}
        {ready === false && !loadError && <Card className="border-amber-300"><CardContent className="pt-6 text-sm">The AI interviewer isn&apos;t switched on yet. Please ask your admin to set it up (the server needs the <code>ANTHROPIC_API_KEY</code> setting).</CardContent></Card>}

        {phase === "setup" && ready && saved && (
          <Card className="border-purple-300">
            <CardHeader><CardTitle className="text-base">Resume your interview</CardTitle></CardHeader>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <span>{topics.find((t) => t.id === saved.topicId)?.label} · {saved.level} — you were on question {saved.number} of {saved.total}.</span>
              <div className="flex gap-2"><Button onClick={resume} className="bg-purple-600 text-white hover:bg-purple-700">Resume (turn on camera &amp; screen)</Button><Button variant="ghost" onClick={discardSaved}>Discard</Button></div>
            </CardContent>
          </Card>
        )}
        {phase === "setup" && ready && (
          <>
            <Card>
              <CardHeader><CardTitle className="text-base">1. Choose a topic</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {topics.map((t) => <button key={t.id} onClick={() => { setTopic(t); setSection("") }} className={`rounded-md border p-3 text-left text-sm transition ${topic?.id === t.id ? "border-purple-600 bg-purple-50 font-medium dark:bg-purple-950/30" : "hover:bg-slate-50 dark:hover:bg-slate-900"}`}>{t.label}</button>)}
                </div>
                <div className="flex flex-wrap items-end gap-4">
                  {topic && (sections[topic.id]?.length ?? 0) > 0 && (
                    <label className="text-xs text-muted-foreground">Focus on<select className="mt-1 block h-10 rounded-md border bg-background px-3 text-sm text-foreground" value={section} onChange={(e) => setSection(e.target.value)}>
                      <option value="">All scenario questions ({sections[topic.id].reduce((a, x) => a + x.count, 0)})</option>
                      {sections[topic.id].map((x) => <option key={x.section} value={x.section}>{x.section} ({x.count})</option>)}
                    </select></label>
                  )}
                  <label className="text-xs text-muted-foreground">Level<select className="mt-1 block h-10 rounded-md border bg-background px-3 text-sm text-foreground" value={level} onChange={(e) => setLevel(e.target.value)}>{levels.map((l) => <option key={l}>{l}</option>)}</select></label>
                  <label className="text-xs text-muted-foreground">Questions<select className="mt-1 block h-10 rounded-md border bg-background px-3 text-sm text-foreground" value={total} onChange={(e) => setTotal(Number(e.target.value))}>{[3, 5, 8, 10].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
                  {canSpeak && <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" checked={speakOn} onChange={(e) => setSpeakOn(e.target.checked)} />Read questions aloud</label>}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-base">2. Camera, microphone &amp; screen sharing</CardTitle></CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p className="text-muted-foreground">Like a real interview, you answer on camera and by voice while sharing your screen. <b>Nothing is recorded or uploaded</b>: the camera is only shown to you, and the screen share only lets this page know if it stops. If you open another tab or window during the interview, it is paused and you must resume (after {MAX_LEAVES} times it is closed).</p>
                <div className="flex flex-wrap items-center gap-3">
                  {([[Camera, "Camera", proctor.camera], [Mic, "Microphone", proctor.mic], [MonitorUp, "Screen sharing", proctor.screen]] as const).map(([Icon, name, on]) => (
                    <span key={name} className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs ${on ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "text-muted-foreground"}`}><Icon className="h-3.5 w-3.5" />{name} {on ? "on" : "off"}</span>
                  ))}
                  <Button variant="outline" onClick={turnOn} disabled={busy}>{proctor.ready ? "Turn on again" : "Turn on"}</Button>
                </div>
                {proctor.ready && <div className="flex items-center gap-3"><video ref={proctor.attach} muted playsInline className="h-24 w-32 -scale-x-100 rounded-md bg-black object-cover" /><div className="w-40"><div className="mb-1 text-xs text-muted-foreground">Say something — the bar should move</div><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-emerald-500 transition-all" style={{ width: `${Math.round(proctor.level * 100)}%` }} /></div></div></div>}
                {!proctor.supported && <p className="text-amber-700">This browser can&apos;t share the camera and screen. Please use Chrome or Edge on a laptop or desktop.</p>}
                <p className="text-xs text-muted-foreground">When asked, choose <b>Entire Screen</b> and click Share.</p>
                <Button onClick={start} disabled={busy || !topic || !proctor.ready} className="bg-purple-600 text-white hover:bg-purple-700">{busy ? "Starting…" : "Start interview"}</Button>
                {(!topic || !proctor.ready) && <p className="text-xs text-muted-foreground">{!topic ? "Choose a topic above, then " : ""}{!proctor.ready ? "turn on the camera, microphone and screen sharing to start." : "start."}</p>}
              </CardContent>
            </Card>
            {history.length > 0 && (
              <Card>
                <CardHeader><CardTitle className="text-base">Your past interviews</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  {history.map((h) => (
                    <details key={h.id} className="rounded-md border p-3 text-sm">
                      <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2"><span className="font-medium">{h.topic_label} · {h.level}</span><span className="text-xs text-muted-foreground">{new Date(h.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} · <b className={scoreColor(h.overall_score, 100)}>{h.overall_score}/100</b></span></summary>
                      <p className="mt-2 text-muted-foreground">{h.report?.verdict}</p>
                      {h.report?.study_next?.length > 0 && <p className="mt-1"><b>Study next:</b> {h.report.study_next.join(", ")}</p>}
                    </details>
                  ))}
                </CardContent>
              </Card>
            )}
          </>
        )}

        {phase === "interview" && topic && (
          <Card>
            <CardHeader><CardTitle className="flex items-center justify-between text-base"><span>{topic.label} · {level}</span><span className="text-sm font-normal text-muted-foreground">Question {number} of {total}</span></CardTitle>
              <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-full bg-purple-600 transition-all" style={{ width: `${((number - 1) / total) * 100}%` }} /></div></CardHeader>
            <CardContent className="space-y-4">
              {paused && (
                <div role="alert" className="space-y-3 rounded-md border-2 border-red-300 bg-red-50 p-5 text-center dark:bg-red-950/30">
                  <ShieldAlert className="mx-auto h-10 w-10 text-red-600" />
                  <h2 className="text-lg font-bold text-red-700">{closed ? "Interview closed" : "Interview paused"}</h2>
                  <p className="text-sm">{closed ? `You left the interview ${leaves} times, so it has been closed. Please start a new interview.` : `The interview was stopped because ${LEAVE_TEXT[paused.reason]}. This is leave ${leaves} of ${MAX_LEAVES}. The question is hidden until you resume.`}</p>
                  {closed ? <Button onClick={reset}>Back to start</Button> : <Button onClick={resume} className="bg-purple-600 text-white hover:bg-purple-700">Resume interview{proctor.ready ? "" : " (turn on camera & screen)"}</Button>}
                </div>
              )}
              {!paused && <div className="flex items-center gap-3 rounded-md border p-2 text-xs text-muted-foreground">
                <video ref={proctor.attach} muted playsInline className="h-16 w-20 -scale-x-100 rounded bg-black object-cover" />
                <div className="flex-1 space-y-1"><div className="flex flex-wrap gap-3"><span className={proctor.camera ? "text-emerald-700" : "text-red-600"}>● Camera</span><span className={proctor.mic ? "text-emerald-700" : "text-red-600"}>● Mic</span><span className={proctor.screen ? "text-emerald-700" : "text-red-600"}>● Screen shared</span>{leaves > 0 && <span className="text-amber-700">Left {leaves} of {MAX_LEAVES}</span>}</div>
                  <div className="h-1.5 w-32 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-emerald-500 transition-all" style={{ width: `${Math.round(proctor.level * 100)}%` }} /></div></div>
                <span>Stay on this page while you answer.</span>
              </div>}
              {!paused && feedback && turns.length > 0 && (
                <div className="rounded-md bg-slate-50 p-3 text-sm dark:bg-slate-800/50">
                  <div className="mb-1 font-medium">Your last answer: <span className={scoreColor(feedback.score)}>{feedback.score}/10</span></div>
                  <p>{feedback.feedback}</p>
                  {feedback.model_answer ? <div className="mt-2 rounded border border-emerald-200 bg-emerald-50 p-2 dark:border-emerald-900 dark:bg-emerald-950/30"><b>Model answer:</b><p className="whitespace-pre-wrap">{feedback.model_answer}</p></div> : feedback.better_answer ? <p className="mt-1 text-muted-foreground"><b>A strong answer:</b> {feedback.better_answer}</p> : null}
                </div>
              )}
              {!paused && <><div className="flex items-start gap-3 rounded-md border border-purple-200 bg-purple-50 p-4 dark:border-purple-900 dark:bg-purple-950/30">
                <Bot className="mt-0.5 h-5 w-5 shrink-0 text-purple-600" /><p className="flex-1 text-base">{question}</p>
                {canSpeak && <Button type="button" variant="ghost" size="icon" onClick={() => { if (speakOn) { window.speechSynthesis.cancel(); setSpeakOn(false) } else { setSpeakOn(true); const u = new SpeechSynthesisUtterance(question); u.lang = "en-IN"; window.speechSynthesis.speak(u) } }} title="Read aloud">{speakOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}</Button>}
              </div>
              <Textarea rows={6} placeholder="Type your answer here, as you would say it in a real interview…" value={answer} onChange={(e) => setAnswer(e.target.value)} disabled={busy} maxLength={3000} />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button type="button" variant="outline" onClick={toggleMic} disabled={busy}>{listening ? <><MicOff className="mr-1 h-4 w-4 text-red-600" />Stop</> : <><Mic className="mr-1 h-4 w-4" />Speak your answer</>}</Button>
                <div className="flex gap-2">
                  <Button type="button" variant="ghost" onClick={() => submit(true)} disabled={busy}><SkipForward className="mr-1 h-4 w-4" />Skip</Button>
                  <Button type="button" onClick={() => submit(false)} disabled={busy} className="bg-purple-600 text-white hover:bg-purple-700"><Send className="mr-1 h-4 w-4" />{busy ? "Evaluating…" : number === total ? "Finish & get report" : "Submit answer"}</Button>
                </div>
              </div>
              </>}
              <button className="text-xs text-muted-foreground underline" onClick={() => { if (confirm("End this interview? Your progress will be lost.")) reset() }}>End interview</button>
            </CardContent>
          </Card>
        )}

        {phase === "report" && report && topic && (
          <Card>
            <CardHeader><CardTitle className="flex flex-wrap items-center justify-between gap-3 text-base"><span className="flex items-center gap-2"><CheckCircle2 className="h-5 w-5 text-emerald-600" />Interview report — {topic.label} · {level}</span><span className={`text-3xl font-bold ${scoreColor(report.overall_score, 100)}`}>{report.overall_score}<span className="text-sm text-muted-foreground">/100</span></span></CardTitle></CardHeader>
            <CardContent className="space-y-4 text-sm">
              {feedback && <div className="rounded-md bg-slate-50 p-3 dark:bg-slate-800/50"><div className="font-medium">Last answer: <span className={scoreColor(feedback.score)}>{feedback.score}/10</span></div><p>{feedback.feedback}</p>{feedback.model_answer ? <div className="mt-2 rounded border border-emerald-200 bg-emerald-50 p-2 dark:border-emerald-900 dark:bg-emerald-950/30"><b>Model answer:</b><p className="whitespace-pre-wrap">{feedback.model_answer}</p></div> : feedback.better_answer ? <p className="mt-1 text-muted-foreground"><b>A strong answer:</b> {feedback.better_answer}</p> : null}</div>}
              <p>{report.verdict}</p>
              {leaves > 0 && <p className="text-amber-700">You left the interview window {leaves} time{leaves === 1 ? "" : "s"} during this interview.</p>}
              <div className="grid gap-4 sm:grid-cols-2">
                <div><h3 className="mb-1 font-semibold text-emerald-700">Strengths</h3><ul className="list-inside list-disc space-y-1">{report.strengths.map((s) => <li key={s}>{s}</li>)}</ul></div>
                <div><h3 className="mb-1 font-semibold text-amber-700">To improve</h3><ul className="list-inside list-disc space-y-1">{report.improvements.map((s) => <li key={s}>{s}</li>)}</ul></div>
              </div>
              {report.study_next.length > 0 && <p><b>Study next:</b> {report.study_next.join(" · ")}</p>}
              <div className="space-y-2">{turns.map((t, i) => (
                <details key={i} className="rounded-md border p-3"><summary className="cursor-pointer"><span className="font-medium">Q{i + 1}.</span> {t.question} <b className={scoreColor(t.score ?? 0)}>({t.score ?? 0}/10)</b></summary>
                  <p className="mt-2"><b>Your answer:</b> {t.answer}</p>{report.per_question[i]?.summary && <p className="mt-1 text-muted-foreground">{report.per_question[i].summary}</p>}</details>
              ))}</div>
              <Button onClick={reset} variant="outline"><RotateCcw className="mr-1 h-4 w-4" />Take another interview</Button>
            </CardContent>
          </Card>
        )}
      </div>
    </StudentLayout>
  )
}
