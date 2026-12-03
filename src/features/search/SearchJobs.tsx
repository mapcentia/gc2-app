import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Card, Popconfirm, Space, Table, Tag, Tooltip, Typography } from 'antd';
import { RedoOutlined, ReloadOutlined, StopOutlined } from '@ant-design/icons';
import { Search } from '@mapcentia/gc2-sdk';
import type { SearchJob, SearchJobStatus } from '@mapcentia/gc2-sdk';
import { message } from '../../utils/message';
import { getAdminClient, getErrorMessage } from '../../baas/adminClient';
import { formatNumber } from '../../i18n';
import { SEARCH_JOBS_KEY, canRepeat, hasDetails, isActive, serverHasJobs } from './searchJobs';

const { Text } = Typography;

const STATUS_COLOR: Record<SearchJobStatus, string> = {
  pending: 'default',
  running: 'processing',
  succeeded: 'success',
  failed: 'error',
  cancelled: 'warning',
};

const client = () => new Search(getAdminClient().http);

/**
 * The database's search index jobs, polled while any is queued or running.
 * `supported` is false on a server without the job routes.
 */
export function useSearchJobs(enabled: boolean) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: SEARCH_JOBS_KEY,
    queryFn: async () => await client().getSearchJobs(),
    enabled,
    retry: false,
    refetchInterval: (q) => ((q.state.data ?? []).some(isActive) ? 3000 : false),
  });
  /** Queues a build of the relation's index; throws what the server answers. */
  const queue = async (schema: string, table: string) => {
    await client().postSearchJob({ schema, table });
    await queryClient.invalidateQueries({ queryKey: SEARCH_JOBS_KEY });
  };
  return { query, supported: enabled && serverHasJobs(query.error), queue };
}

interface Props {
  jobs: ReturnType<typeof useSearchJobs>;
}

export default function SearchJobs({ jobs }: Props) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { query, queue } = jobs;
  const [repeating, setRepeating] = useState<string | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: SEARCH_JOBS_KEY });

  const handleStop = async (job: SearchJob) => {
    try {
      const stopping = await client().deleteSearchJob(job.uuid);
      message.info(stopping ? t('tileseeder.stopRequested') : t('search.jobCancelled'));
      refresh();
    } catch (e) {
      message.error(getErrorMessage(e));
    }
  };

  const handleRepeat = async (job: SearchJob) => {
    setRepeating(job.uuid);
    try {
      await queue(job.schema, job.table);
      message.success(t('search.jobQueued'));
    } catch (e) {
      message.error(getErrorMessage(e));
    } finally {
      setRepeating(null);
    }
  };

  const relation = (job: SearchJob) => [job.schema, job.table].join('.');

  const actions = (job: SearchJob) => {
    if (isActive(job)) {
      return job.cancel_requested ? (
        <Text type="secondary">{t('tileseeder.stopping')}</Text>
      ) : (
        <Popconfirm title={t('search.stopJobConfirm')} okText={t('tileseeder.stop')} onConfirm={() => handleStop(job)}>
          <Button size="small" danger icon={<StopOutlined />}>{t('tileseeder.stop')}</Button>
        </Popconfirm>
      );
    }
    if (!canRepeat(job)) return null;
    return (
      <Popconfirm
        title={t('search.repeatJobConfirm', { relation: relation(job) })}
        okText={t('tileseeder.repeat')}
        onConfirm={() => handleRepeat(job)}
      >
        <Tooltip title={t('tileseeder.repeat')}>
          <Button size="small" icon={<RedoOutlined />} loading={repeating === job.uuid} disabled={repeating !== null} />
        </Tooltip>
      </Popconfirm>
    );
  };

  return (
    <Card
      size="small"
      title={t('search.jobs')}
      style={{ marginBottom: 16 }}
      extra={<Button size="small" icon={<ReloadOutlined />} onClick={() => query.refetch()}>{t('common.refresh')}</Button>}
    >
      {query.error ? (
        <Alert type="error" showIcon message={getErrorMessage(query.error)} />
      ) : (
        <Table
          dataSource={query.data ?? []}
          rowKey="uuid"
          size="small"
          loading={query.isLoading}
          pagination={{ pageSize: 10, hideOnSinglePage: true }}
          locale={{ emptyText: t('search.noJobs') }}
          expandable={{
            rowExpandable: hasDetails,
            expandedRowRender: (job) => (
              <Space direction="vertical" style={{ width: '100%' }}>
                {job.error && <Alert type="error" showIcon message={job.error} />}
                {job.errors_in.length > 0 && (
                  <>
                    <Text type="secondary">{t('search.jobRejected', { n: formatNumber(job.errors_in.length) })}</Text>
                    <pre style={{ maxHeight: 240, overflow: 'auto', margin: 0, fontSize: 12 }}>
                      {JSON.stringify(job.errors_in, null, 2)}
                    </pre>
                  </>
                )}
              </Space>
            ),
          }}
          columns={[
            {
              title: t('common.status'), key: 'status',
              render: (_: unknown, job: SearchJob) => (
                <Space size={4}>
                  <Tag color={STATUS_COLOR[job.status]} style={{ margin: 0 }}>{job.status}</Tag>
                  {job.stale && (
                    <Tooltip title={t('tileseeder.staleTip')}>
                      <Tag color="orange" style={{ margin: 0 }}>{t('tileseeder.stale')}</Tag>
                    </Tooltip>
                  )}
                  {job.errors && !isActive(job) && <Tag color="orange" style={{ margin: 0 }}>{t('search.jobHasRejected')}</Tag>}
                </Space>
              ),
            },
            { title: t('search.jobTable'), key: 'relation', render: (_: unknown, job: SearchJob) => relation(job) },
            {
              title: t('search.jobIndexed'), dataIndex: 'indexed', key: 'indexed', align: 'right' as const,
              render: (v: number) => formatNumber(v ?? 0),
            },
            { title: t('tileseeder.user'), dataIndex: 'username', key: 'user', render: (v: string | null) => v ?? '—' },
            { title: t('tileseeder.created'), dataIndex: 'created', key: 'created' },
            { title: t('tileseeder.finished'), dataIndex: 'finished', key: 'finished', render: (v: string | null) => v ?? '—' },
            { title: t('common.actions'), key: 'actions', width: 120, render: (_: unknown, job: SearchJob) => actions(job) },
          ]}
        />
      )}
    </Card>
  );
}
