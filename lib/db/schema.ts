import { pgTable, serial, integer, bigint, text, timestamp, date, unique, vector, index, boolean } from "drizzle-orm/pg-core"

export const streams = pgTable("streams", {
  id:          serial("id").primaryKey(),
  name:        text("name").notNull().unique(),
  type:        text("type").notNull().default(""),
  description: text("description").notNull().default(""),
  status:      text("status").notNull().default("Активный"),
})

export const candidateResumes = pgTable("candidateResumes", {
  id:          text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  candidateId: text("candidateId").notNull().references(() => candidates.id, { onDelete: "cascade" }),
  kind:        text("kind").notNull(), // "file" | "link"
  filename:    text("filename").notNull().default(""),
  url:         text("url").notNull(),
  createdAt:   timestamp("createdAt").defaultNow().notNull(),
})

export const companies = pgTable("companies", {
  id:   serial("id").primaryKey(),
  name: text("name").notNull().unique(),
})

export const employers = pgTable("employers", {
  token:               text("token").primaryKey().$defaultFn(() => crypto.randomUUID()),
  // No default on name/email/phone/primaryContact/industry/companySize/companyUrl — registerEmployer()
  // always validates and supplies a real value for all of these before the row is ever created, so
  // '' is never a reachable state for them. A default would just let a future bug silently insert
  // an empty value instead of Postgres loudly rejecting the missing column. telegram/linkedin keep
  // theirs below — '' there is a real state (employer picked a different contact method).
  name:                text("name").notNull(),
  companyId:           integer("companyId").references(() => companies.id, { onDelete: "set null" }),
  email:               text("email").notNull().unique(),
  phone:               text("phone").notNull().unique(),
  primaryContact:      text("primaryContact").notNull(),
  telegram:            text("telegram").notNull().default(""),
  linkedin:            text("linkedin").notNull().default(""),
  streams:             text("streams").array().notNull().default([]),
  status:              text("status").notNull().default("На проверке"),
  // "О компании" (TASK-66) — industry/companySize store the referenced industries/companySizes
  // row's name/label as plain text, not an FK id: same soft-reference convention already used for
  // streams (employers.streams / candidates.stream are names too, not stream ids) — a later rename
  // of a reference-list entry doesn't need to cascade into every employer row that used it.
  industry:            text("industry").notNull(),
  companySize:         text("companySize").notNull(),
  companyUrl:          text("companyUrl").notNull(),
  // Replaces the old singular `country` — filterCandidatesForEmployer() already unioned
  // `[employer.country, ...employer.additionalCountries]` into one set for the candidate geo
  // filter, so "primary country" was never functionally different from "additional countries",
  // just artificially capped at one value. additionalCountries itself is untouched: a genuinely
  // separate concept ("which candidate countries we'll consider"), not merged with this.
  countriesOfPresence: text("countriesOfPresence").array().notNull(),
  additionalCountries: text("additionalCountries").array().notNull().default([]),
  timestamp:           timestamp("timestamp").defaultNow().notNull(),
  // Telegram user id (SendPulse contact's telegram_id, numeric but stored as text — no
  // arithmetic done on it) — nullable, synced opportunistically from SendPulse whenever
  // /editor/employers checks connection status; null if never connected or no longer found.
  // Portability groundwork: this is what a future self-hosted bot would message directly via
  // the Telegram Bot API, independent of SendPulse (see lib/sendpulse.ts telegram functions).
  telegramId:          text("telegramId"),
})

// Справочник отраслей (TASK-66) — изначально копия type="Industry" стримов на момент задачи, но
// намеренно независимый список: расширяется отдельно от стримов (которые управляют рассылками/
// фильтрацией кандидатов, не имеют отношения к карточке "о компании" работодателя). Можно
// опционально завести вместе со стримом через чекбокс в /editor/streams (components/streams-table.tsx).
export const industries = pgTable("industries", {
  id:   bigint("id", { mode: "number" }).primaryKey().generatedByDefaultAsIdentity(),
  name: text("name").notNull().unique(),
})

