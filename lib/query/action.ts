/**
 * Turns a server action result ({ data } or { error }) into a query result: the data, or a
 * thrown error with the action's (already translated) message.
 */
export async function unwrap<T>(promise: Promise<{ data?: T | null; error?: string | null }>): Promise<T> {
  const res = await promise
  if (res.error) throw new Error(res.error)
  return res.data as T
}
