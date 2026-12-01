import Link from "next/link"

export function PdConsentLinks() {
  return (
    <>
      {" "}
      <Link href="/privacy-policy" target="_blank" className="underline hover:text-foreground">
        Политика обработки ПД
      </Link>
      {" · "}
      <Link href="/pd-consent" target="_blank" className="underline hover:text-foreground">
        Согласие на обработку ПД
      </Link>
    </>
  )
}