// Справочник категорий размера компании (TASK-66) — bigint identity, не serial (см. industries
// выше): редактируемый в /editor/settings, чтобы дробить/схлопывать категории можно было без
// деплоя кода. rangeHint — подпись с диапазоном по штату ("до 50 человек в штате"), только для
// отображения в форме, не участвует ни в какой логике.
export const companySizes = pgTable("companySizes", {
  id:        bigint("id", { mode: "number" }).primaryKey().generatedByDefaultAsIdentity(),
  label:     text("label").notNull().unique(),
  rangeHint: text("rangeHint").notNull().default(""),
})

// Header row for a mailing-list "выпуск" (release) — one row per listId, shared by every
// mailingListEntries/mailingListRecipients row of that release.
export const mailingLists = pgTable("mailingLists", {
  id:        text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  streamId:  integer("streamId").references(() => streams.id, { onDelete: "set null" }),
  // timestamp, not date — mode: "string" (same reasoning as candidates.activeSince: avoids a
  // JS Date timezone round-trip shifting the day). Full date+time groundwork for a future
  // send-scheduling feature; the UI only picks a date today, time defaults to midnight.
  targetDate: timestamp("targetDate", { mode: "string" }).notNull(),
  // Names of the companies a narrowed release was sent to ("" = whole stream, the default) —
  // readability only (SendPulse campaign name suffix, editor UI badge), never the source of
  // truth for "was this release sent" (that's sentCampaignId below).
  recipientLabel: text("recipientLabel").notNull().default(""),
  // The real SendPulse campaign id, written once on the first successful send (publishMailingList()).
  // NULL = never sent. The only source of truth for "was this release sent" across the app —
  // replaces the old fragile convention of matching a `${stream} — ${date}` string against
  // SendPulse's campaign list, which could never actually guarantee it was THIS release.
  sentCampaignId: integer("sentCampaignId"),
})

// A "подборка" — a reusable content set, prepared ahead of time for a stream in /editor/selections
// (built independently of any release), then picked (not authored) when creating/editing a
// release. listId is null while sitting in the pool; attaching it to a release sets it, detaching
// clears it back to null (ON DELETE SET NULL — deleting a release returns its selections to the
// pool rather than destroying them, same as an explicit detach). A release can have at most one
// ATTACHED selection with no selectionEmployers rows (the default, shown to anyone without a
// personal override) and any number with ≥1 selectionEmployers row (personal, shown only to
// those employers, bypassing filterCandidatesForEmployer entirely — the manager hand-picked
// these candidates for these employers on purpose, no geo/exclusion second-guessing). A release
// legitimately has zero default selections if every subscriber got a personal one. Composition
// (candidates/employers) is only ever edited in /editor/selections, never from a release's own
// UI, attached or not — the release side is purely a picker.
export const selections = pgTable("selections", {
  id:         text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  // Which stream this подборка was prepared for — the only thing that still makes sense before
  // it's ever attached to a release (a release's own streamId isn't available yet at that point).
  streamId:   integer("streamId").notNull().references(() => streams.id, { onDelete: "cascade" }),
  listId:     text("listId").references(() => mailingLists.id, { onDelete: "set null" }),
  // The подборка's own date — set at creation (same "stream, then date, then build the list" flow
  // releases used to have), editable afterward, and independent of whichever release it later
  // gets attached to (that release has its own targetDate for the actual send). mode: "string",
  // same reasoning as mailingLists.targetDate/candidates.activeSince (avoids a JS Date timezone
  // round-trip shifting the day).
  targetDate: timestamp("targetDate", { mode: "string" }).notNull(),
  // Manager-facing label only (e.g. company names) — never the source of truth for default vs
  // personal, that's whether selectionEmployers has any rows for this selection.
  label:      text("label").notNull().default(""),
})

export const selectionEntries = pgTable("selectionEntries", {
  id:          text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  selectionId: text("selectionId").notNull().references(() => selections.id, { onDelete: "cascade" }),
  candidateId: text("candidateId").notNull().references(() => candidates.id, { onDelete: "cascade" }),
})

