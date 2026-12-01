import type React from "react"
import Link from "next/link"
import { ArrowLeft, Zap } from "lucide-react"
import { PdfDownloadButton } from "@/components/pdf-download-button"

export function LegalPageLayout({
  title,
  lastUpdated,
  children,
}: {
  title: string
  lastUpdated?: string
  children: React.ReactNode
}) {
  return (
    <main className="min-h-svh bg-background print:bg-white print:text-black">
      <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur-sm print:hidden">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between px-4 py-3">
          <Link href="/" className="flex items-center gap-2 text-sm font-medium text-primary">
            <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Zap className="size-4" />
            </span>
            TalentStreams
          </Link>
          <div className="flex items-center gap-3">
            <PdfDownloadButton />
            <Link
              href="/"
              className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="size-4" />
              На главную
            </Link>
          </div>
        </div>
      </header>

      <article className="mx-auto w-full max-w-3xl px-4 py-12 md:py-16 print:max-w-none print:px-0 print:py-0">
        <h1 className="text-balance text-3xl font-semibold tracking-tight text-foreground print:text-black md:text-4xl">
          {title}
        </h1>
        {lastUpdated && (
          <p className="mt-2 text-sm text-muted-foreground print:text-black">Дата последней редакции: {lastUpdated}</p>
        )}

        <div className="prose-legal mt-10 space-y-6 text-[0.95rem] leading-relaxed text-card-foreground print:text-black">
          {children}
        </div>
      </article>
    </main>
  )
}

export function LegalSection({ heading, children }: { heading: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold tracking-tight text-foreground">{heading}</h2>
      {children}
    </section>
  )
}

export function LegalList({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  )
}
