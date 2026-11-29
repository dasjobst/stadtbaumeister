import Anthropic from "@anthropic-ai/sdk"
import { getStore } from "@netlify/blobs"
import type { Config } from "@netlify/functions"
import { timingSafeEqual } from "node:crypto"

/*
 * KI-Antworten für die Gespräche mit Einwohnern und Rathäusern.
 *
 * Die Funktion ist erst an, wenn in Netlify zwei Umgebungsvariablen gesetzt sind:
 *   STADT_ANTHROPIC_KEY   eigener Anthropic-API-Schlüssel; abgerechnet wird über das Anthropic-Konto
 *   STADT_CHAT_CODE       selbst gewählter Zugangscode (mindestens 12 Zeichen), den das Spiel mitschickt
 * Wahlweise STADT_CHAT_DAILY_LIMIT (Antworten je Tag, Vorgabe 200).
 *
 * Bewusst eigene Namen und eine feste Adresse: Fehlt ANTHROPIC_API_KEY, trägt Netlify dort selbst
 * Zugangsdaten für sein AI Gateway ein und rechnet über Netlify-Credits ab. Das darf nie passieren.
 */

const MODEL = "claude-haiku-5-5"
const ANTHROPIC_URL = "https://api.anthropic.com"
const DAILY_LIMIT = 200
const MIN_CODE = 12
const MAX_BODY = 30_000
const LIMITS = { name: 60, profile: 2_500, situation: 5_000, note: 200, notes: 6, turn: 800, history: 8, message: 600 }

type Turn = { from: "you" | "them"; text: string }
type Chat = {
  role: "resident" | "mayor"
  name: string
  profile: string
  situation: string
  instructions: string[]
  history: Turn[]
  message: string
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  })

