import { useTranslation } from 'react-i18next';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { Tabs, Spin, Alert, Button, Descriptions, Tag } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { queryClient } from '../../data/queryClient';
import { getAdminClient } from '../../baas/adminClient';
import DataEditor from './DataEditor';
import ColumnEditor from './ColumnEditor';
import ConstraintManager from './ConstraintManager';
import IndexManager from './IndexManager';
import PrivilegeManager from './PrivilegeManager';
import WorkflowManager from './WorkflowManager';
import { tableWorkflowState } from './workflowRoles';
import ViewManager from './ViewManager';
import { getView, viewKey } from './views';

type RelationType = 'TABLE' | 'VIEW' | 'MATERIALIZED VIEW' | 'FOREIGN TABLE';

const RELATION_TYPE_META: Record<RelationType, { label: string; color: string }> = {
  // i18n-ignore
  'TABLE': { label: 'TABLE', color: 'blue' },
  // i18n-ignore
  'VIEW': { label: 'VIEW', color: 'green' },
  // i18n-ignore
  'MATERIALIZED VIEW': { label: 'MAT. VIEW', color: 'purple' },
  // i18n-ignore
  'FOREIGN TABLE': { label: 'FOREIGN', color: 'orange' },
};

export default function TableDetailPage() {
  const { t } = useTranslation();
  const { s: schema, t: table } = useParams<{ s: string; t: string }>();
  const navigate = useNavigate();

  const queryKey = ['table-detail', schema, table] as const;

  const { data, isLoading, error } = useQuery({
    queryKey,
    queryFn: async () => await getAdminClient().provisioning.tables.getTable(schema!, table!),
    staleTime: 30_000,
  });

  // The view routes are the database owner's, and newer than the table routes: no answer, no tab.
  const [searchParams] = useSearchParams();
  const relType = (data as { _type?: string } | undefined)?._type;
  const viewQuery = useQuery({
    queryKey: viewKey(schema, table),
    queryFn: async () => await getView(schema!, table!),
    enabled: relType === 'VIEW' || relType === 'MATERIALIZED VIEW',
    retry: false,
    staleTime: 30_000,
  });

  const refetch = () => {
    queryClient.invalidateQueries({ queryKey });
    queryClient.invalidateQueries({ queryKey: viewKey(schema, table) });
  };

  if (isLoading || viewQuery.isLoading) return <Spin />;
  if (error) return <Alert type="error" message={String(error)} />;

  const tableData = data as any;
  const columns = tableData?.columns ?? [];
  const constraints = tableData?.constraints ?? [];
  const indices = tableData?.indices ?? [];
  const columnNames = columns.map((c: any) => c.name);
  const relationType = (tableData?._type ?? 'TABLE') as RelationType;
  const workflowState = tableWorkflowState(tableData);
  const relationMeta = RELATION_TYPE_META[relationType] ?? { label: relationType, color: 'default' };

  return (
    <div>
      <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => navigate(`/schemas/${schema}`)} style={{ marginBottom: 8 }}>
        {schema}
      </Button>
      <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        {schema}.{table}
        <Tag color={relationMeta.color} style={{ margin: 0 }}>{relationMeta.label}</Tag>
      </h2>
      {tableData?.comment && (
        <Descriptions size="small" style={{ marginBottom: 16 }}>
          <Descriptions.Item label={t('tables.comment')}>{tableData.comment}</Descriptions.Item>
        </Descriptions>
      )}
      <Tabs defaultActiveKey={searchParams.get('tab') ?? 'columns'} items={[
        { key: 'columns', label: t('tables.columnsTab', { count: columns.length }),
          children: <ColumnEditor schema={schema!} table={table!} columns={columns} onRefresh={refetch} />,
        },
        { key: 'constraints', label: t('tables.constraintsTab', { count: constraints.length }),
          children: <ConstraintManager schema={schema!} table={table!} constraints={constraints} columns={columnNames} onRefresh={refetch} />,
        },
        { key: 'indexes', label: t('tables.indexesTab', { count: indices.length }),
          children: <IndexManager schema={schema!} table={table!} indices={indices} columns={columnNames} onRefresh={refetch} />,
        },
        { key: 'privileges', label: t('tables.privilegesTab'),
          children: <PrivilegeManager schema={schema!} table={table!} />,
        },
        // i18n-ignore
        ...(workflowState ? [{ key: 'workflow', label: 'Workflow',
          children: <WorkflowManager schema={schema!} table={table!} versioning={workflowState.versioning} workflow={workflowState.workflow} onRefresh={refetch} />,
        }] : []),
        // i18n-ignore
        ...(viewQuery.data ? [{ key: 'view', label: 'View',
          children: <ViewManager schema={schema!} view={viewQuery.data} onRefresh={refetch} />,
        }] : []),
        { key: 'data', label: t('tables.dataTab'),
          children: <DataEditor schema={schema!} table={table!} columns={columns} constraints={constraints} />,
        },
      ]} />
    </div>
  );
}
