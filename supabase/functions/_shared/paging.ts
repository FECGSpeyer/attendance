// Paging helpers for PostgREST reads in Edge Functions. Pure (no imports),
// tested in archived.test.ts.

export type PageResult<T> = { data: T[] | null; error: unknown };

/// `.in()` over many UUIDs makes the PostgREST URL too long.
export const ID_CHUNK = 100;
/// PostgREST returns at most max_rows (1000) rows per request without an error.
export const PAGE_SIZE = 1000;

export function chunk<T>(list: T[], size = ID_CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/// Reads every page of [page] (with a stable .order()) until one comes back
/// empty, whatever the server's max_rows is.
export async function allPages<T>(
  page: (from: number, to: number) => PromiseLike<PageResult<T>>,
  maxRows = 50_000,
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const res = await page(rows.length, rows.length + PAGE_SIZE - 1);
    // An offset past the last row (PGRST103) is the end of the data, too.
    if ((res.error as { code?: string } | null)?.code === 'PGRST103') return rows;
    if (res.error) throw res.error;
    const data = res.data ?? [];
    if (!data.length) return rows;
    rows.push(...data);
    if (rows.length >= maxRows) throw new Error('too many rows');
  }
}