export const selectionEmployers = pgTable("selectionEmployers", {
  id:            text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  selectionId:   text("selectionId").notNull().references(() => selections.id, { onDelete: "cascade" }),
  employerToken: text("employerToken").notNull().references(() => employers.token, { onDelete: "cascade" }),
})

// Recipient override for a release — presence of any row for a listId means "narrowed to these
// employers", absence means the default "whole stream" send. Never written for ordinary releases.
export const mailingListRecipients = pgTable("mailingListRecipients", {
  id:            text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  listId:        text("listId").notNull().references(() => mailingLists.id, { onDelete: "cascade" }),
  employerToken: text("employerToken").notNull().references(() => employers.token, { onDelete: "cascade" }),
})

export const contactRequests = pgTable("contactRequests", {
  id:            text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  timestamp:     timestamp("timestamp").defaultNow().notNull(),
  listId:        text("listId").notNull().default(""),
  streamId:      integer("streamId").references(() => streams.id, { onDelete: "set null" }),
  candidateId:   text("candidateId").references(() => candidates.id, { onDelete: "set null" }),
  employerToken: text("employerToken").notNull().references(() => employers.token, { onDelete: "cascade" }),
  status:        text("status").notNull().default("Новый запрос"),
})

export const candidates = pgTable("candidates", {
  id:                    text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  name:                  text("name").notNull().default(""),
  title:                 text("title").notNull().default(""),
  // Nullable, unique — NULL means "not provided" (legacy rows only; registration always requires
  // an email). A plain UNIQUE constraint lets any number of rows have NULL (Postgres never treats
  // two NULLs as equal), which a '' sentinel default could not — the 2nd empty-string row would
  // collide. "" <-> null coercion happens at this module's boundary; external type stays string.
  email:                 text("email").unique(),
  // Same nullable+unique reasoning as email — phone is optional at registration, so many
  // candidates legitimately have none.
  phone:                 text("phone").unique(),
  stream:                text("stream").array().notNull().default([]),
  level:                 text("level").notNull().default(""),
  countryPrimary:        text("countryPrimary").notNull().default(""),
  countryDesired:        text("countryDesired").notNull().default(""),
  summary:               text("summary").notNull().default(""),
  excludedCompanies:     text("excludedCompanies").array().notNull().default([]),
  excludedStreams:       text("excludedStreams").array().notNull().default([]),
  status:                text("status").notNull().default("На проверке"),
  // Both optional, free text (like employers.telegram/linkedin) — unlike the employer form,
  // neither is required here: a candidate's preferred channel for talking to us doesn't gate
  // anything downstream the way an employer's does.
  telegram:              text("telegram").notNull().default(""),
  linkedin:              text("linkedin").notNull().default(""),
  // ISO "YYYY-MM-DD", no time component; null = not set (candidate always passes the availability filter).
  activeSince:           date("activeSince", { mode: "string" }),
  registrationTimestamp: timestamp("registrationTimestamp").defaultNow().notNull(),
  coverLetter:           text("coverLetter").notNull().default(""),
  // Эмбеддинг Gemini для поиска дублей (TASK-55) — nullable, считается по требованию из секции
  // «Поиск дублей кандидатов» на /editor/settings, никогда при create/update. 768 измерений
  // (gemini-embedding-001, outputDimensionality) — компромисс между точностью и размером строки.
  // embeddingSourceText — точная строка, которая была заэмбеддена, для дешёвой проверки
  // устаревания: пересчитывать эмбеддинг только если текущий текст отличается от сохранённого
  // (или эмбеддинга нет вовсе).
  embedding:             vector("embedding", { dimensions: 768 }),
  embeddingSourceText:   text("embeddingSourceText"),
  // Зарплатные ожидания — both optional, nullable integer, always USD (no currency column — not
  // needed while every amount is implicitly USD, shown with a fixed "$" prefix in the UI).
  // salaryFrom ("Ожидаемая зарплата") is collected on both the public registration form and the
  // editor form. salaryTo ("Комфортная зарплата") is editor-only — not on the public form.
  salaryFrom:            integer("salaryFrom"),
  salaryTo:              integer("salaryTo"),
  // No resumeUrl column — candidateResumes is the sole source of truth for a candidate's resume;
  // "current" is simply the newest row (see getResumeVersions()'s ORDER BY createdAt DESC).
})

