import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Descriptions, Drawer, Select, Space, Table, Tag, Typography } from 'antd';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type {
  FunctionInfo, FunctionInvocationRecord, FunctionInvocationSummary as InvocationSummary, FunctionStatus,
} from '@mapcentia/gc2-sdk';
import { getAdminClient, getErrorMessage } from '../../baas/adminClient';

const { Text } = Typography;

const STATUS_COLOR: Record<FunctionStatus, string> = {
  pending: 'default',
  running: 'processing',
  succeeded: 'success',
  failed: 'error',
};
const STATUSES: FunctionStatus[] = ['pending', 'running', 'succeeded', 'failed'];
const isActive = (i: { status: FunctionStatus }) => i.status === 'pending' || i.status === 'running';

const preStyle = { fontSize: 12, maxHeight: 280, overflow: 'auto', margin: 0, whiteSpace: 'pre-wrap' } as const;

/** The invocation list and its filters; lives in the page so the tab label can show activity. */
export function useInvocationList() {
  const [functionFilter, setFunctionFilter] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<FunctionStatus | null>(null);
  const query = useQuery({
    queryKey: ['function-invocations', functionFilter, statusFilter],
    queryFn: async () =>
      await getAdminClient().provisioning.functions.getInvocations({
        function: functionFilter ?? undefined,
        status: statusFilter ?? undefined,
      }),
    refetchInterval: (q) => ((q.state.data ?? []).some(isActive) ? 3000 : false),
  });
  const rows = query.data ?? [];
  return {
    query, rows, anyActive: rows.some(isActive),
    functionFilter, setFunctionFilter, statusFilter, setStatusFilter,
  };
}

function Json({ value }: { value: unknown }) {
  if (value === null || value === undefined) return <Text type="secondary">—</Text>;
  return <pre style={preStyle}>{JSON.stringify(value, null, 2)}</pre>;
}

interface Props {
  list: ReturnType<typeof useInvocationList>;
  functions: FunctionInfo[];
}