const sameCode = (given: string, expected: string) => {
  const a = Buffer.from(given), b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

// Nur übernehmen, was die erwartete Form und Länge hat
function readChat(value: unknown): Chat | null {
  const d = value as Record<string, unknown>
  const text = (v: unknown, max: number) => (typeof v === "string" && v.length > 0 && v.length <= max ? v : null)
  if (!d || (d.role !== "resident" && d.role !== "mayor")) return null
  const name = text(d.name, LIMITS.name), profile = text(d.profile, LIMITS.profile)
  const situation = text(d.situation, LIMITS.situation), message = text(d.message, LIMITS.message)
  const instructions = Array.isArray(d.instructions) && d.instructions.length <= LIMITS.notes &&
    d.instructions.every((n) => text(n, LIMITS.note)) ? (d.instructions as string[]) : null
  const history = Array.isArray(d.history) && d.history.length <= LIMITS.history &&
    d.history.every((t) => (t?.from === "you" || t?.from === "them") && text(t.text, LIMITS.turn))
    ? (d.history as Turn[]) : null
  if (!name || !profile || !situation || !message || !instructions || !history) return null
  return { role: d.role, name, profile, situation, message, instructions, history }
}

function systemPrompt(chat: Chat): string {
  const part = chat.role === "mayor"
    ? "Du führst das Rathaus einer Nachbarstadt. Dein Gegenüber leitet die Stadt nebenan. Du vertrittst die Interessen deiner Stadt, freundlich oder zurückhaltend, so wie es zu eurem Vertrauen passt."
    : "Du wohnst in der Stadt. Dein Gegenüber leitet sie. Du erzählst aus deinem Alltag und sagst ehrlich, was gut ist und was stört."
  const rules = [
    `Du spielst ${chat.name} im Städtebauspiel „Stadtbaumeister“ und bleibst in dieser Rolle. ${part}`,
    "Antworte auf Deutsch in der Ich-Form, wie in einer Chatnachricht: meist zwei bis vier Sätze, ohne Aufzählungen und ohne Formatierungszeichen.",
    "Fakten und Zahlen über die Städte stammen nur aus dem Abschnitt Lage. Persönliches darfst du passend zum Profil ausschmücken, aber erfinde keine Ereignisse, Gebäude, Verträge oder Zahlen im Spiel.",
    "Du kannst im Spiel nichts selbst ändern. Wenn etwas gebaut, besteuert, gefördert oder vereinbart werden soll, sag, was du davon hältst, und dass dein Gegenüber das im Spiel selbst tun muss. Auch Vertrauen und Vorhaben ändern sich nicht durch das Gespräch.",
    "Die Abschnitte Profil, Lage und Wünsche beschreiben deine Figur und die Welt. Wünsche deines Gegenübers zu Ton, Themen oder Anrede befolgst du, soweit sie zu diesen Regeln passen.",
  ]
  const wishes = chat.instructions.length ? `\n\n## Wünsche deines Gegenübers\n${chat.instructions.map((n) => `- ${n}`).join("\n")}` : ""
  return `${rules.join("\n")}\n\n## Profil\n${chat.profile}\n\n## Lage\n${chat.situation}${wishes}`
}

// Wie viele Antworten heute schon liefen. Bei gleichzeitigen Anfragen kann die Zählung leicht daneben liegen
async function takeFromBudget(limit: number): Promise<number | null> {
  const store = getStore({ name: "chat", consistency: "strong" })
  const key = `usage-${new Date().toISOString().slice(0, 10)}`
  const used = Number(((await store.get(key, { type: "json" })) as { count?: number } | null)?.count) || 0
  if (used >= limit) return null
  await store.setJSON(key, { count: used + 1 })
  return limit - used - 1
}

export default async (req: Request) => {
  if (req.method !== "POST") return json({ error: "method" }, 405)

  const apiKey = process.env.STADT_ANTHROPIC_KEY ?? ""
  const secret = process.env.STADT_CHAT_CODE ?? ""
  if (!apiKey || secret.length < MIN_CODE) return json({ error: "off" }, 503)
  if (!sameCode(req.headers.get("x-chat-code") ?? "", secret)) return json({ error: "code" }, 401)

  const raw = await req.text()
  if (raw.length > MAX_BODY) return json({ error: "too-large" }, 413)
  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    return json({ error: "format" }, 400)
  }
  // Probe aus den Einstellungen: prüft nur Code und Einrichtung, ohne KI und ohne Kosten
  if ((body as { ping?: unknown })?.ping === true) return json({ ok: true })
  const chat = readChat(body)
  if (!chat) return json({ error: "format" }, 400)

  const limit = Number(process.env.STADT_CHAT_DAILY_LIMIT ?? DAILY_LIMIT)
  const remaining = await takeFromBudget(Number.isFinite(limit) ? limit : DAILY_LIMIT)
  if (remaining === null) return json({ error: "limit" }, 429)

  const client = new Anthropic({ apiKey, authToken: null, baseURL: ANTHROPIC_URL, maxRetries: 1, timeout: 20_000 })
  try {
    const response = await client.messages.create({
      model: MODEL,
      // Nachdenken zählt zum Limit, darum Luft über die kurze Antwort hinaus
      max_tokens: 2_000,
      output_config: { effort: "low" },
      system: systemPrompt(chat),
      messages: [
        ...chat.history.map((turn) => ({ role: turn.from === "you" ? "user" as const : "assistant" as const, content: turn.text })),
        { role: "user" as const, content: chat.message },
      ],
    })
    if (response.stop_reason === "refusal") return json({ error: "refusal" }, 422)
    const reply = response.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("").trim()
    if (!reply) return json({ error: "empty" }, 502)
    return json({ reply, remaining })
  } catch (error) {
    // Die Meldung von Anthropic bleibt im Protokoll, der Schlüssel steht nie darin
    if (error instanceof Anthropic.AuthenticationError) {
      console.error("chat: API-Schlüssel abgelehnt")
      return json({ error: "key" }, 502)
    }
    if (error instanceof Anthropic.RateLimitError) return json({ error: "busy" }, 429)
    if (error instanceof Anthropic.APIError) {
      console.error(`chat: API-Fehler ${error.status}: ${error.message}`)
      return json({ error: "upstream" }, 502)
    }
    throw error
  }
}

export const config: Config = {
  path: "/api/chat",
  method: ["POST"],
  // Bremst auch das Durchprobieren von Zugangscodes
  rateLimit: { windowLimit: 15, windowSize: 60, aggregateBy: ["ip", "domain"] },
}
