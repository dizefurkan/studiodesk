/** What a poll option means for attendance. "yes_female" / "yes_male": coming, and the option tells the gender */
export const OPTION_ROLES = ['yes', 'yes_female', 'yes_male', 'no', 'ignore'] as const
export type OptionRole = (typeof OPTION_ROLES)[number]
export type AttendanceRole = 'yes' | 'no' | 'ignore'

export const GENDERS = ['female', 'male'] as const
export type Gender = (typeof GENDERS)[number]

/** A student asked to fill a gap in a lesson: asked, coming, or can't come */
export const INVITATION_STATUSES = ['invited', 'coming', 'declined'] as const
export type InvitationStatus = (typeof INVITATION_STATUSES)[number]

const NO = /(gelemi|gelmi|gelmeyece|katılam|katılmı|katilam|katilmi|yokum|hayır|hayir|\bno\b|\bnot\b|can't|cannot|❌|👎|✖|🙁|☹|😞|😔|😢|😭|🚫|⛔)/iu
const FEMALE = /(kad[ıi]n|bayan|\bkız|\bkiz|\bfemale|\bwom[ae]n|follower|takip[çc]i|💃|👩)/iu
const MALE = /(erkek|\bbay\b|\bmale\b|\bm[ae]n\b|leader|lider|🕺|👨)/iu
const YES = /(gel|katıl|katil|varım|varim|orada|evet|\byes\b|coming|✅|👍|✔|🙋|🙂|😊|😀|😃|😄|🙌|👌)/iu

/**
 * Guess an option's role from its text: "Geliyorum" → yes, "Kadın" → yes_female, "Erkek 🕺" → yes_male,
 * "Gelemiyorum" → no, "Belki" → ignore. A "not coming" wording wins over a gender word.
 */
export function guessOptionRole(option: string): OptionRole {
  if (NO.test(option)) return 'no'
  if (FEMALE.test(option)) return 'yes_female'
  if (MALE.test(option)) return 'yes_male'
  if (YES.test(option)) return 'yes'
  return 'ignore'
}

export function guessOptionRoles(options: string[]): Record<string, OptionRole> {
  return Object.fromEntries(options.map((o) => [o, guessOptionRole(o)]))
}

const attendance = (role: OptionRole): AttendanceRole => (role === 'yes_female' || role === 'yes_male' ? 'yes' : role)

/** A vote's attendance: yes if any chosen option means coming, else no if any means not coming */
export function voteRole(selected: string[], roles: Record<string, OptionRole>): AttendanceRole | null {
  if (selected.length === 0) return null
  const chosen = selected.map((s) => attendance(roles[s] ?? guessOptionRole(s)))
  if (chosen.includes('yes')) return 'yes'
  if (chosen.includes('no')) return 'no'
  return 'ignore'
}

/** The gender a vote states through its option ("Kadın" / "Erkek"), if any */
export function voteGender(selected: string[], roles: Record<string, OptionRole>): Gender | null {
  for (const s of selected) {
    const role = roles[s] ?? guessOptionRole(s)
    if (role === 'yes_female') return 'female'
    if (role === 'yes_male') return 'male'
  }
  return null
}

/** Last 10 digits: matches students.phone_key whatever the country prefix */
export function phoneKey(digits: string | null | undefined): string | null {
  if (!digits) return null
  const d = digits.replace(/\D/g, '')
  return d.length >= 10 ? d.slice(-10) : null
}

export function parseStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
}

export function parseOptionRoles(value: unknown): Record<string, OptionRole> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const out: Record<string, OptionRole> = {}
  for (const [k, v] of Object.entries(value)) {
    if ((OPTION_ROLES as readonly unknown[]).includes(v)) out[k] = v as OptionRole
  }
  return out
}

// ---------------------------------------------------------------------------------------------
// The lesson a poll is about
// ---------------------------------------------------------------------------------------------

/** "YYYY-MM-DD" and "HH:MM" of an instant in an IANA time zone */
export function localDateTime(iso: string, timeZone?: string | null): { date: string; time: string } {
  const at = new Date(iso)
  try {
    const tz = timeZone || undefined
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(at)
    const time = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at)
    return { date, time }
  } catch {
    return { date: iso.slice(0, 10), time: iso.slice(11, 16) }
  }
}

/**
 * The day of the lesson a poll asks about: the class's next meeting on or after the day the poll
 * was sent, or the week after if that day's lesson had already ended. `dayOfWeek`: 0 = Sunday.
 */
export function pollLessonDate(sentAt: string, dayOfWeek: number, endTime: string, timeZone?: string | null): string {
  const { date, time } = localDateTime(sentAt, timeZone)
  const [y, m, d] = date.split('-').map(Number)
  const sentDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  let diff = (dayOfWeek - sentDay + 7) % 7
  if (diff === 0 && time >= endTime.slice(0, 5)) diff = 7
  const lesson = new Date(Date.UTC(y, m - 1, d + diff))
  return lesson.toISOString().slice(0, 10)
}

/** Two lessons ("HH:MM[:SS]" start/end) share some time. Back to back (19–20, 20–21) don't. */
export function lessonsOverlap(a: { start: string; end: string }, b: { start: string; end: string }) {
  return a.start.slice(0, 5) < b.end.slice(0, 5) && b.start.slice(0, 5) < a.end.slice(0, 5)
}

/** How a student is part of another lesson the same day */
export type SameDayKind = 'voted' | 'invited' | 'confirmed'
