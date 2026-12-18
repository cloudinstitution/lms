"use client"

import MouTab from "./mou-tab"

/** MOU: create agreements (single, sheet upload, edit), issuer signature and seal, the email draft, PDF/Word and bulk download. */
export default function MouPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">MOU</h1>
        <p className="text-sm text-muted-foreground">Create MOUs, edit the email draft, send them, and download them by date.</p>
      </div>
      <MouTab />
    </div>
  )
}
