import "server-only"
import { desc, eq } from "drizzle-orm"
import { db } from "./index"
import { contactRequests, employers, companies, streams } from "./schema"

export type ContactRequestStatus =
  | "Новый запрос"
  | "Кандидату написали"
  | "Кандидат не отвечает"
  | "Связаться с Аленой"
  | "Кандидату интересно"
  | "Кандидату не интересно"
  | "Контакты переданы"
  | "Взяли в работу"
  | "Завершён"

export type ContactRequest = {
  id: string
  timestamp: string
  listId: string
  stream: string
  candidateId: string
  employerToken: string
  employerName: string
  company: string
  employerEmail: string
  status: ContactRequestStatus
}

export async function appendContactRequest(data: {
  listId: string
  streamId: number | null
  candidateId: string
  employerToken: string
}): Promise<void> {
  await db.insert(contactRequests).values({
    listId: data.listId,
    streamId: data.streamId,
    candidateId: data.candidateId || null,
    employerToken: data.employerToken,
  })
}

export async function getContactRequests(): Promise<ContactRequest[]> {
  const rows = await db
    .select({
      id: contactRequests.id,
      timestamp: contactRequests.timestamp,
      listId: contactRequests.listId,
      candidateId: contactRequests.candidateId,
      employerToken: contactRequests.employerToken,
      status: contactRequests.status,
      streamName: streams.name,
      employerName: employers.name,
      employerCompany: companies.name,
      employerEmail: employers.email,
    })
    .from(contactRequests)
    .innerJoin(employers, eq(contactRequests.employerToken, employers.token))
    .leftJoin(companies, eq(employers.companyId, companies.id))
    .leftJoin(streams, eq(contactRequests.streamId, streams.id))
    .orderBy(desc(contactRequests.timestamp))

  return rows.map((r) => ({
    id: r.id,
    timestamp: r.timestamp.toISOString(),
    listId: r.listId,
    stream: r.streamName ?? "",
    candidateId: r.candidateId ?? "",
    employerToken: r.employerToken,
    employerName: r.employerName,
    company: r.employerCompany ?? "",
    employerEmail: r.employerEmail,
    status: r.status as ContactRequestStatus,
  }))
}

/** Single contact request by id — used by setContactRequestStatus() (app/actions.ts, TASK-69)
 * to resolve employerToken/candidateId/stream right after a status change, without
 * re-reading the whole table via getContactRequests(). */
export async function getContactRequestById(id: string): Promise<ContactRequest | null> {
  const rows = await db
    .select({
      id: contactRequests.id,
      timestamp: contactRequests.timestamp,
      listId: contactRequests.listId,
      candidateId: contactRequests.candidateId,
      employerToken: contactRequests.employerToken,
      status: contactRequests.status,
      streamName: streams.name,
      employerName: employers.name,
      employerCompany: companies.name,
      employerEmail: employers.email,
    })
    .from(contactRequests)
    .innerJoin(employers, eq(contactRequests.employerToken, employers.token))
    .leftJoin(companies, eq(employers.companyId, companies.id))
    .leftJoin(streams, eq(contactRequests.streamId, streams.id))
    .where(eq(contactRequests.id, id))
    .limit(1)

  const r = rows[0]
  if (!r) return null
  return {
    id: r.id,
    timestamp: r.timestamp.toISOString(),
    listId: r.listId,
    stream: r.streamName ?? "",
    candidateId: r.candidateId ?? "",
    employerToken: r.employerToken,
    employerName: r.employerName,
    company: r.employerCompany ?? "",
    employerEmail: r.employerEmail,
    status: r.status as ContactRequestStatus,
  }
}

export async function updateContactRequestStatus(id: string, status: ContactRequestStatus): Promise<void> {
  await db.update(contactRequests).set({ status }).where(eq(contactRequests.id, id))
}

/** Reassigns every contact request from droppedId to survivorId (candidate merge, TASK-55) —
 * candidateId is nullable, not unique, so a plain reassignment can't collide. Idempotent — no
 * droppedId rows left is a no-op. */
export async function reassignContactRequestsToSurvivor(droppedId: string, survivorId: string): Promise<void> {
  await db.update(contactRequests).set({ candidateId: survivorId }).where(eq(contactRequests.candidateId, droppedId))
}

/** Every employer who submitted at least one contact request tied to this exact release —
 * used by runReleaseFollowUps() (app/actions.ts) to tell "opened but never requested" (gets the
 * feedback follow-up) from "opened and already engaged" (gets neither). Scoped to `listId`, not
 * the employer's requests in general — a request from a different, earlier release doesn't
 * count as engagement with this one. */
export async function getEmployerTokensWithRequestForList(listId: string): Promise<Set<string>> {
  const rows = await db.select({ employerToken: contactRequests.employerToken }).from(contactRequests).where(eq(contactRequests.listId, listId))
  return new Set(rows.map((r) => r.employerToken))
}
