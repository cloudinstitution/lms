import { createHash, timingSafeEqual } from "crypto"
import { SignJWT, jwtVerify } from "jose"
import type { NextRequest } from "next/server"
import { getDb } from "./firebase-admin"
import { ApiError } from "./http"
import { effectiveSections, isStaffRole, roleFromRoleId, type StaffRole } from "../staff-roles"

export const SESSION_COOKIE = "lms_session"
/** Learners (self-signup buyers) use their own cookie so signing in as a student/admin in the same browser never logs them out. */
export const LEARNER_COOKIE = "lms_learner"
/** Employees (HR portal) also get their own cookie. */
export const EMPLOYEE_COOKIE = "lms_employee"
export const SESSION_TTL_SECONDS = 4 * 60 * 60 // matches the 4h client session in lib/session-storage.ts

export type SessionRole = StaffRole | "student" | "learner" | "employee"

export interface StudentUser {
  role: "student"
  docId: string // Firestore id of the students/{docId} document
  studentId: string // human student ID, e.g. CI2026001 (also the certificate code)
  name: string
  email: string
  courseIds: number[]
  courseIdKnown: boolean[] // false when the id was guessed (record has no usable courseID)
  courseNames: string[]
}

export interface StaffUser {
  role: StaffRole
  docId: string // Firestore id of the admin/{docId} document
  name: string
  email: string
  /** Admin pages this user may open; null = all (administrators). */
  sections: string[] | null
}

/** A self-registered outsider who buys courses online (collection `learners`). */
export interface LearnerUser {
  role: "learner"
  docId: string
  name: string
  email: string
}

/** A staff member added by an admin under HR (collection `employees`). */
export interface EmployeeUser {
  role: "employee"
  docId: string
  name: string
  email: string
}

export type SessionUser = StudentUser | StaffUser | LearnerUser | EmployeeUser

function secretKey(): Uint8Array {
  const secret = process.env.SESSION_SECRET
  if (secret && secret.length >= 32) return new TextEncoder().encode(secret)
  // No SESSION_SECRET configured: derive a stable server-only secret from the Firebase service-account key,
  // so the feature works out of the box. (Setting SESSION_SECRET explicitly is still recommended.)
  const key = process.env.FIREBASE_PRIVATE_KEY
  if (key) return new TextEncoder().encode(createHash("sha256").update("lms-session:" + key).digest("hex"))
  // Neither is configured: derive from the project's public Firebase config so the feature still works. This is only as strong as
  // the LMS login itself (which is client-side); set SESSION_SECRET for a real secret.
  const pub = process.env.NEXT_PUBLIC_FIREBASE_API_KEY
  if (pub) return new TextEncoder().encode(createHash("sha256").update("lms-session-public:" + pub + (process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "")).digest("hex"))
  return new TextEncoder().encode("dev-only-session-secret-change-me-0123456789")
}

/** Constant-time string comparison (hash both sides so lengths always match). */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest()
  const hb = createHash("sha256").update(b).digest()
  return timingSafeEqual(ha, hb)
}

