"use client"

import { Download } from "lucide-react"

export function PdfDownloadButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground print:hidden"
    >
      <Download className="size-4" />
      Скачать PDF
    </button>
  )
}
