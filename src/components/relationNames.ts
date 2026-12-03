/**
 * Every relation of a schema, by name: tables, views, materialized views and
 * foreign tables. Two sources are joined because neither is complete alone:
 * the table list leaves foreign tables out, and the metadata is keyed
 * "schema.relation" across schemas.
 */
export function relationNames(
  schema: string | null | undefined,
  tableList: { name: string }[] | undefined,
  metadata: { relations?: unknown } | undefined,
): string[] {
  if (!schema) return [];
  const names = new Set((tableList ?? []).map((t) => t.name));
  const relations = metadata?.relations;
  if (relations && typeof relations === 'object' && !Array.isArray(relations)) {
    const prefix = `${schema}.`;
    for (const key of Object.keys(relations)) {
      if (key.startsWith(prefix)) names.add(key.slice(prefix.length));
    }
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}
