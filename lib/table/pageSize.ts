/**
 * Rows per page of a server-paginated list. The choice is remembered per list in a cookie
 * (not localStorage) so the server renders the right number of rows on the first load.
 */
export const PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const
export const DEFAULT_PAGE_SIZE = 10

export const pageSizeCookie = (list: string) => `page_size_${list}`

export function parsePageSize(value: string | undefined): number {
  const size = Number(value)
  return (PAGE_SIZE_OPTIONS as readonly number[]).includes(size) ? size : DEFAULT_PAGE_SIZE
}

/** Browser only: keeps the choice for a year */
export function savePageSize(list: string, size: number) {
  document.cookie = `${pageSizeCookie(list)}=${size}; path=/; max-age=31536000; samesite=lax`
}
