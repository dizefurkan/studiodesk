import type { LeadSource } from './constants'

/**
 * Turns a pasted list into lead rows (client-safe, no I/O).
 *
 * Two shapes are understood:
 *  - A table (CSV / semicolon / tab separated) whose first line names the columns, e.g. copied
 *    from Excel or Google Sheets: "Ad;Soyad;Telefon;Kaynak;Not".
 *  - Free lines, one person per line, as people write them in their phone's notes:
 *    "Ayşe Yılmaz 0532 123 45 67 insta, salsa soruyor" → name, phone, source, note.
 */

export interface ParsedLead {
  firstName: string
  lastName: string | null
  phone: string | null
  email: string | null
  instagram: string | null
  source: LeadSource | null
  notes: string | null
  /** The original line, shown in the preview */
  raw: string
}

const SOURCE_WORDS: [RegExp, LeadSource][] = [
  [/\b(instagram|insta|ig)\b/i, 'instagram'],
  [/\b(whatsapp|wp|wa|whatsap)\b/i, 'whatsapp'],
  [/\b(meta|facebook|fb|reklam|ads?)\b/i, 'meta_ads'],
  [/\bgoogle\b/i, 'google'],
  [/\b(web|site|website|form)\b/i, 'website'],
  [/\b(tavsiye|referans|arkada[şs]ı|referral)\b/i, 'referral'],
  [/\b(geldi|walk-?in|kap[ıi]dan)\b/i, 'walk_in'],
  [/\b(arad[ıi]|telefon|phone)\b/i, 'phone'],
]

const HEADER_ALIASES: Record<string, keyof Omit<ParsedLead, 'raw'> | 'name'> = {
  ad: 'firstName',
  isim: 'firstName',
  'first name': 'firstName',
  firstname: 'firstName',
  soyad: 'lastName',
  soyadı: 'lastName',
  soyadi: 'lastName',
  'last name': 'lastName',
  lastname: 'lastName',
  'ad soyad': 'name',
  'adı soyadı': 'name',
  'ad-soyad': 'name',
  name: 'name',
  'full name': 'name',
  telefon: 'phone',
  tel: 'phone',
  cep: 'phone',
  gsm: 'phone',
  phone: 'phone',
  'e-posta': 'email',
  eposta: 'email',
  email: 'email',
  'e-mail': 'email',
  mail: 'email',
  instagram: 'instagram',
  insta: 'instagram',
  kaynak: 'source',
  source: 'source',
  not: 'notes',
  notlar: 'notes',
  açıklama: 'notes',
  note: 'notes',
  notes: 'notes',
}

// A phone number: optional +, then 10–15 digits with spaces, dots, dashes or brackets between
const PHONE_RE = /(\+?\(?\d[\d\s().-]{8,18}\d)/
const EMAIL_RE = /[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+/
const HANDLE_RE = /(?:^|\s)@([A-Za-z0-9._]{2,30})\b/

export function detectSource(text: string): LeadSource | null {
  for (const [re, source] of SOURCE_WORDS) if (re.test(text)) return source
  return null
}

function splitName(name: string): { firstName: string; lastName: string | null } {
  const words = name.replace(/[,;:|–-]+$/g, '').trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return { firstName: '', lastName: null }
  if (words.length === 1) return { firstName: words[0], lastName: null }
  // "Ayşe Nur Yılmaz": the last word is the surname
  return { firstName: words.slice(0, -1).join(' '), lastName: words[words.length - 1] }
}

function delimiterOf(line: string): string | null {
  for (const d of ['\t', ';', ',']) if (line.split(d).length >= 2) return d
  return null
}

function splitRow(line: string, delimiter: string): string[] {
  // Quotes as Excel writes them: "a;b" stays one cell, "" is a quote
  const out: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === delimiter) {
      out.push(cell.trim())
      cell = ''
    } else cell += ch
  }
  out.push(cell.trim())
  return out
}

