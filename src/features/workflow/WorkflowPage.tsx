import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useQueries } from '@tanstack/react-query';
import { Alert, Button, Popconfirm, Select, Space, Table, Tag, Typography } from 'antd';
import { CheckOutlined, ReloadOutlined } from '@ant-design/icons';
import { Workflow } from '@mapcentia/gc2-sdk';
import { getAdminClient, getErrorMessage } from '../../baas/adminClient';
import { useAuth } from '../../auth/AuthProvider';
import { useSchemaNames } from '../../hooks/useSchemaNames';
import { message } from '../../utils/message';
import { approvableIds, parseLog, roleLevel, signatures, type WorkflowLogEntry } from './workflowLog';

const { Text } = Typography;

const PAGE = 100;
const STATUS_COLOR: Record<WorkflowLogEntry['status_name'], string> = {
  drafted: 'default',
  reviewed: 'processing',
  published: 'success',
};

function fetchLog(schema: string | undefined, offset: number): Promise<WorkflowLogEntry[]> {
  return new Workflow(getAdminClient().http).getWorkflowLog({ schema, limit: PAGE, offset }).then(parseLog);
}

export default function WorkflowPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isOwner = user?.superUser === true;
  const userName = (user?.uid as string) ?? '';
  const { data: schemaNames = [] } = useSchemaNames();

  const [schema, setSchema] = useState<string | undefined>();
  const [entries, setEntries] = useState<WorkflowLogEntry[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [approving, setApproving] = useState<number | null>(null);
  /** Guards against an answer for a filter the user has since left. */
  const request = useRef(0);

  const load = useCallback(async (offset: number) => {
    const mine = ++request.current;
    setLoading(true);
    setError(null);
    try {
      const page = await fetchLog(schema, offset);
      if (mine !== request.current) return;
      setEntries((old) => (offset === 0 ? page : [...old, ...page]));
      setHasMore(page.length === PAGE);
    } catch (e) {
      if (mine === request.current) setError(getErrorMessage(e));
    } finally {
      if (mine === request.current) setLoading(false);
    }
  }, [schema]);

  useEffect(() => {
    void load(0);
  }, [load]);

  // The owner approves as publisher everywhere. A sub-user's level is their role on each table in view.
  const tables = useMemo(
    () => (isOwner ? [] : [...new Set(entries.map((e) => JSON.stringify([e.schema, e.table])))].sort()),
    [entries, isOwner],
  );
  const roleQueries = useQueries({
    queries: tables.map((key) => {
      const [s, tb] = JSON.parse(key) as [string, string];
      return {
        queryKey: ['workflow-roles', s, tb, 'mine', userName],
        queryFn: async () => {
          const roles = await new Workflow(getAdminClient().http).getWorkflowRoles(s, tb);
          return roleLevel(roles.find((r) => r.subuser === userName)?.role);
        },
        staleTime: 60_000,
      };
    }),
  });
  const levels = new Map(tables.map((key, i) => [key, roleQueries[i]?.data ?? 0]));
  const approvable = approvableIds(entries, (s, tb) => (isOwner ? 3 : levels.get(JSON.stringify([s, tb])) ?? 0));

  const approve = async (entry: WorkflowLogEntry) => {
    setApproving(entry.id);
    try {
      await new Workflow(getAdminClient().http).patchWorkflowItem(entry.schema, entry.table, entry.gid);
      message.success(t('workflow.approved', { gid: entry.gid }));
      await load(0);
    } catch (e) {
      message.error(getErrorMessage(e));
    } finally {
      setApproving(null);
    }
  };

  return (
    <div>
      <Space style={{ marginBottom: 16, justifyContent: 'space-between', width: '100%' }}>
        {/* i18n-ignore */}
        <h2>Workflow</h2>
        <Space>
          <Select
            allowClear
            showSearch
            placeholder={t('workflow.allSchemas')}
            style={{ width: 220 }}
            value={schema}
            onChange={setSchema}
            options={schemaNames.map((s) => s.name).sort().map((n) => ({ label: n, value: n }))}
          />
          <Button icon={<ReloadOutlined />} onClick={() => load(0)}>{t('common.refresh')}</Button>
        </Space>
      </Space>
      <Alert style={{ marginBottom: 16 }} type="info" showIcon message={t('workflow.intro')} />
      {error && <Alert style={{ marginBottom: 16 }} type="error" showIcon message={error} />}
      <Table
        dataSource={entries}
        rowKey="id"
        size="small"
        loading={loading}
        pagination={false}
        locale={{ emptyText: t('workflow.empty') }}
        columns={[
          { title: t('workflow.time'), dataIndex: 'created', key: 'created', width: 190 },
          {
            title: t('workflow.table'), key: 'table',
            render: (_: unknown, e: WorkflowLogEntry) => (
              <Link to={`/schemas/${encodeURIComponent(e.schema)}/tables/${encodeURIComponent(e.table)}`}>
                {[e.schema, e.table].join('.')}
              </Link>
            ),
          },
          { title: t('workflow.feature'), dataIndex: 'gid', key: 'gid', width: 90 },
          { title: t('workflow.operation'), dataIndex: 'operation', key: 'operation', width: 100 },
          {
            title: t('common.status'), key: 'status', width: 110,
            render: (_: unknown, e: WorkflowLogEntry) => (
              <Tag color={STATUS_COLOR[e.status_name] ?? 'default'} style={{ margin: 0 }}>{e.status_name}</Tag>
            ),
          },
          { title: t('workflow.by'), dataIndex: 'user', key: 'user', width: 120 },
          {
            title: t('workflow.signed'), key: 'signed',
            render: (_: unknown, e: WorkflowLogEntry) => (
              <Space size={4} wrap>
                {signatures(e).map(([role, who]) => (
                  <Text key={role} type="secondary" style={{ fontSize: 12 }}>{[role, who].join(': ')}</Text>
                ))}
              </Space>
            ),
          },
          {
            title: t('common.actions'), key: 'actions', width: 130,
            render: (_: unknown, e: WorkflowLogEntry) =>
              approvable.has(e.id) ? (
                <Popconfirm
                  title={t('workflow.approveConfirm', { table: [e.schema, e.table].join('.'), gid: e.gid })}
                  okText={t('workflow.approve')}
                  onConfirm={() => approve(e)}
                >
                  <Button size="small" type="primary" icon={<CheckOutlined />} loading={approving === e.id} disabled={approving !== null}>
                    {t('workflow.approve')}
                  </Button>
                </Popconfirm>
              ) : null,
          },
        ]}
      />
      {hasMore && (
        <div style={{ textAlign: 'center', marginTop: 12 }}>
          <Button loading={loading} onClick={() => load(entries.length)}>{t('workflow.loadMore')}</Button>
        </div>
      )}
    </div>
  );
}
