/**
 * Makes user input safe to interpolate into a PostgREST `.or()` / `ilike` filter:
 * drops the filter syntax characters (`,` `(` `)`), wildcards and backslashes.
 */
export function sanitizeSearch(value: string): string {
  return value.replace(/[,()%*\\]/g, ' ').replace(/\s+/g, ' ').trim()
}

/**
 * One PostgREST `.or()` filter per word, to chain on a query: every word must match one of
 * `columns`, so "handan algur" finds first_name Handan + last_name Algur.
 */
export function wordSearchFilters(value: string, columns: readonly string[]): string[] {
  return sanitizeSearch(value)
    .split(' ')
    .filter(Boolean)
    .map((w) => columns.map((c) => `${c}.ilike.%${w}%`).join(','))
}