// Generic key-value settings store — any future on/off toggle or small config value goes here
// instead of a dedicated table per setting. id is bigint identity, not serial/uuid: rows are
// never referenced from a URL or another table, an auto-incrementing number is enough.
export const settings = pgTable("settings", {
  id:    bigint("id", { mode: "number" }).primaryKey().generatedByDefaultAsIdentity(),
  name:  text("name").notNull().unique(),
  type:  text("type").notNull(), // "boolean" | "string" | "number" — informational, not enforced
  value: text("value").notNull(),
})

// One row per candidate-digest send (cron or manual, see app/actions.ts runCandidateDigest()) —
// history shown in /editor/settings. id is bigint identity, not uuid: never referenced from a URL.
export const candidateDigestRuns = pgTable("candidateDigestRuns", {
  id:                 bigint("id", { mode: "number" }).primaryKey().generatedByDefaultAsIdentity(),
  startedAt:          timestamp("startedAt").defaultNow().notNull(),
  triggeredBy:        text("triggeredBy").notNull(), // "cron" | "manual"
  candidatesTotal:    integer("candidatesTotal").notNull(),
  // Not "candidatesSent" — a SendPulse campaign gives no synchronous per-recipient delivery
  // confirmation, only that the contact was successfully added to the book and its digest_count
  // variable was set before the campaign was created.
  candidatesPrepared: integer("candidatesPrepared").notNull(),
  candidatesFailed:   integer("candidatesFailed").notNull(),
  campaignId:         integer("campaignId"), // null = campaign was never created (0 prepared, or an error)
})

// One row per (release, employer) the follow-up job (runReleaseFollowUps(), app/actions.ts) has
// ever evaluated — the de-dup record that stops a daily cron from re-messaging the same employer
// about the same release on every subsequent run. outcome records what was decided, not just
// whether something was sent: "skipped" (opened AND already submitted a request — no follow-up
// needed) is recorded same as "feedback"/"reminder", so a positive outcome is also remembered
// and never re-evaluated. unique(listId, employerToken): at most one verdict per pair, ever.
export const releaseFollowUps = pgTable("releaseFollowUps", {
  id:            bigint("id", { mode: "number" }).primaryKey().generatedByDefaultAsIdentity(),
  listId:        text("listId").notNull().references(() => mailingLists.id, { onDelete: "cascade" }),
  employerToken: text("employerToken").notNull().references(() => employers.token, { onDelete: "cascade" }),
  outcome:       text("outcome").notNull(), // "feedback" | "reminder" | "skipped"
  sentAt:        timestamp("sentAt").defaultNow().notNull(),
}, (t) => [unique().on(t.listId, t.employerToken)])

// One row per release-follow-up job run (cron or manual, see app/actions.ts runReleaseFollowUps())
// — history shown in /editor/settings, same pattern as candidateDigestRuns above.
export const releaseFollowUpRuns = pgTable("releaseFollowUpRuns", {
  id:               bigint("id", { mode: "number" }).primaryKey().generatedByDefaultAsIdentity(),
  startedAt:        timestamp("startedAt").defaultNow().notNull(),
  triggeredBy:      text("triggeredBy").notNull(), // "cron" | "manual"
  releasesChecked:  integer("releasesChecked").notNull(),
  employersEvaluated: integer("employersEvaluated").notNull(),
  feedbackSent:     integer("feedbackSent").notNull(),
  reminderSent:     integer("reminderSent").notNull(),
  failed:           integer("failed").notNull(),
})

