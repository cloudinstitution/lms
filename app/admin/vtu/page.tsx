"use client"

import VtuTab from "./vtu-tab"

/** VTU Internship: offer letters, the offer email (draft, send, resend), signing links and verification, on a page of their own. */
export default function VtuInternshipPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">VTU Internship</h1>
        <p className="text-sm text-muted-foreground">Create offer letters, edit and send the offer email, and track who has signed.</p>
      </div>
      <VtuTab />
    </div>
  )
}