export default function InvocationsPanel({ list, functions }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [detailRow, setDetailRow] = useState<InvocationSummary | null>(null);
  const { query, rows } = list;

  // The list leaves out request, response and logs — fetch the one record for
  // the drawer and keep it fresh until the invocation has finished.
  const detailQuery = useQuery({
    queryKey: ['function-invocation', detailRow?.function, detailRow?.invocation],
    queryFn: async () =>
      await getAdminClient().provisioning.functions.getInvocation(detailRow!.function, detailRow!.invocation),
    enabled: detailRow !== null,
    refetchInterval: (q) => (q.state.data && isActive(q.state.data) ? 3000 : false),
  });
  const detail: InvocationSummary | FunctionInvocationRecord | null = detailQuery.data ?? detailRow;
  const full = detailQuery.data ?? null;

  const typeTags = (i: Pick<InvocationSummary, 'type' | 'trigger'>) =>
    i.type || i.trigger ? (
      <Space size={4}>
        {i.type && <Tag style={{ margin: 0 }}>{i.type}</Tag>}
        {i.trigger && <Tag color="blue" style={{ margin: 0 }}>{i.trigger}</Tag>}
      </Space>
    ) : '—';
  const duration = (ms: number | null | undefined) =>
    ms === null || ms === undefined ? '—' : t('functions.durationMs', { ms });

  return (
    <>
      <Space style={{ marginBottom: 12 }}>
        <Select
          showSearch
          allowClear
          size="small"
          placeholder={t('functions.allFunctions')}
          style={{ width: 240 }}
          value={list.functionFilter}
          onChange={(v) => list.setFunctionFilter(v ?? null)}
          options={functions.map((f) => ({ label: f.name, value: f.name }))}
        />
        <Select
          allowClear
          size="small"
          placeholder={t('functions.allStatuses')}
          style={{ width: 140 }}
          value={list.statusFilter}
          onChange={(v) => list.setStatusFilter(v ?? null)}
          options={STATUSES.map((s) => ({ label: s, value: s }))}
        />
      </Space>
      {query.error ? (
        <Alert type="error" showIcon message={getErrorMessage(query.error)} />
      ) : (
        <Table
          dataSource={rows}
          rowKey="invocation"
          size="small"
          loading={query.isLoading}
          pagination={{ pageSize: 25, hideOnSinglePage: true }}
          locale={{ emptyText: t('functions.noInvocations') }}
          columns={[
            { title: t('functions.colFunction'), dataIndex: 'function', key: 'function',
              sorter: (a: InvocationSummary, b: InvocationSummary) => a.function.localeCompare(b.function),
              render: (n: string) => <a onClick={() => navigate(`/functions/${n}`)}>{n}</a>,
            },
            { title: t('common.status'), dataIndex: 'status', key: 'status',
              render: (s: FunctionStatus) => <Tag color={STATUS_COLOR[s]} style={{ margin: 0 }}>{s}</Tag>,
            },
            { title: t('functions.colType'), key: 'type',
              render: (_: unknown, i: InvocationSummary) => typeTags(i),
            },
            { title: t('functions.colStarted'), dataIndex: 'created', key: 'created',
              sorter: (a: InvocationSummary, b: InvocationSummary) => (a.created ?? '').localeCompare(b.created ?? ''),
            },
            { title: t('functions.colFinished'), dataIndex: 'finished', key: 'finished',
              render: (v: string | null) => v ?? '—',
            },
            { title: t('functions.colDuration'), dataIndex: 'duration_ms', key: 'duration', align: 'right',
              sorter: (a: InvocationSummary, b: InvocationSummary) => (a.duration_ms ?? -1) - (b.duration_ms ?? -1),
              render: (v: number | null) => duration(v),
            },
            { title: t('functions.startedBy'), dataIndex: 'username', key: 'by',
              render: (v: string | null) => v ?? '—',
            },
            { title: t('common.actions'), key: 'actions', width: 110,
              render: (_: unknown, i: InvocationSummary) => (
                <Button size="small" onClick={() => setDetailRow(i)}>{t('functions.details')}</Button>
              ),
            },
          ]}
        />
      )}

      <Drawer
        title={detail ? t('functions.invocationTitle', { id: detail.invocation.slice(0, 8) }) : ''}
        open={detailRow !== null}
        onClose={() => setDetailRow(null)}
        width={640}
      >
        {detail && (
          <Space direction="vertical" style={{ width: '100%' }}>
            <Descriptions size="small" column={2} bordered>
              <Descriptions.Item label={t('functions.colFunction')}>{detail.function}</Descriptions.Item>
              <Descriptions.Item label={t('common.status')}>
                <Tag color={STATUS_COLOR[detail.status]}>{detail.status}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label={t('functions.colStarted')}>{detail.created ?? '—'}</Descriptions.Item>
              <Descriptions.Item label={t('functions.colFinished')}>{detail.finished ?? '—'}</Descriptions.Item>
              <Descriptions.Item label={t('functions.colDuration')}>{duration(detail.duration_ms)}</Descriptions.Item>
              <Descriptions.Item label={t('functions.colType')}>{typeTags(detail)}</Descriptions.Item>
              <Descriptions.Item label={t('functions.startedBy')} span={2}>{detail.username ?? '—'}</Descriptions.Item>
              <Descriptions.Item label={t('functions.invocationId')} span={2}>
                <Text copyable code>{detail.invocation}</Text>
              </Descriptions.Item>
            </Descriptions>
            {detail.error && <Alert type="error" showIcon message={detail.error} />}
            {detailQuery.error ? (
              <Alert type="error" showIcon message={getErrorMessage(detailQuery.error)} />
            ) : !full ? (
              <Text type="secondary">{t('common.loading')}</Text>
            ) : (
              <>
                <Text strong>{t('functions.request')}</Text>
                <Json value={full.request} />
                <Text strong>{t('functions.response')}</Text>
                <Json value={full.response} />
                <Text strong>{t('functions.logs')}</Text>
                {full.logs ? <pre style={preStyle}>{full.logs}</pre> : <Text type="secondary">{t('functions.noLogs')}</Text>}
              </>
            )}
          </Space>
        )}
      </Drawer>
    </>
  );
}