// One row per real page view of a release by an employer (TASK-58) — own statistics alongside
// SendPulse's unreliable open-tracking pixel (see TASK-46: image-blocking gives opened=false even
// for a genuinely engaged recipient). Every view gets its own row, not a single upserted fact —
// count/history are free this way, and collapsing to a boolean fact later (COUNT(*) > 0) is always
// possible, the reverse isn't. id is bigint identity, not uuid, same reasoning as
// candidateDigestRuns/releaseFollowUpRuns above: never exposed in a public URL, nothing
// FK-references it. Unlike the rest of this schema (every other table is naturally bounded — one
// row per candidate/employer/resume-version/cron-run — so a sequential scan is fine), this is an
// open-ended event log that grows with every page view, so it gets indexes from the start.
export const releaseViews = pgTable("releaseViews", {
  id:            bigint("id", { mode: "number" }).primaryKey().generatedByDefaultAsIdentity(),
  listId:        text("listId").notNull().references(() => mailingLists.id, { onDelete: "cascade" }),
  employerToken: text("employerToken").notNull().references(() => employers.token, { onDelete: "cascade" }),
  viewedAt:      timestamp("viewedAt").defaultNow().notNull(),
  // Which channel the link was opened from — "email" | "tg" | "wa" | "unknown". Tagged at the
  // source: every place app/actions.ts builds a /list/[listId] link appends ?src=..., since we
  // control all of them (campaign body, Telegram bot button, follow-up transactional emails).
  // Not a Referer-header guess — mail clients mostly strip it, and it can't tell channels apart
  // reliably anyway. "wa" has no sender yet (WhatsApp isn't a release channel today) but is a
  // real future value, not speculative — reserved now so the column never needs a migration for
  // it. "unknown" covers untagged real visits: a link sent before this column existed, or any
  // future link-building path that forgets to tag.
  source:        text("source").notNull().default("unknown"),
}, (table) => [
  index("releaseViewsListIdEmployerTokenIdx").on(table.listId, table.employerToken),
  index("releaseViewsEmployerTokenIdx").on(table.employerToken),
])

// Основа биллинга работодателей (TASK-62) — каталог тарифов, admin-управляемый, как
// streams/companies: serial PK (не UUID — никогда не публикуется, не FK-цель, где нужна
// неугадываемость). isActive=false скрывает план из выбора для новых подписок, но не удаляет —
// у него могут быть уже действующие подписчики.
export const billingPlans = pgTable("billingPlans", {
  id:          serial("id").primaryKey(),
  name:        text("name").notNull().unique(),
  description: text("description").notNull().default(""),
  isActive:    boolean("isActive").notNull().default(true),
  createdAt:   timestamp("createdAt").defaultNow().notNull(),
})

// Цена одного плана в одной валюте — один план может стоить по-разному в разных странах
// (работодатели платят из нескольких стран Центральной Азии, каждая — свой платёжный шлюз и
// своя валюта). amount — целое число В ЦЕЛЫХ ЕДИНИЦАХ валюты, не в минорных: тарифы — круглые
// суммы, плавающая точка нигде в этой схеме для денег не используется и не нужна здесь тоже.
export const planPrices = pgTable("planPrices", {
  id:       serial("id").primaryKey(),
  planId:   integer("planId").notNull().references(() => billingPlans.id, { onDelete: "cascade" }),
  currency: text("currency").notNull(), // ISO 4217: "KZT" | "UZS" | "KGS" | "USD" ...
  amount:   integer("amount").notNull(),
}, (table) => [unique().on(table.planId, table.currency)])

// Подписка работодателя — настоящая сущность (как candidates/employers/mailingLists), UUID:
// providerSubscriptionId/providerCustomerId со временем будут приходить в колбэках/вебхуках
// платёжного провайдера, внутренний id должен быть неугадываемым по той же причине, что у
// остальных UUID-таблиц. provider — текст, не хардкод типов: не обязательно навсегда Freedom Pay.
export const employerSubscriptions = pgTable("employerSubscriptions", {
  id:                     text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  employerToken:          text("employerToken").notNull().references(() => employers.token, { onDelete: "cascade" }),
  planId:                 integer("planId").notNull().references(() => billingPlans.id),
  currency:               text("currency").notNull(), // зафиксирована на момент оформления подписки, из planPrices
  status:                 text("status").notNull().default("active"), // "active" | "past_due" | "canceled" | "trialing"
  currentPeriodStart:     timestamp("currentPeriodStart", { mode: "string" }).notNull(),
  currentPeriodEnd:       timestamp("currentPeriodEnd", { mode: "string" }).notNull(),
  provider:               text("provider").notNull(),
  providerCustomerId:     text("providerCustomerId"),
  providerSubscriptionId: text("providerSubscriptionId"),
  createdAt:              timestamp("createdAt").defaultNow().notNull(),
  canceledAt:             timestamp("canceledAt", { mode: "string" }),
})