export async function createSessionToken(user: SessionUser): Promise<string> {
  return new SignJWT({ role: user.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.docId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(secretKey())
}

function serializeCookie(value: string, maxAge: number, name = SESSION_COOKIE): string {
  const parts = [`${name}=${encodeURIComponent(value)}`, "Path=/", `Max-Age=${maxAge}`, "HttpOnly", "SameSite=Lax"]
  if (process.env.NODE_ENV === "production") parts.push("Secure")
  return parts.join("; ")
}

export function setSessionCookie(res: Response, token: string) {
  res.headers.append("Set-Cookie", serializeCookie(token, SESSION_TTL_SECONDS))
}

export function setLearnerCookie(res: Response, token: string) {
  res.headers.append("Set-Cookie", serializeCookie(token, SESSION_TTL_SECONDS, LEARNER_COOKIE))
}

export function setEmployeeCookie(res: Response, token: string) {
  res.headers.append("Set-Cookie", serializeCookie(token, SESSION_TTL_SECONDS, EMPLOYEE_COOKIE))
}

export function clearEmployeeCookie(res: Response) {
  res.headers.append("Set-Cookie", serializeCookie("", 0, EMPLOYEE_COOKIE))
}

export function clearLearnerCookie(res: Response) {
  res.headers.append("Set-Cookie", serializeCookie("", 0, LEARNER_COOKIE))
}

export function clearSessionCookie(res: Response) {
  res.headers.append("Set-Cookie", serializeCookie("", 0))
}

/**
 * Check a username/password against the same Firestore collections the existing login page uses
 * (`students`, then `admin`) but on the server, so the result can be trusted.
 */
export async function authenticate(username: string, password: string): Promise<SessionUser | null> {
  const db = getDb()
  const students = await db.collection("students").where("username", "==", username).get()
  if (!students.empty) {
    const doc = students.docs[0]
    const d = doc.data()
    if (typeof d.password !== "string" || !safeEqual(d.password, password)) return null
    if (d.status === "Inactive") return null
    return toStudentUser(doc.id, d)
  }

  const staff = await db.collection("admin").where("username", "==", username).get()
  if (!staff.empty) {
    const doc = staff.docs[0]
    const d = doc.data()
    if (typeof d.password !== "string" || !safeEqual(d.password, password)) return null
    const role = roleFromRoleId(d.roleId)
    if (!role) return null
    return { role, docId: doc.id, name: d.name || d.username, email: d.username, sections: effectiveSections(role, d.sections) }
  }
  return null
}

function toList(v: unknown): unknown[] {
  if (Array.isArray(v)) return v
  return v === undefined || v === null || v === "" ? [] : [v]
}

/**
 * Student records in this app store courses as `courseName` (array or single string) and `courseID` (array of numbers,
 * sometimes missing or misaligned). Build matching name/id lists that tolerate all of those shapes.
 */
function toStudentUser(docId: string, d: FirebaseFirestore.DocumentData): StudentUser {
  const names = toList(d.courseName ?? d.courses).map((n) => String(n).trim()).filter(Boolean)
  const rawIds = toList(d.courseID ?? d.courseId)
  const courseIdKnown = names.map((_, i) => Number.isFinite(Number(rawIds[i])) && rawIds[i] !== "" && rawIds[i] != null)
  const courseIds = names.map((_, i) => {
    const n = Number(rawIds[i])
    return Number.isFinite(n) && rawIds[i] !== "" && rawIds[i] != null ? n : i + 1
  })
  return {
    role: "student",
    docId,
    studentId: String(d.studentId ?? ""),
    name: String(d.name ?? ""),
    email: String(d.username ?? ""),
    courseIds,
    courseIdKnown,
    courseNames: names,
  }
}

/** Rebuild a session user from a Firestore document id (used to resume a session for an already-logged-in LMS user). */
export async function userFromDocId(kind: "student" | "staff", docId: string): Promise<SessionUser | null> {
  const db = getDb()
  if (kind === "student") {
    const snap = await db.collection("students").doc(docId).get()
    if (!snap.exists || snap.data()!.status === "Inactive") return null
    return toStudentUser(snap.id, snap.data()!)
  }
  const snap = await db.collection("admin").doc(docId).get()
  if (!snap.exists) return null
  const d = snap.data()!
  const role = roleFromRoleId(d.roleId)
  if (!role) return null
  return { role, docId: snap.id, name: d.name || d.username, email: d.username, sections: effectiveSections(role, d.sections) }
}

/**
 * Resolve the signed-in user from the session cookie, re-reading their Firestore document so that
 * deleted / deactivated students and demoted staff lose access immediately (not after the 4h token).
 * Returns null when there is no valid session.
 */
export async function readSessionUser(req: NextRequest, cookieName: string = SESSION_COOKIE): Promise<SessionUser | null> {
  const token = req.cookies.get(cookieName)?.value
  if (!token) return null
  let sub: string
  let role: string
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] })
    sub = String(payload.sub || "")
    role = String(payload.role || "")
  } catch {
    return null
  }
  if (!sub) return null

  const db = getDb()
  if (role === "student") {
    const snap = await db.collection("students").doc(sub).get()
    if (!snap.exists) return null
    const d = snap.data()!
    if (d.status === "Inactive") return null
    return toStudentUser(snap.id, d)
  }
  if (role === "learner") {
    const snap = await db.collection("learners").doc(sub).get()
    if (!snap.exists || snap.data()!.status === "Inactive") return null
    const d = snap.data()!
    return { role: "learner", docId: snap.id, name: String(d.name ?? ""), email: String(d.email ?? "") }
  }
  if (role === "employee") {
    const snap = await db.collection("employees").doc(sub).get()
    if (!snap.exists || snap.data()!.status === "Inactive" || snap.data()!.status === "Exited" || !snap.data()!.password_hash) return null
    const d = snap.data()!
    return { role: "employee", docId: snap.id, name: String(d.name ?? ""), email: String(d.email ?? "") }
  }
  if (isStaffRole(role)) {
    const snap = await db.collection("admin").doc(sub).get()
    if (!snap.exists) return null
    const d = snap.data()!
    const current = roleFromRoleId(d.roleId)
    if (!current || current !== role) return null
    return { role: current, docId: snap.id, name: d.name || d.username, email: d.username, sections: effectiveSections(current, d.sections) }
  }
  return null
}

