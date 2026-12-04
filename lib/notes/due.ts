const pad = (n: number) => String(n).padStart(2, '0')

export const timeOf = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`

/** Reminder time when none is chosen: 18:00, or the next full hour once that has passed today */
export function defaultReminderTime(date: Date) {
  const now = new Date()
  if (date.toDateString() !== now.toDateString() || now.getHours() < 18) return '18:00'
  return now.getHours() >= 23 ? '23:59' : `${pad(now.getHours() + 1)}:00`
}
