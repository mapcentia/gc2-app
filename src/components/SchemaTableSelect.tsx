import { Select, Space } from 'antd';
import { useTranslation } from 'react-i18next';
import { useSchemaNames, useTableSummary } from '../hooks/useSchemaNames';
import { useMetaQuery } from '../hooks/useMetaQuery';
import { relationNames } from './relationNames';

interface Props {
  schema: string | null;
  table: string | null;
  onSchemaChange: (s: string) => void;
  onTableChange: (t: string) => void;
}

/**
 * Pick a schema and one of its relations: tables, views, materialized views and
 * foreign tables alike. (Database stats, used here before, only cover relations
 * that take up storage, which left views out.)
 */
export default function SchemaTableSelect({ schema, table, onSchemaChange, onTableChange }: Props) {
  const { t } = useTranslation();
  const { data: schemaNames = [], isLoading: schemasLoading } = useSchemaNames();
  const { data: tableList, isLoading: tablesLoading } = useTableSummary(schema);
  const { data: metadata, isLoading: metaLoading } = useMetaQuery(schema ?? '', !!schema);

  const schemas = schemaNames.map((s) => s.name).sort();
  const tables = relationNames(schema, tableList, metadata);

  return (
    <Space>
      <Select
        placeholder={t('components.schemaPlaceholder')}
        value={schema}
        onChange={(v) => { onSchemaChange(v); onTableChange(''); }}
        options={schemas.map((s) => ({ label: s, value: s }))}
        style={{ width: 200 }}
        loading={schemasLoading}
        allowClear
      />
      <Select
        placeholder={t('components.tablePlaceholder')}
        value={table || undefined}
        onChange={onTableChange}
        options={tables.map((name) => ({ label: name, value: name }))}
        style={{ width: 200 }}
        disabled={!schema}
        loading={tablesLoading || metaLoading}
        allowClear
      />
    </Space>
  );
}