export async function requireUser(req: NextRequest): Promise<SessionUser> {
  const user = await readSessionUser(req)
  if (!user) throw new ApiError(401, "Authentication required", "no_session")
  return user
}

export async function requireStudent(req: NextRequest): Promise<StudentUser> {
  const user = await requireUser(req)
  if (user.role !== "student") throw new ApiError(403, "This action is for students only")
  return user
}

export async function requireLearner(req: NextRequest): Promise<LearnerUser> {
  const user = await readSessionUser(req, LEARNER_COOKIE)
  if (!user) throw new ApiError(401, "Please log in to continue", "no_session")
  if (user.role !== "learner") throw new ApiError(403, "This action is for learner accounts only")
  return user
}

export async function requireEmployee(req: NextRequest): Promise<EmployeeUser> {
  const user = await readSessionUser(req, EMPLOYEE_COOKIE)
  if (!user) throw new ApiError(401, "Please log in to continue", "no_session")
  if (user.role !== "employee") throw new ApiError(403, "This action is for employee accounts only")
  return user
}

/** Admin or teacher (the people who may review projects). */
export async function requireReviewer(req: NextRequest): Promise<StaffUser> {
  const user = await requireUser(req)
  if (user.role !== "admin" && user.role !== "teacher") throw new ApiError(403, "Not allowed for your role")
  return user
}

export async function requireAdmin(req: NextRequest): Promise<StaffUser> {
  const user = await requireUser(req)
  if (user.role !== "admin") throw new ApiError(403, "Administrator access required")
  return user
}

/** Administrator, or a staff role that has been given this admin-portal section (e.g. "hr", "job", "enrollments"). */
export async function requireSection(req: NextRequest, section: string): Promise<StaffUser> {
  const user = await requireUser(req)
  if (user.role === "student" || user.role === "learner" || user.role === "employee" || (user.sections !== null && !user.sections.includes(section))) throw new ApiError(403, "You don't have access to this section")
  return user
}

/** Allow staff who have any one of these admin pages (e.g. the new VTU page, or HR & Employees as before). */
export async function requireAnySection(req: NextRequest, sections: string[]): Promise<StaffUser> {
  const user = await requireUser(req)
  if (user.role === "student" || user.role === "learner" || user.role === "employee" || (user.sections !== null && !sections.some((x) => user.sections!.includes(x)))) throw new ApiError(403, "You don't have access to this page.")
  return user
}

/**
 * CSRF defence for state-changing requests: the browser always sends Origin on cross-site POST/PUT,
 * so if it is present it must match this host. (The cookie is also SameSite=Lax.)
 */
export function assertSameOrigin(req: NextRequest) {
  if (req.method === "GET" || req.method === "HEAD") return
  const origin = req.headers.get("origin")
  if (!origin) return
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host")
  let originHost: string
  try {
    originHost = new URL(origin).host
  } catch {
    throw new ApiError(403, "Bad origin")
  }
  if (host && originHost !== host) throw new ApiError(403, "Cross-site request blocked")
}
