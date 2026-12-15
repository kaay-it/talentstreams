"use client"

import { useState, useEffect, useRef } from "react"
import { createPortal } from "react-dom"
import { X, Check, Paperclip, Loader2 } from "lucide-react"
import { registerCandidate } from "@/app/actions"
import { useLocale } from "@/components/language-provider"
import { candidateFormDict } from "@/lib/i18n/candidate-form"
import { PdConsentLinks } from "@/components/pd-consent-links"

const inputCls =
  "w-full rounded-lg border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"

function Field({
  label,
  required,
  full,
  children,
}: {
  label: string
  required?: boolean
  full?: boolean
  children: React.ReactNode
}) {
  return (
    <div className={`space-y-1.5 ${full ? "col-span-2" : ""}`}>
      <label className="block text-sm font-medium text-card-foreground">
        {label}
        {required && <span className="ml-1 text-primary">*</span>}
      </label>
      {children}
    </div>
  )
}

export function CandidateRegistrationModal() {
  const { locale } = useLocale()
  const t = candidateFormDict[locale]

  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "error">("idle")
  const [errorMsg, setErrorMsg] = useState("")

  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [phone, setPhone] = useState("")
  const [telegram, setTelegram] = useState("")
  const [linkedin, setLinkedin] = useState("")
  const [salaryFrom, setSalaryFrom] = useState("")
  const [resumeMode, setResumeMode] = useState<"file" | "url">("file")
  const [resumeFile, setResumeFile] = useState<File | null>(null)
  const [resumeUrl, setResumeUrl] = useState("")
  const [coverLetter, setCoverLetter] = useState("")
  const [consent, setConsent] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const nameRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    document.body.style.overflow = "hidden"
    nameRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose()
    }
    document.addEventListener("keydown", onKey)
    return () => {
      document.body.style.overflow = ""
      document.removeEventListener("keydown", onKey)
    }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  function handleClose() {
    setOpen(false)
    setStatus("idle")
    setErrorMsg("")
    setName("")
    setEmail("")
    setPhone("")
    setTelegram("")
    setLinkedin("")
    setSalaryFrom("")
    setResumeMode("file")
    setResumeFile(null)
    setResumeUrl("")
    setCoverLetter("")
    setConsent(false)
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null
    setResumeFile(file)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setStatus("submitting")
    setErrorMsg("")
    try {
      let uploadedUrl = resumeUrl
      let uploadedFilename: string | undefined
      if (resumeMode === "file" && resumeFile) {
        const fd = new FormData()
        fd.append("file", resumeFile)
        const res = await fetch("/api/upload", { method: "POST", body: fd })
        const json = await res.json() as { url?: string; error?: string }
        if (!res.ok || !json.url) throw new Error(json.error ?? t.errors.uploadFailed)
        uploadedUrl = json.url
        uploadedFilename = resumeFile.name
      }
      const result = await registerCandidate({
        name,
        email,
        phone,
        telegram,
        linkedin,
        salaryFrom: salaryFrom.trim() ? Number(salaryFrom.trim()) : null,
        resumeUrl: uploadedUrl,
        resumeFilename: uploadedFilename,
        coverLetter,
      })
      if (result.ok) {
        setStatus("success")
      } else {
        setStatus("error")
        setErrorMsg(result.error)
      }
    } catch (err) {
      setStatus("error")
      setErrorMsg(err instanceof Error ? err.message : t.errors.submitFailed)
    }
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center rounded-full border px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
      >
        {t.triggerButton}
      </button>

      {open && createPortal(
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={handleClose} aria-hidden="true" />
          <div className="flex min-h-full items-center justify-center p-4">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="candidate-modal-title"
              className="relative w-full max-w-2xl rounded-2xl border bg-card shadow-xl"
            >
              <div className="flex items-center justify-between border-b px-6 py-4">
                <h2 id="candidate-modal-title" className="text-base font-semibold text-card-foreground">
                  {t.modalTitle}
                </h2>
                <button
                  onClick={handleClose}
                  className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  aria-label={t.close}
                >
                  <X className="size-4" />
                </button>
              </div>

              {status === "success" ? (
                <div className="flex flex-col items-center px-6 py-12 text-center">
                  <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Check className="size-6" />
                  </span>
                  <h3 className="mt-4 text-lg font-semibold text-card-foreground">{t.success.title}</h3>
                  <p className="mt-2 text-sm text-muted-foreground">{t.success.text}</p>
                  <button
                    onClick={handleClose}
                    className="mt-6 rounded-lg bg-primary px-6 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
                  >
                    {t.success.close}
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-5 px-6 py-5">
                  <div className="grid grid-cols-2 gap-x-4 gap-y-5">
                    <Field label={t.fields.name.label} required>
                      <input
                        ref={nameRef}
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder={t.fields.name.placeholder}
                        className={inputCls}
                      />
                    </Field>

                    <Field label={t.fields.email.label} required>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className={inputCls}
                      />
                    </Field>

                    <Field label={t.fields.phone.label} required>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+_ ___ ___ ____"
                        className={inputCls}
                      />
                    </Field>

                    <Field label={t.fields.telegram.label}>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 select-none text-sm text-muted-foreground">
                          @
                        </span>
                        <input
                          type="text"
                          value={telegram}
                          onChange={(e) => setTelegram(e.target.value.replace(/^@+/, ""))}
                          placeholder={t.fields.telegram.placeholder}
                          className={`${inputCls} pl-7`}
                        />
                      </div>
                    </Field>

                    <Field label={t.fields.linkedin.label}>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 select-none text-sm text-muted-foreground">
                          in/
                        </span>
                        <input
                          type="text"
                          value={linkedin}
                          onChange={(e) => setLinkedin(e.target.value.replace(/^(https?:\/\/)?(www\.)?linkedin\.com\/in\/?/, ""))}
                          placeholder={t.fields.linkedin.placeholder}
                          className={`${inputCls} pl-9`}
                        />
                      </div>
                    </Field>

                    <Field label={t.fields.salaryFrom.label}>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 select-none text-sm text-muted-foreground">
                          $
                        </span>
                        <input
                          type="number"
                          min="0"
                          value={salaryFrom}
                          onChange={(e) => setSalaryFrom(e.target.value)}
                          placeholder={t.fields.salaryFrom.placeholder}
                          className={`${inputCls} pl-7`}
                        />
                      </div>
                    </Field>

                    <Field label={t.fields.resume.label} full>
                      <div className="space-y-2">
                        <div className="flex rounded-lg border p-0.5 text-sm">
                          <button
                            type="button"
                            onClick={() => { setResumeMode("file"); setResumeUrl("") }}
                            className={`flex-1 rounded-md py-1.5 text-center transition-colors ${resumeMode === "file" ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:text-foreground"}`}
                          >
                            {t.fields.resume.uploadTab}
                          </button>
                          <button
                            type="button"
                            onClick={() => { setResumeMode("url"); setResumeFile(null); if (fileInputRef.current) fileInputRef.current.value = "" }}
                            className={`flex-1 rounded-md py-1.5 text-center transition-colors ${resumeMode === "url" ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:text-foreground"}`}
                          >
                            {t.fields.resume.linkTab}
                          </button>
                        </div>

                        {resumeMode === "file" ? (
                          <>
                            <label className={`flex cursor-pointer items-center gap-2.5 rounded-lg border bg-background px-3 py-2 text-sm transition-colors hover:bg-muted ${status === "submitting" ? "pointer-events-none opacity-60" : ""}`}>
                              {status === "submitting" && resumeFile ? (
                                <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />
                              ) : (
                                <Paperclip className="size-4 shrink-0 text-muted-foreground" />
                              )}
                              <span className={`min-w-0 truncate ${resumeFile ? "text-foreground" : "text-muted-foreground"}`}>
                                {resumeFile ? resumeFile.name : t.fields.resume.filePlaceholder}
                              </span>
                              {resumeFile && status !== "submitting" && (
                                <Check className="ml-auto size-4 shrink-0 text-emerald-500" />
                              )}
                              <input
                                ref={fileInputRef}
                                type="file"
                                accept=".pdf,.doc,.docx,.rtf,.odt"
                                onChange={handleFileChange}
                                className="sr-only"
                              />
                            </label>
                          </>
                        ) : (
                          <input
                            type="url"
                            value={resumeUrl}
                            onChange={(e) => setResumeUrl(e.target.value)}
                            placeholder={t.fields.resume.urlPlaceholder}
                            className={inputCls}
                          />
                        )}
                      </div>
                    </Field>

                    <Field label={t.fields.coverLetter.label} full>
                      <textarea
                        value={coverLetter}
                        onChange={(e) => setCoverLetter(e.target.value)}
                        placeholder={t.fields.coverLetter.placeholder}
                        rows={4}
                        className={`${inputCls} resize-none`}
                      />
                    </Field>
                  </div>

                  <label className="flex cursor-pointer select-none items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(e) => setConsent(e.target.checked)}
                      className="mt-0.5 size-4 shrink-0 accent-primary"
                    />
                    <span className="text-sm leading-snug text-muted-foreground">
                      {t.consent}
                      <PdConsentLinks />
                    </span>
                  </label>

                  {status === "error" && (
                    <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                      {errorMsg}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={status === "submitting" || !consent}
                    className="w-full rounded-lg bg-primary py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {status === "submitting" ? t.submitting : t.submit}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}