function parseTable(lines: string[], delimiter: string): ParsedLead[] | null {
  const header = splitRow(lines[0], delimiter).map((h) => h.toLocaleLowerCase('tr').trim())
  const columns = header.map((h) => HEADER_ALIASES[h])
  if (!columns.some((c) => c === 'firstName' || c === 'name')) return null

  return lines.slice(1).flatMap((line) => {
    const cells = splitRow(line, delimiter)
    const row: Partial<Record<string, string>> = {}
    columns.forEach((c, i) => {
      if (c && cells[i]) row[c] = cells[i]
    })
    let { firstName, lastName } = { firstName: row.firstName ?? '', lastName: row.lastName ?? null }
    if (row.name && !row.firstName) ({ firstName, lastName } = splitName(row.name))
    if (!firstName.trim()) return []
    return [
      {
        firstName: firstName.trim(),
        lastName: lastName?.trim() || null,
        phone: row.phone?.trim() || null,
        email: row.email?.trim() || null,
        instagram: row.instagram?.replace(/^@+/, '').trim() || null,
        source: row.source ? detectSource(row.source) : null,
        notes: row.notes?.trim() || null,
        raw: line,
      },
    ]
  })
}

function parseFreeLine(line: string): ParsedLead | null {
  let rest = line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim()
  if (!rest) return null

  const email = rest.match(EMAIL_RE)?.[0] ?? null
  if (email) rest = rest.replace(email, ' ')
  const handle = rest.match(HANDLE_RE)?.[1] ?? null
  if (handle) rest = rest.replace(`@${handle}`, ' ')

  let name = rest
  let notes = ''
  let phone: string | null = null
  const phoneMatch = rest.match(PHONE_RE)
  if (phoneMatch && phoneMatch[1].replace(/\D/g, '').length >= 10) {
    phone = phoneMatch[1].trim()
    const at = rest.indexOf(phoneMatch[1])
    name = rest.slice(0, at)
    notes = rest.slice(at + phoneMatch[1].length)
    // "0532 … Ayşe Yılmaz": the name came after the number
    if (!name.trim()) {
      const words = notes.replace(/^[\s,;:–-]+/, '').split(/[,;:–-]/)[0]
      name = words
      notes = notes.replace(words, '')
    }
  } else {
    // No phone: the name is up to the first separator, the rest is the note
    const sep = rest.search(/[,;:–-]/)
    if (sep > 0) {
      name = rest.slice(0, sep)
      notes = rest.slice(sep + 1)
    }
  }

  // The name is the leading capitalised words (at most three): "Zeynep Kaya tango" → "Zeynep Kaya".
  // All lower case ("ayşe yılmaz salsa") → the first two words.
  const nameWords = name.trim().split(/\s+/).filter(Boolean)
  let take = 0
  while (take < nameWords.length && take < 3 && /^\p{Lu}/u.test(nameWords[take])) take++
  if (take === 0) take = Math.min(2, nameWords.length)
  if (take < nameWords.length) {
    notes = `${nameWords.slice(take).join(' ')} ${notes}`
    name = nameWords.slice(0, take).join(' ')
  }
  const { firstName, lastName } = splitName(name)
  if (!firstName) return null
  notes = notes.replace(/^[\s,;:–-]+/, '').replace(/\s+/g, ' ').trim()

  return {
    firstName,
    lastName,
    phone,
    email,
    instagram: handle,
    source: detectSource(line),
    notes: notes || null,
    raw: line.trim(),
  }
}

export function parseLeadList(text: string): ParsedLead[] {
  const lines = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  if (lines.length === 0) return []

  const delimiter = delimiterOf(lines[0])
  if (delimiter && lines.length > 1) {
    const table = parseTable(lines, delimiter)
    if (table) return table
  }
  return lines.map(parseFreeLine).filter((r): r is ParsedLead => !!r)
}