// Платёж/попытка платежа — лог, но платёжный, с UUID (как contactRequests/candidateResumes):
// providerPaymentId будет приходить в вебхуке от провайдера и использоваться для сверки.
export const payments = pgTable("payments", {
  id:                     text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  employerSubscriptionId: text("employerSubscriptionId").notNull().references(() => employerSubscriptions.id, { onDelete: "cascade" }),
  amount:                 integer("amount").notNull(),
  currency:               text("currency").notNull(),
  status:                 text("status").notNull().default("pending"), // "pending" | "succeeded" | "failed" | "refunded"
  provider:               text("provider").notNull(),
  providerPaymentId:      text("providerPaymentId"),
  failureReason:          text("failureReason"),
  createdAt:              timestamp("createdAt").defaultNow().notNull(),
})

// MCP-сервер (TASK-64) — удалённый OAuth 2.1 (Authorization Code + PKCE) поверх /api/mcp, чтобы
// Claude Desktop/claude.ai могли подключиться как коннектор и править кандидатов. Три таблицы —
// клиент (Dynamic Client Registration), одноразовый код, выданные токены. id-поля здесь — САМИ
// секреты (а не просто ссылка на секрет где-то ещё), поэтому $defaultFn(crypto.randomUUID) — та
// же неугадываемость, что у остальных security-значимых text-PK в этой схеме.

// Публичный OAuth-клиент — без client secret: подлинность клиента при обмене кода на токен
// подтверждается PKCE (code_verifier), не статичным секретом — стандарт для MCP/native-клиентов.
export const mcpOauthClients = pgTable("mcpOauthClients", {
  clientId:     text("clientId").primaryKey().$defaultFn(() => crypto.randomUUID()),
  clientName:   text("clientName"),
  redirectUris: text("redirectUris").array().notNull(),
  createdAt:    timestamp("createdAt").defaultNow().notNull(),
})

// Одноразовый код авторизации — живёт несколько минут, удаляется при обмене на токены
// (redeemAuthorizationCode() в lib/mcp-oauth.ts), поэтому у таблицы нет флага "использован".
export const mcpOauthCodes = pgTable("mcpOauthCodes", {
  code:                text("code").primaryKey().$defaultFn(() => crypto.randomUUID()),
  clientId:            text("clientId").notNull().references(() => mcpOauthClients.clientId, { onDelete: "cascade" }),
  redirectUri:         text("redirectUri").notNull(),
  codeChallenge:       text("codeChallenge").notNull(),
  codeChallengeMethod: text("codeChallengeMethod").notNull(), // только "S256" — см. lib/mcp-oauth.ts
  expiresAt:           timestamp("expiresAt").notNull(),
  createdAt:           timestamp("createdAt").defaultNow().notNull(),
})

// Выданный доступ — короткоживущий accessToken + длинноживущий refreshToken (ротируется при
// каждом использовании). Отзыв всего разом — revokeAllTokens() (кнопка в /editor/settings).
export const mcpOauthTokens = pgTable("mcpOauthTokens", {
  accessToken:  text("accessToken").primaryKey().$defaultFn(() => crypto.randomUUID()),
  refreshToken: text("refreshToken").notNull().unique().$defaultFn(() => crypto.randomUUID()),
  clientId:     text("clientId").notNull().references(() => mcpOauthClients.clientId, { onDelete: "cascade" }),
  expiresAt:    timestamp("expiresAt").notNull(),
  createdAt:    timestamp("createdAt").defaultNow().notNull(),
})
