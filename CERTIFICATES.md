# Project Submission, Approval & Certificates

Students submit a project → an admin/teacher reviews it → on **Accept** the system issues a PDF certificate
(code = the student's ID, e.g. `CI2026001`) with a QR code that opens a public verification page.

## Flow
| Step | Where |
|---|---|
| Student submits (title, description, category, files) | `/student/projects` |
| Reviewer accepts / rejects / requests resubmission (remarks mandatory for the last two) | `/admin/projects` (admin + teacher) |
| Certificate issued automatically on Accept (record, ID, token, QR, PDF) | server, one transaction |
| Student views / downloads | `/student/certificates` |
| Anyone verifies (QR) → VALID / Revoked / Not Found | `/certificate/verify/<token>` |
| Admin searches, filters, downloads, revokes, reactivates | `/admin/certificates` (admin only) |

## Setup
1. `npm install`
2. Copy the new variables from `.env.example` into your environment. **`SESSION_SECRET` and `NEXT_PUBLIC_SITE_URL` are required in production.**
   `FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY` (already used by your other server routes) must be set.
3. Allow browser uploads to the Storage bucket: edit `storage-cors.json` (your domain) then
   `gsutil cors set storage-cors.json gs://<your-bucket>`
4. **Firestore rules** – the new collections must not be readable/writable from the browser (the server uses the Admin SDK, which bypasses rules):
   ```
   match /projects/{id}              { allow read, write: if false; }
   match /certificates/{id}          { allow read, write: if false; }
   match /certificate_tokens/{id}    { allow read, write: if false; }
   match /student_notifications/{id} { allow read, write: if false; }
   ```
   Storage rules: deny all client access to `project-submissions/**`.
5. Run the tests: `npm run test:certificates` (30 tests, in-memory Firestore/Storage).

## How security works
* Your existing login keeps working. After a successful login the page also calls `POST /api/session/login`, which re-checks the
  credentials on the server and sets an HttpOnly signed cookie (`lms_session`, 4 h). Every project/certificate API trusts **only that cookie**
  and re-reads the user document on each request, so deactivated students / demoted staff lose access immediately.
* Backend rules (not the UI): certificate download requires project `Accepted` + certificate `Valid` + ownership.
* Certificate code = student ID (document key), so duplicates are impossible; a student holds **one** certificate. The QR carries a separate
  192-bit random token, never personal data. Set `CERT_VERIFY_TOKEN_ONLY=true` to stop people enumerating certificates by typing student IDs.
* Revocation is instant (verify endpoint is never cached).

## API
Session: `POST /api/session/login|logout`, `GET /api/session/me`
Student: `GET /api/student/courses`, `POST /api/projects/upload-urls`, `POST /api/projects/submit`, `GET /api/student/projects`,
`GET /api/student/certificates[/id[/download|/qr]]`, `GET /api/student/notifications`, `PUT /api/student/notifications/{id}/read`
Public: `GET /api/certificate/verify/{token}` (+ `/download` if enabled)
Reviewer: `GET /api/admin/projects[/id]`, `PUT /api/admin/projects/{id}/accept|reject|resubmit`
Admin: `GET /api/admin/certificates`, `GET …/{id}/download`, `PUT …/{id}/revoke|reactivate`

## Known limitations
* Names/titles on the PDF must be Latin script (standard PDF fonts).
* One certificate per student (certificate code = student ID). To issue a second one the first must be removed from Firestore.
* Teachers can review every student's project (not limited to `assignedCourses`).
* Project notifications use a separate `student_notifications` collection; the existing global notifications page is unchanged.
* The logo file (`public/cloudinstitution_logo.png`) is small (75×80); supply a larger one for sharper print.
* Not exercised against real Firebase: tests use in-memory fakes that mimic Firestore's strict behaviours; signed-URL uploads need the CORS step above.

## Silent session (no second login)
The LMS login is client-side, so Projects & Certificates start their own signed session cookie automatically: if an API
returns 401 and the browser has an LMS login, `POST /api/session/resume` re-reads that user from Firestore and issues the
cookie. Nobody has to log in again. If `SESSION_SECRET` is not set, the signing key is derived from `FIREBASE_PRIVATE_KEY`.
To require a fresh password login instead, set `LMS_REQUIRE_SERVER_SESSION=true`.

## Assigned projects (per course)
Admin / teacher: **Projects → Assign projects** creates a project for a course (title, what to build, category, optional due date
and brief link; collection `project_tasks`). Students pick their course on **My Projects**, choose one of the projects assigned to
it, upload their work and submit. The title/category/course always come from the assignment. Admin accepts under **Submissions**,
which issues the certificate the student can then download. Deleting an assignment that already has submissions only hides it.

## No service-account credentials required
If `FIREBASE_PROJECT_ID` / `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY` are not set, the server uses the same public Firebase web config
(`NEXT_PUBLIC_FIREBASE_*`) the rest of the LMS already uses (`lib/server/web-backend.ts`). Project files are then uploaded by the browser
with the Storage SDK, so your Firestore and Storage **rules must allow** reads/writes for `projects`, `project_tasks`, `certificates`,
`certificate_tokens`, `student_notifications` and the Storage paths `project-submissions/**` and `project-tasks/**`. When the service-account
variables are set, they are used instead (stricter). `GET /api/session/health` shows which mode is active.

## When Cloud Storage can't be used
If the browser cannot reach Firebase Storage (bucket not set up, CORS, rules), uploads of up to 50 MB per file automatically fall back to
Firestore (`stored_files` + `file_chunks` collections, same virtual path). Submitting, reviewing and downloading work the same;
downloads are streamed by the server (`lib/server/stored-files.ts`). Files up to 500 MB (the normal limit) need Storage to be set up. Admin project files in this
mode are served from `/api/task-files`. Your Firestore rules must allow those two collections.

## Self-signup learners and paid courses

Outsiders can create an account at `/signup` and buy a course with Razorpay. Learner accounts live in the `learners` collection
(scrypt-hashed passwords, separate from `students`) and see only the courses they bought (`enrollments`). Prices come from
`lib/server/catalog.ts` — the server decides the amount, never the browser.

Environment variables:

| Variable | Purpose |
| --- | --- |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | Required for payments (without them "Buy now" says payments are not enabled) |
| `RAZORPAY_WEBHOOK_SECRET` | Optional but recommended: set the Razorpay webhook to `https://<site>/api/payments/webhook` (events `payment.captured`, `order.paid`) so a course is granted even if the buyer closes the tab right after paying |

If the server runs without service-account credentials, the Firestore rules must also allow `learners`, `orders`, `enrollments`, `payment_requests`, `course_prices`, `course_content_map`, `course_quizzes`, `learner_progress`, `consultations`, `employees`, `employee_attendance`, `employee_leaves`, `holidays`, `hr_companies`, `offer_letters`, `internships`, `vtu_internships`, `mou_agreements`, `hr_settings`, `internships`, `vtu_internships`, `hr_settings`, `job_settings`, `job_imports`, `student_resumes` and `mock_interviews` (plus write access to `jobs`, which the automatic job search fills).

### Paying through a Razorpay.me page (no API keys)

While `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` are not set, "Buy now" shows the course price and a link to the payment page
(`PAYMENT_LINK_URL`, default `https://razorpay.me/@cloudinsthireprivatelimited`). The learner pays, enters the payment ID or UTR from the
receipt and taps "I have paid". The request appears under **Admin → Enrollments → Payments waiting for confirmation**; after checking
it in the Razorpay dashboard an admin approves it, which unlocks the course. Nothing unlocks without that approval.

## Automatic job search

Admin → Jobs has an "Automatic job search" panel. It searches public job boards (Remotive and Arbeitnow need no key; Adzuna India needs `ADZUNA_APP_ID` and `ADZUNA_APP_KEY`, free at developer.adzuna.com — the best source for Bangalore jobs), keeps jobs whose title or skills match your course keywords (full stack, Python, AI, data analytics, cloud, Linux…) and that are in India, and writes them to the same `jobs` collection students read. Auto jobs close when they expire; manually posted jobs are never touched; a job an admin deletes is not re-imported.
- **Automatic refresh (no scheduler needed):** whenever a student or admin opens the jobs page and the last search is over 12 hours old (and "Search every day" is on), the search runs by itself via `/api/jobs/refresh`. Optionally, any free pinger or scheduler can also call `/api/cron/jobs-sync` with `Authorization: Bearer $CRON_SECRET` (set `CRON_SECRET` first).
- **On demand:** the "Find jobs now" button.

## ATS resume builder (student jobs)

When applying, a student can press "Build ATS resume for this job". The resume is tailored by plain keyword matching (no AI service, no cost): the job's skills are read from its title, requirements and description, the student's matching skills and most relevant projects are moved to the top, a role-specific summary line is added, and an ATS score with tips is shown. Skills the student does not have are never added; the job's other keywords appear as tick-boxes ("I have this"). The PDF is single-column plain text with standard headings, so applicant-tracking systems can read it, and "Use this resume" attaches it to the application. The student's details are saved in `student_resumes/{studentId}` (and in the browser), so the next application starts filled in. Allow client read/write on `student_resumes` in the Firestore rules, as for `job_applications`.

**Upload an existing resume:** in the apply form, once a student has chosen a PDF/DOCX resume, "Make an ATS version of my resume" reads it on the server (`/api/student/resume/parse`, using `unpdf` and `mammoth`; nothing is stored), fills the builder form from it, and the student checks the sections before building the tailored ATS PDF, which then replaces the upload. The builder also has its own upload button. Old `.doc` files and scanned (image-only) PDFs are refused with a clear message.

**Jobs on other websites:** jobs found by the automatic search (marked `auto`) show "Build ATS resume" and "Apply on <site>" instead of the in-app form. The builder downloads the tailored PDF and opens the job's own application page in a new tab, where the student uploads it. These applications happen on the other site, so they are not counted in the admin applicants list. Jobs you post by hand keep the in-app apply form.

**LinkedIn, Naukri and other portals:** these sites have no public job feed and forbid scraping, so the search reaches them through two job-search services that return their listings with a link to the original posting. Add either (or both) key to the server environment; a source without its key is skipped quietly.
- `JSEARCH_API_KEY` — JSearch on RapidAPI (rapidapi.com/letscrape-6bRBa3QguO5/api/jsearch): Google-for-Jobs results from LinkedIn, Naukri, Indeed, Glassdoor and more, with experience requirements. It has a small free plan (a few hundred searches a month), so the search uses at most 6 queries per run.
- `JOOBLE_API_KEY` — Jooble (jooble.org/api/about, free key): aggregates Naukri and many other portals.
Students apply by being sent to the posting on its own portal (the job's `portal` field records which one).

**Remote jobs:** besides jobs located in India, the search posts remote jobs that match the keywords when they are open to India or anywhere ("Remote", "Worldwide", "Anywhere", "APAC", "Asia"). Remote jobs tied to another country ("USA only", "Berlin (Remote)", "EMEA") are skipped, since students there couldn't take them. Turn this off with "Also post remote jobs" in Admin → Jobs → Settings.

## AI mock interviews (students)

Student portal → **Mock Interview**. The student picks a topic (Python, Python/Java Full Stack, Data Analytics, AI & ML, AWS, Azure, DevOps, Linux, Cloud Support, HR & Behavioural), a level and 3–10 questions. The AI interviewer (Claude, via the Anthropic API) asks one question at a time, scores each answer 0–10 with feedback and the key points of a strong answer, and ends with a report (overall score /100, strengths, improvements, topics to study). Students can type or dictate answers (Chrome) and have questions read aloud. Finished interviews are saved in `mock_interviews` and listed under "Your past interviews".
- **Set up:** add `ANTHROPIC_API_KEY` (console.anthropic.com) to the server environment. Until then the page tells students the interviewer isn't switched on. Optional: `MOCK_INTERVIEW_MODEL` (default `claude-sonnet-5-5`; a smaller model such as `claude-haiku-4-5-20251001` costs less).
- **Cost control:** students only, 3–10 questions per interview, answers capped at 3,000 characters, and a cap of 80 AI calls per student per hour. A 5-question interview makes 5 calls.
- Firestore rules: if the server runs without service-account credentials, allow `mock_interviews`.

## Internship offer letters

Admin → HR & Employees → **Internships**. Choose the company, enter the candidate's name and email, position, start date, duration (hours/days/weeks/months), location and **Paid** (with the monthly stipend) or **Unpaid**. An Internship ID such as `GL-INT-2026-001` (company prefix + year + running number) is given automatically and printed on the letter. The PDF follows the GenAI Labs internship letter format (logo and contact block, details of the offer, stamp and signatory, acceptance line) and is emailed to the candidate as an attachment, with the company email copied; each row can be downloaded, re-sent or deleted, and shows whether the email was sent.
- **Sending from another address:** set `MAIL_FROM=info@cloudinstitution.com` to show that address in "From". With Gmail it must first be added in the sending Gmail account under Settings → Accounts → "Send mail as" and verified (otherwise Gmail swaps it back to the login address). Replies already go to the issuer's address.
- **Email set-up:** uses the same settings as the rest of the site: `GMAIL_USER` + `GMAIL_APP_PASSWORD` (a Gmail app password), or `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD` (`SMTP_PORT`, `SMTP_SECURE` optional). SMTP settings take priority over Gmail ones when both are set. Without either the offer is still saved and the page says the email couldn't be sent.
- The letter uses each company's phone, email, website, address, signatory and stamp from Admin → HR → Edit companies. Firestore rules (if the server has no service-account credentials): allow `internships`.

## Users & Roles (admin)

Admin → **Users & Roles** (administrators only) creates staff logins and assigns a role. Accounts live in the `admin` collection (`roleId`) and use the normal login page.

| Role | roleId | Can open |
|---|---|---|
| Administrator | 1 | everything, incl. Users & Roles |
| Teacher | 2 | students, courses, schedule, assessments, programming, attendance, projects… |
| HR Manager | 3 | HR & Employees, Notifications |
| Placement Officer | 4 | Jobs, Company Questions, Students, Certificates, Notifications |
| Accounts / Counsellor | 5 | Enrollments (+ payment requests, course fees, consultations), Students, Notifications |

Access is enforced on the server (`requireSection`) as well as in the menu. Changing a role ends that user's current session, so the new role applies after they log in again. You can't delete or demote yourself, or remove the last administrator. Roles are defined in `lib/staff-roles.ts`.

**Per-page access:** when creating a user (or later via the **Pages** button on the user's row) tick exactly which pages they can open; the role only provides the starting selection. Changing a user's role resets their pages to the new role's default. Administrators always have every page. HR, Jobs, Enrollments (with payment requests, course fees, consultations) and Certificates are enforced on the server too; the other pages are limited in the menu and by the page guard in the admin layout.

**Login email:** creating a user emails them their login page, email, password, role and pages (untick "Email the login details" to skip). If the email can't be sent the account is still created and you're told why; use **Email login** on the user's row to resend. It uses the same `GMAIL_USER` + `GMAIL_APP_PASSWORD` (or SMTP) setup as the internship letters, and the link uses `NEXT_PUBLIC_SITE_URL` when set.

## VTU internship offer letters (admin → "VTU Internship" page, its own menu entry; HR Managers have it by default, and it can be granted separately in Users & Roles)

For students who join through the VTU Internship Portal. Enter the student (name, email, optional USN/college), program, weeks (default 15), offer date and coordinator; a one-page **Internship Offer Letter** in the Cloud Institution format is generated (with the HOD / Faculty authorization block to sign and seal) and emailed as a PDF. Each offer gets an ID like `CI-VTU-2026-001`.

**Custom email draft:** the tab has an editable subject + message. `{name}`, `{program}`, `{weeks}`, `{date}`, `{id}`, `{coordinator}` fill in per student. Edit it for one send, **Save as default** to keep it for future students, or **Reset to built-in**. The draft used is stored on each offer, so **Resend** repeats the same email; **Email** shows exactly what a student received. Stored in Firestore collections `vtu_internships` and `hr_settings` (allow both if you don't use service-account credentials). Uses the same email setup as the other letters.

**Role and scope of work follow the designation:** the program you choose sets the role on the letter and its scope-of-work bullets (`lib/vtu-scope.ts`: Full Stack with AI, Python/Java Full Stack, Data Analytics, AI & ML, AWS, Azure, DevOps, UI/UX, Web Development, Cyber Security; any other name gets a general scope).
**Intern signs online (compulsory), HOD sign optional:** the offer email carries a private link (`{sign_link}` in the draft; a draft without it gets the link added) to `/sign/vtu/<token>`. The intern reads the offer, draws a signature, types their name and accepts. It can be signed once; the signed PDF (signature, date and time in IST) is saved on the offer, mailed to the intern with a copy to info@cloudinstitution.com, and the VTU tab shows **Signed / Waiting**. **Sign link** copies the link for any offer (also older ones); **PDF** downloads the signed letter once signed. Only the link holder can open it; the page shows no email address.

**Upload a sheet (VTU tab):** choose an Excel (.xlsx/.xls) or CSV with **Name** and **Email** columns (USN and College optional; headings can be in any order — "Student Email ID", "Name of the Student" etc. are recognised). Review the list, untick anyone, then create and email all at once using the program, weeks, date, coordinator and email draft set in the form. Rows with a bad or repeated email, or no name, are skipped and listed; students who already have an offer for that program are unticked. A "Sample sheet" button downloads a template.

## Employee self check-in (attendance by location)

Employees mark their own attendance on their dashboard (Attendance tab → **Mark my attendance**). The browser shares their position; the server compares it with the company's office location:

- within the allowed distance → **Present**; further away → **Absent** (with the distance recorded).
- Tapping again later the same day from the office upgrades an "away" Absent to Present. A Present is never downgraded, and a day an admin has already recorded is not overwritten.
- If there's no location (permission blocked / no GPS) or the fix is too vague to tell, **nothing is recorded** and the employee is asked to retry.
- Sundays, listed holidays and approved-leave days are refused (no attendance needed), so they never turn into loss of pay.

Set the office once per company: **Admin → HR → Employees → Edit companies → "Office location for employee attendance"** (stand in the office and click "Use my current location", then Save; default allowed distance 150 m). Until it's set, employees can't check in. The admin Attendance tab shows who checked in themselves, when, and how far from the office. Days nobody marks are left blank (not Absent) — mark those from the admin Attendance tab.

Note: a browser location can be faked by a determined person; this is a practical check, not a guarantee.

## MOU for companies (admin → "MOU" page, its own menu entry; HR Managers have it by default)

Makes a Memorandum of Understanding for each company from your Word template (letterhead and layout unchanged) and emails it with a custom draft.

- **Template:** the built-in one is your *Memorandum_of_Understanding_MOU.docx*. The placeholders `[Company Name]`, `[Company Address]`, `[Name]`, `[Designation]`, `[Email]`, `[Phone]` and the date ("entered into on …", or `[Date]`) are replaced per company; a missing value becomes a blank line to write in. The "engaged in [software development / IT services / …]" bracket is filled from the optional Business column. Other `[terms]` (years, notice days…) are left for you to edit. To use a revised template, **Upload a different template (.docx)** — it must contain `[Company Name]` and be under 700 KB; **Use the built-in one** goes back.
- **Email draft:** editable subject + message; `{company}`, `{name}`, `{designation}`, `{address}`, `{date}`, `{id}`, `{org}`, `{signer}`, `{signer_title}` fill in per company. Edit it for one send, **Save as default**, or reset. The filled MOU (.docx) is attached. Each MOU keeps the draft it was sent with, so **Resend** repeats it.
- **Issued by & digital signature:** choose **Cloud Institution** or **GenAI Labs** at the top of the tab. Each has its own signer (name + designation, editable), email draft, template, letterhead, sender name and reply address. With "Digitally sign" on, the MOU carries the issuer's seal and a "Digitally signed by NAME, TITLE — date (MOU ID)" line; upload a PNG/JPG of the real signature (under 300 KB) to show it above that line, otherwise the name appears in a signature style. This is a visual signature, not a cryptographic e-sign certificate. GenAI Labs reuses the built-in wording with its name, address, contact and letterhead swapped in; upload its own template to change the text. Settings are in `hr_settings` (`mou_issuer[_genai-labs]`, etc.).
- **Excel / CSV upload:** columns **Company, Address, Designation, Name, Email** (Phone and Business optional; any order, several spellings; the heading row may sit under a title). Review, untick, then create and email all. Companies with no email still get their Word file (download it and send yourself).
- Stored in Firestore `mou_agreements` and `hr_settings`. Each MOU gets an ID like `CI-MOU-2026-001`. The email attachment is the Word file. Each MOU also has a **PDF** button; the PDF is drawn directly from the same text, letterhead, seal and signature (it uses standard PDF fonts, so spacing differs slightly from Word). **Download many MOUs at once** (above the list) takes a MOU date range (or Today / Last 7 days / This month), the search box, and a format (PDF, Word or both) and gives one zip, with a folder per date when it spans several dates (up to 150 MOUs for PDF, 300 for Word per zip).

## Verify an internship (public)
Anyone can confirm an internship at **`/verify/internship`** (type the ID) or directly at **`/verify/internship/<ID>`**, e.g. `/verify/internship/CI-INT-2026-001` or `/verify/internship/CI-VTU-2026-001` (offer-letter and VTU internship IDs; not case-sensitive). The page shows only public details: intern name, role/program, organisation, duration, period, status (Upcoming / Ongoing / Completed) and issue date. Email, USN, stipend and other private data are never returned. Unknown IDs show "Not found". In **HR → Internships** and **HR → VTU Internship**, the **Verify link** button copies the link for that row. API: `GET /api/verify/internship/{id}` (rate limited).

## Mock interview questions (admin)
**Admin → Mock Interview Questions** (`/admin/mock-questions`, also a grantable page in Users & Roles; teachers have it by default) holds scenario questions per interview topic and section, each with a model answer. Click **Add the 21 AWS scenario questions** to load the AWS scenario PDF (EC2 7, S3 7, VPC 7; safe to repeat). You can add, edit, turn off or delete questions, and set a level (Any / Fresher / Intermediate / Advanced).
When a topic has active questions, the student's AI mock interview asks them in random order (the first question needs no AI call), the student can choose a section under "Focus on" (e.g. EC2 / S3 / VPC), and the AI judges each answer against the model answer. An exact match is never needed: an answer that covers some of the key points, or says it correctly in the student's own words, earns partial credit, and after each answer the student sees the model answer (about 4-6 for one or two points, 7-8 for most, 9-10 for all or an equally valid approach). If a topic has fewer questions than the interview length, or none, the AI writes the rest as before. **Add questions from a PDF:** on the same page, **Upload a PDF** (text PDF, up to 3 MB). The AI (needs `ANTHROPIC_API_KEY`) lists the questions and answers it finds, grouped by the PDF's headings; the admin edits or unticks any, picks the topic and level, and clicks Import. Nothing is saved before that, and questions already in the topic are skipped. Stored in the `mock_questions` collection.

### Proctored mock interview (camera, microphone, screen sharing)
Before an AI mock interview starts, the student must turn on the **camera, microphone and screen sharing** (Entire Screen). The camera preview and a mic level bar are shown on the page; the student answers by typing or with "Speak your answer". **Nothing is recorded or uploaded.** If the student switches tab, minimises the browser, moves to another window/app, or stops the screen share/camera, the interview is **paused** (question hidden) and must be **resumed** (the camera and screen are asked for again). After 3 leaves it is closed and a new interview must be started. An interview that was closed by refreshing or closing the tab can also be resumed from the setup page (kept in the browser for 3 hours). The report shows how many times the student left, and it is stored with the interview (`integrity.leaves`).
Limits: a web page can't see what is in other tabs — it only learns that its own tab was hidden or lost focus, or that sharing stopped — and screen sharing isn't available in phone browsers (use Chrome or Edge on a laptop/desktop).
