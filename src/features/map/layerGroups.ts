// The layer tree of the map page: layers gathered under the group from their
// metadata (Meta > group), as in the old admin GUI.

/** What the tree shows about a layer besides its table name. */
export interface LayerInfo {
  title: string | null;
  group: string | null;
  geomType: string | null;
}

const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** Title, group and geometry type from a relation's metadata; null where missing or blank. */
export function layerInfoOf(relation: Record<string, unknown> | undefined): LayerInfo {
  return { title: text(relation?.title), group: text(relation?.group), geomType: text(relation?._geom_type) };
}

export interface LayerGroup<T> {
  /** null for the layers that have no group. */
  name: string | null;
  layers: T[];
}

/**
 * Named groups alphabetically in the UI language (Danish puts Æ, Ø, Å last),
 * then the layers without a group. Layers keep
 * the order they come in (the caller has sorted them by sort_id).
 */
export function groupLayers<T>(layers: T[], infoOf: (layer: T) => LayerInfo, locale?: string): LayerGroup<T>[] {
  const byName = new Map<string | null, T[]>();
  for (const layer of layers) {
    const name = infoOf(layer).group;
    const members = byName.get(name);
    if (members) members.push(layer);
    else byName.set(name, [layer]);
  }
  const named = [...byName.keys()]
    .filter((n): n is string => n !== null)
    .sort((a, b) => a.localeCompare(b, locale, { sensitivity: 'base' }));
  const groups: LayerGroup<T>[] = named.map((name) => ({ name, layers: byName.get(name)! }));
  const ungrouped = byName.get(null);
  if (ungrouped) groups.push({ name: null, layers: ungrouped });
  return groups;
}

/**
 * Whether a group is unfolded. What the user chose wins; until they choose, a
 * group is unfolded when it is the only one or holds a layer that is switched on.
 */
export function groupIsOpen(chosen: boolean | undefined, onlyGroup: boolean, hasActiveLayer: boolean): boolean {
  return chosen ?? (onlyGroup || hasActiveLayer);
}
