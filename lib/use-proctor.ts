"use client"

import { useCallback, useEffect, useRef, useState } from "react"

export type LeaveReason = "tab" | "window" | "screen-stopped" | "camera-stopped"
export const LEAVE_TEXT: Record<LeaveReason, string> = {
  tab: "you switched to another tab or minimised the browser",
  window: "you moved to another window or app",
  "screen-stopped": "screen sharing was stopped",
  "camera-stopped": "the camera or microphone was turned off",
}

/**
 * Camera + microphone + screen sharing for a proctored mock interview, and detection of the student leaving the interview.
 * Nothing is recorded or uploaded: the streams are only shown on this page (camera preview, mic level) and watched for "ended".
 * A web page can't see what other tabs contain; it can only be told when its own tab is hidden or loses focus, and whether the
 * shared screen / camera stopped. Those are the signals used here.
 */
export function useProctor(opts: { active: boolean; onLeave: (reason: LeaveReason) => void }) {
  const [camera, setCamera] = useState(false)
  const [mic, setMic] = useState(false)
  const [screen, setScreen] = useState(false)
  const [level, setLevel] = useState(0)
  const media = useRef<MediaStream | null>(null)
  const display = useRef<MediaStream | null>(null)
  const video = useRef<HTMLVideoElement | null>(null)
  const raf = useRef(0)
  const audioCtx = useRef<AudioContext | null>(null)
  const onLeave = useRef(opts.onLeave); onLeave.current = opts.onLeave
  const active = useRef(opts.active); active.current = opts.active
  const busyUntil = useRef(0) // ignore focus changes caused by our own permission pop-ups

  const supported = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && !!navigator.mediaDevices?.getDisplayMedia

  /** Attach the camera preview to a <video> element (callback ref). */
  const attach = useCallback((el: HTMLVideoElement | null) => { video.current = el; if (el && media.current) { el.srcObject = media.current; el.play().catch(() => {}) } }, [])

  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current); try { audioCtx.current?.close() } catch {} audioCtx.current = null
    media.current?.getTracks().forEach((t) => t.stop()); display.current?.getTracks().forEach((t) => t.stop())
    media.current = null; display.current = null; if (video.current) video.current.srcObject = null
    setCamera(false); setMic(false); setScreen(false); setLevel(0)
  }, [])

  /** Ask for camera + microphone, then for the whole screen. Returns an error message, or "" when all three are on. */
  const start = useCallback(async (): Promise<string> => {
    if (!supported) return "This browser can't share the camera and screen. Please use Chrome or Edge on a laptop or desktop."
    busyUntil.current = Date.now() + 60_000
    try {
      stop()
      let cam: MediaStream
      try { cam = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: "user" }, audio: { echoCancellation: true, noiseSuppression: true } }) }
      catch { return "Allow the camera and microphone for this site (click the lock icon in the address bar), then try again." }
      let scr: MediaStream
      try { scr = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: "monitor" } as MediaTrackConstraints, audio: false }) }
      catch { cam.getTracks().forEach((t) => t.stop()); return "Screen sharing is needed. Click “Turn on” again and choose Entire Screen, then Share." }
      const surface = (scr.getVideoTracks()[0]?.getSettings() as { displaySurface?: string }).displaySurface
      if (surface && surface !== "monitor") { cam.getTracks().forEach((t) => t.stop()); scr.getTracks().forEach((t) => t.stop()); return "Please share your Entire Screen (not a single tab or window), so the interview can't be hidden behind another page." }
      media.current = cam; display.current = scr
      setCamera(cam.getVideoTracks().length > 0); setMic(cam.getAudioTracks().length > 0); setScreen(true)
      if (video.current) { video.current.srcObject = cam; video.current.play().catch(() => {}) }
      const ended = (r: LeaveReason) => () => { if (active.current) onLeave.current(r); if (r === "screen-stopped") setScreen(false); else { setCamera(false); setMic(false) } }
      scr.getVideoTracks()[0]?.addEventListener("ended", ended("screen-stopped"))
      cam.getTracks().forEach((t) => t.addEventListener("ended", ended("camera-stopped")))
      try { // microphone level meter, so students can see their mic works
        const ctx = new AudioContext(), src = ctx.createMediaStreamSource(new MediaStream(cam.getAudioTracks())), an = ctx.createAnalyser(); an.fftSize = 256; src.connect(an); audioCtx.current = ctx
        const buf = new Uint8Array(an.frequencyBinCount)
        const tick = () => { an.getByteTimeDomainData(buf); let peak = 0; for (const v of buf) peak = Math.max(peak, Math.abs(v - 128)); setLevel(Math.min(1, peak / 64)); raf.current = requestAnimationFrame(tick) }
        tick()
      } catch { /* the meter is optional */ }
      return ""
    } finally { busyUntil.current = Date.now() + 1500 }
  }, [stop, supported])

  // leaving the interview: tab hidden / window blurred
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const fire = (r: LeaveReason) => { if (active.current && Date.now() > busyUntil.current) onLeave.current(r) }
    const onVis = () => { if (document.hidden) fire("tab") }
    const onBlur = () => { clearTimeout(timer); timer = setTimeout(() => { if (!document.hasFocus() && !document.hidden) fire("window") }, 800) }
    const onFocus = () => clearTimeout(timer)
    document.addEventListener("visibilitychange", onVis); window.addEventListener("blur", onBlur); window.addEventListener("focus", onFocus)
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("blur", onBlur); window.removeEventListener("focus", onFocus) }
  }, [])
  useEffect(() => stop, [stop])

  return { camera, mic, screen, level, ready: camera && mic && screen, supported, start, stop, attach }
}
