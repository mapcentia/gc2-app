// The field names of the layer being styled, handed to the style editor's inputs
// through context so the lists of classes, styles and labels need not pass them on.
import { createContext, useContext, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ColumnInfo } from '@mapcentia/gc2-sdk';
import { getAdminClient } from '../../baas/adminClient';
import { labelFieldNames, numericFieldNames } from './fieldNames';

export interface LayerFields {
  /** Integer and decimal columns. */
  numeric: string[];
  /** Every column but the geometry. */
  label: string[];
}

const NONE: LayerFields = { numeric: [], label: [] };

/** Empty outside a style editor, and when the columns could not be read: the inputs then act as plain text boxes. */
export const LayerFieldsContext = createContext<LayerFields>(NONE);

export const useLayerFields = () => useContext(LayerFieldsContext);

/** The fields of one relation. Shares the cache entry of the table detail page. */
export function useLayerFieldsQuery(schema: string | undefined, table: string | undefined): LayerFields {
  const { data } = useQuery({
    queryKey: ['table-detail', schema, table] as const,
    queryFn: async () => await getAdminClient().provisioning.tables.getTable(schema!, table!),
    enabled: !!schema && !!table,
    staleTime: 30_000,
  });
  const columns = (data as { columns?: ColumnInfo[] } | undefined)?.columns;
  return useMemo(
    () => (columns ? { numeric: numericFieldNames(columns), label: labelFieldNames(columns) } : NONE),
    [columns],
  );
}
