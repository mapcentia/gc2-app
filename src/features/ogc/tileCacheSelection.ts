// The Tile Cache page's schema, table and grid, remembered per database for as long
// as the tab lives, so they are still chosen when the user comes back to the page.

export interface TileCacheSelection {
  schema: string | null;
  table: string | null;
  grid: string;
}

export const DEFAULT_SELECTION: TileCacheSelection = { schema: null, table: null, grid: 'g20' };

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const key = (database: string) => `gc2app:tilecache:${database}`;

/** The tab's session storage, or null where the browser blocks it. */
export function sessionStore(): Store | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** The remembered selection; anything missing, malformed or no longer a known grid falls back to the default. */
export function loadSelection(store: Store | null, database: string, grids: string[]): TileCacheSelection {
  if (!store || !database) return DEFAULT_SELECTION;
  let saved: unknown;
  try {
    saved = JSON.parse(store.getItem(key(database)) ?? 'null');
  } catch {
    return DEFAULT_SELECTION;
  }
  if (saved === null || typeof saved !== 'object') return DEFAULT_SELECTION;
  const { schema, table, grid } = saved as Record<string, unknown>;
  const keptSchema = typeof schema === 'string' && schema ? schema : null;
  return {
    schema: keptSchema,
    table: keptSchema && typeof table === 'string' && table ? table : null,
    grid: typeof grid === 'string' && grids.includes(grid) ? grid : DEFAULT_SELECTION.grid,
  };
}

export function saveSelection(store: Store | null, database: string, selection: TileCacheSelection): void {
  if (!store || !database) return;
  try {
    store.setItem(key(database), JSON.stringify(selection));
  } catch {
    // Storage full or blocked: the page works without remembering.
  }
}

/** A remembered name is shown until the list of existing names is known, then only if it is in it. */
export function stillThere(name: string | null, existing: string[] | undefined): string | null {
  if (name === null || existing === undefined) return name;
  return existing.includes(name) ? name : null;
}
