import "server-only"
import { eq } from "drizzle-orm"
import { db } from "./index"
import { employers, companies } from "./schema"
import type { Candidate } from "./candidates"

export type EmployerStatus = "На проверке" | "Подтверждён" | "Отклонён"

export type Employer = {
  token: string
  name: string
  /** Resolved company name (joined from companies.name) — "" only if companyId is somehow
   * null (shouldn't happen post-migration; every employer gets a real company or the
   * "Не определено" placeholder, see lib/db/companies.ts). */
  company: string
  companyId: number | null
  email: string
  phone: string
  primaryContact: string
  telegram: string
  linkedin: string
  streams: string[]
  status: EmployerStatus
  industry: string
  companySize: string
  companyUrl: string
  /** Countries the company itself is present in (TASK-66) — replaces the old singular `country`;
   * unioned with additionalCountries for the candidate geo filter, see filterCandidatesForEmployer(). */
  countriesOfPresence: string[]
  /** Separate concept from countriesOfPresence: candidate origin countries this employer will
   * also consider, not where the company itself operates. */
  additionalCountries: string[]
  timestamp: string
  /** Telegram user id (SendPulse contact's telegram_id) — null if never connected, or no
   * longer found on SendPulse's side. Synced opportunistically, see setEmployerTelegramId(). */
  telegramId: string | null
}

/** Trimmed-down employer shape for recipient pickers/displays (release create/edit/view modals) —
 * just enough to show and identify an employer, without leaking the full Employer record to the
 * client bundle. */
export type EmployerPickOption = { token: string; name: string; email: string; company: string }

function toEmployer(row: { employers: typeof employers.$inferSelect; companies: { id: number; name: string } | null }): Employer {
  const e = row.employers
  return {
    token: e.token,
    name: e.name,
    company: row.companies?.name ?? "",
    companyId: e.companyId,
    email: e.email,
    phone: e.phone,
    primaryContact: e.primaryContact,
    telegram: e.telegram,
    linkedin: e.linkedin,
    streams: e.streams,
    status: e.status as EmployerStatus,
    industry: e.industry,
    companySize: e.companySize,
    companyUrl: e.companyUrl,
    countriesOfPresence: e.countriesOfPresence,
    additionalCountries: e.additionalCountries,
    timestamp: e.timestamp.toISOString(),
    telegramId: e.telegramId,
  }
}

function employersWithCompany() {
  return db.select().from(employers).leftJoin(companies, eq(employers.companyId, companies.id))
}

/** Fetch all employers. */
export async function getEmployers(): Promise<Employer[]> {
  try {
    const rows = await employersWithCompany()
    return rows.map(toEmployer)
  } catch {
    return []
  }
}

/** Find a single employer by their token. Returns undefined if not found. */
export async function getEmployerByToken(token: string): Promise<Employer | undefined> {
  if (!token) return undefined
  const rows = await employersWithCompany().where(eq(employers.token, token)).limit(1)
  return rows[0] ? toEmployer(rows[0]) : undefined
}

/** Employers subscribed to a given stream. Currently unused, kept for parity with the pre-migration API. */
export async function getEmployersByStream(stream: string): Promise<Employer[]> {
  const all = await getEmployers()
  return all.filter((e) => e.streams.some((s) => s.toLowerCase() === stream.toLowerCase()))
}

/** Substring match against name/company/email/phone — in-memory over getEmployers(), same
 * approach as getEmployersByStream() above: employer volume here is small enough (dozens, not
 * thousands) that this doesn't need searchCandidates()'s SQL-level pagination. Used by the MCP
 * get_employer_telegram_link tool to resolve a free-text name to a token. */
export async function searchEmployers(query: string): Promise<Employer[]> {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const all = await getEmployers()
  return all.filter((e) => `${e.name} ${e.company} ${e.email} ${e.phone}`.toLowerCase().includes(q))
}

/**
 * Confirmed employers subscribed to a given stream — mirrors getCandidatesForStream()
 * (lib/sheets.ts, TASK-27): filters an already-loaded array instead of querying per stream,
 * so a page listing all streams does one fetch instead of one per stream.
 */
export function confirmedEmployersForStream(employers: Employer[], stream: { name: string }): Employer[] {
  const name = stream.name.trim().toLowerCase()
  if (!name) return []
  return employers.filter(
    (e) => e.status === "Подтверждён" && e.streams.some((s) => s.trim().toLowerCase() === name),
  )
}

/**
 * Filter candidates for a specific employer, removing those who have excluded
 * the employer's company or industry from their preferences.
 */
export function filterCandidatesForEmployer(candidates: Candidate[], employer: Employer): Candidate[] {
  const companyLower = employer.company.trim().toLowerCase()
  const industryLower = employer.streams.map((s) => s.trim().toLowerCase())

  // "Любая" in additionalCountries means employer accepts all countries → skip geo filter
  const anyCountry = employer.additionalCountries.some(
    (c) => c.trim().toLowerCase() === "любая",
  )
  const employerCountries = anyCountry
    ? null
    : new Set(
        [...employer.countriesOfPresence, ...employer.additionalCountries]
          .map((c) => c.trim().toLowerCase())
          .filter(Boolean),
      )

  return candidates.filter((c) => {
    if (companyLower && c.excludedCompanies.some((ec) => ec.toLowerCase() === companyLower)) {
      return false
    }
    if (industryLower.length && c.excludedStreams.some((ei) => industryLower.includes(ei.toLowerCase()))) {
      return false
    }
    if (employerCountries !== null) {
      const primary = c.countryPrimary.trim().toLowerCase()
      const desired = c.countryDesired.trim().toLowerCase()
      if (!primary && !desired) return false
      if (!(primary && employerCountries.has(primary)) && !(desired && employerCountries.has(desired))) {
        return false
      }
    }
    return true
  })
}

/** Create a new employer row. `token`/`timestamp` are optional — pass them only to preserve
 * original values during a one-off backfill; normal registrations omit them and get generated ones. */
export async function createEmployer(data: {
  token?: string
  name: string
  companyId: number
  email: string
  phone: string
  primaryContact: string
  telegram: string
  linkedin: string
  streams: string[]
  status: EmployerStatus
  industry: string
  companySize: string
  companyUrl: string
  countriesOfPresence: string[]
  additionalCountries: string[]
  timestamp?: Date
}): Promise<void> {
  await db.insert(employers).values(data)
}

/** Update specific editable fields (including status) of an employer by token. */
export async function updateEmployerFields(
  token: string,
  data: Partial<{
    name: string
    companyId: number | null
    email: string
    phone: string
    primaryContact: string
    telegram: string
    linkedin: string
    streams: string[]
    status: EmployerStatus
    industry: string
    companySize: string
    companyUrl: string
    countriesOfPresence: string[]
    additionalCountries: string[]
    telegramId: string | null
  }>,
): Promise<void> {
  await db.update(employers).set(data).where(eq(employers.token, token))
}

/** Permanently delete an employer. */
export async function deleteEmployer(token: string): Promise<void> {
  await db.delete(employers).where(eq(employers.token, token))
}
