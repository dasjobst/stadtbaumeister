import { getStore } from "@netlify/blobs"
import type { Config } from "@netlify/functions"

/*
 * Online-Spielstand für Stadtbaumeister.
 * Wer den Stadt-Code kennt, darf die Stadt lesen und weiterbauen. Der Code selbst
 * wird nie gespeichert – nur sein SHA-256 dient als Blob-Schlüssel.
 *
 * Jeder Stand hat eine Nummer `rev`. Geschrieben wird nur, wenn der Client auf dem
 * neuesten Stand aufbaut. Sonst antwortet die Funktion mit 409 und dem aktuellen Stand,
 * damit nie unbemerkt die Arbeit eines anderen Geräts überschrieben wird.
 *
 * Das bedingte Schreiben allein reicht dafür nicht: Bei fast gleichzeitigen Anfragen
 * lässt Netlify Blobs manchmal beide durch. Dann tragen zwei Stände dieselbe Nummer.
 * Darum zählt zusätzlich die Kennung `writeId` des Basisstands, und `earlier` hält die
 * Kennungen der Vorgänger fest. So erkennt das unterlegene Gerät, dass sein Stand fehlt.
 */

type City = { rev: number; savedAt: string; writeId: string; save: string; earlier?: string[] }

const HISTORY = 200

const MAX_SAVE = 200_000
const CODE_RE = /^[A-HJ-NP-Z2-9]{24}$/
const WRITE_ID_RE = /^[A-Za-z0-9-]{8,64}$/
// Felder je Format-Version des Spielstands
const TILE_ARRAYS: Record<number, string[]> = {
  1: ["terrain", "type", "level", "burning", "variant"],
  2: ["terrain", "type", "level", "burning", "variant", "part", "style", "work"],
  3: ["terrain", "type", "level", "burning", "variant", "part", "style", "work", "tube"],
  4: ["terrain", "type", "level", "burning", "variant", "part", "style", "work", "tube"],
  5: ["terrain", "type", "level", "burning", "variant", "part", "style", "work", "tube"],
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  })

// Nur nehmen, was wirklich wie ein Spielstand aussieht
function isSave(value: unknown): value is string {
  if (typeof value !== "string" || value.length > MAX_SAVE) return false
  try {
    const d = JSON.parse(value)
    const arrays = TILE_ARRAYS[d?.version]
    return Array.isArray(arrays) && arrays.every((k) => typeof d[k] === "string" && /^[0-9,*]+$/.test(d[k]))
  } catch {
    return false
  }
}

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("")
}

export default async (req: Request) => {
  if (req.method !== "GET" && req.method !== "PUT") return json({ error: "method" }, 405)

  const auth = req.headers.get("authorization") ?? ""
  const code = auth.startsWith("Bearer ") ? auth.slice(7).trim() : ""
  if (!CODE_RE.test(code)) return json({ error: "code" }, 401)

  const store = getStore({ name: "cities", consistency: "strong" })
  const key = await sha256Hex(code)

  if (req.method === "GET") {
    const city = (await store.get(key, { type: "json" })) as City | null
    if (!city) return json({ error: "none" }, 404)
    const query = new URL(req.url).searchParams
    const base = query.get("base")
    const unchanged = Number(query.get("rev")) === city.rev && (!base || base === city.writeId)
    return unchanged ? json({ rev: city.rev, unchanged: true }) : json(city)
  }

  const raw = await req.text()
  if (raw.length > MAX_SAVE * 1.5) return json({ error: "too-large" }, 413)

  // baseId fehlt bei Seiten, die noch mit der früheren Fassung geöffnet sind
  let baseRev: number, baseId: string | undefined, writeId: string, save: string
  try {
    const body = JSON.parse(raw)
    if (!Number.isInteger(body.baseRev) || body.baseRev < 0) throw new Error("baseRev")
    if (typeof body.writeId !== "string" || !WRITE_ID_RE.test(body.writeId)) throw new Error("writeId")
    if (body.baseId != null && (typeof body.baseId !== "string" || !WRITE_ID_RE.test(body.baseId))) throw new Error("baseId")
    baseId = body.baseId ?? undefined
    if (!isSave(body.save)) throw new Error("save")
    ;({ baseRev, writeId, save } = body)
  } catch {
    return json({ error: "format" }, 400)
  }

  const current = await store.getWithMetadata(key, { type: "json" })
  const city = current ? (current.data as City) : null

  if (!city && baseRev !== 0) return json({ error: "none" }, 404)
  if (city && (city.rev !== baseRev || (baseId && city.writeId !== baseId))) {
    return json({ error: "conflict", ...city }, 409)
  }

  const earlier = city ? [...(city.earlier ?? []), city.writeId].slice(-HISTORY) : []
  const next: City = { rev: baseRev + 1, savedAt: new Date().toISOString(), writeId, save, earlier }
  // Ohne Versionskennung ließe sich nicht absichern, dass niemand dazwischenkommt:
  // Die Bibliothek würde dann stillschweigend ohne Bedingung schreiben.
  if (current && !current.etag) return json({ error: "no-etag" }, 503)
  // Bedingtes Schreiben: Kommt gleichzeitig ein anderes Gerät dazwischen, schlägt es fehl
  const result = await store.setJSON(key, next, current ? { onlyIfMatch: current.etag! } : { onlyIfNew: true })
  if (!result.modified) {
    const winner = (await store.get(key, { type: "json" })) as City
    return json({ error: "conflict", ...winner }, 409)
  }
  return json({ rev: next.rev, savedAt: next.savedAt })
}

export const config: Config = {
  path: "/api/city",
  method: ["GET", "PUT"],
  rateLimit: { windowLimit: 90, windowSize: 60, aggregateBy: ["ip", "domain"] },
}
