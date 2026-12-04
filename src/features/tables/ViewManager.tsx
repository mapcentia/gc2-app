import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Card, Checkbox, Popconfirm, Space, Table, Tag, Tooltip, Typography } from 'antd';
import { RedoOutlined, ReloadOutlined, SaveOutlined, StopOutlined, SyncOutlined } from '@ant-design/icons';
import { message } from '../../utils/message';
import { getErrorMessage } from '../../baas/adminClient';
import CodeEditor from '../../components/CodeEditor';
import {
  cancelRefresh, canRefreshConcurrently, getRefreshes, isActive, justSucceeded, needsFirstRefresh, queueRefresh,
  refreshesKey, replaceViewDefinition, type RefreshJob, type RefreshStatus, type ViewInfo,
} from './views';

const { Text, Paragraph } = Typography;

const STATUS_COLOR: Record<RefreshStatus, string> = {
  pending: 'default',
  running: 'processing',
  succeeded: 'success',
  failed: 'error',
  cancelled: 'warning',
};

interface Props {
  schema: string;
  view: ViewInfo;
  /** Reads the view and the relation again, e.g. after a refresh has filled it. */
  onRefresh: () => void;
}

/** A view's definition and, for a materialized view, its refreshes. Database owner only. */
export default function ViewManager({ schema, view, onRefresh }: Props) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [definition, setDefinition] = useState(view.definition);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [concurrently, setConcurrently] = useState(false);
  const [queueing, setQueueing] = useState(false);

  useEffect(() => setDefinition(view.definition), [view.definition]);

  const jobsKey = refreshesKey(schema, view.name);
  const jobsQuery = useQuery({
    queryKey: jobsKey,
    queryFn: async () => await getRefreshes(schema, view.name),
    enabled: view.materialized,
    retry: false,
    refetchInterval: (q) => ((q.state.data ?? []).some(isActive) ? 3000 : false),
  });
  const jobs = jobsQuery.data;
  const activeJob = (jobs ?? []).find(isActive);

  const seen = useRef<RefreshJob[] | undefined>(undefined);
  useEffect(() => {
    if (justSucceeded(seen.current, jobs).length > 0) {
      message.success(t('tables.viewRefreshDone', { name: view.name }));
      onRefresh();
    }
    seen.current = jobs;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobs]);

  const saveDefinition = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      await replaceViewDefinition(schema, view.name, definition);
      message.success(t('tables.viewSaved'));
      onRefresh();
    } catch (e) {
      // Kept on screen: the message is PostgreSQL's own and says what is wrong with the SELECT.
      setSaveError(getErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const queue = async (withConcurrently: boolean) => {
    setQueueing(true);
    try {
      await queueRefresh(schema, view.name, withConcurrently);
      message.success(t('tables.viewRefreshQueued'));
      await queryClient.invalidateQueries({ queryKey: jobsKey });
    } catch (e) {
      message.error(getErrorMessage(e));
    } finally {
      setQueueing(false);
    }
  };

  const stop = async (job: RefreshJob) => {
    try {
      const stopping = await cancelRefresh(job.uuid);
      message.info(stopping ? t('tileseeder.stopRequested') : t('tables.viewRefreshCancelled'));
      queryClient.invalidateQueries({ queryKey: jobsKey });
    } catch (e) {
      message.error(getErrorMessage(e));
    }
  };

  const actions = (job: RefreshJob) => {
    if (isActive(job)) {
      return job.cancel_requested ? (
        <Text type="secondary">{t('tileseeder.stopping')}</Text>
      ) : (
        <Popconfirm title={t('tables.viewStopConfirm')} okText={t('tileseeder.stop')} onConfirm={() => stop(job)}>
          <Button size="small" danger icon={<StopOutlined />}>{t('tileseeder.stop')}</Button>
        </Popconfirm>
      );
    }
    return (
      <Tooltip title={t('tileseeder.repeat')}>
        <Button size="small" icon={<RedoOutlined />} disabled={queueing || !!activeJob} onClick={() => queue(job.concurrently)} />
      </Tooltip>
    );
  };

  const concurrentOk = canRefreshConcurrently(view);
  const changed = definition.trim() !== view.definition.trim();

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      {needsFirstRefresh(view) && <Alert type="warning" showIcon message={t('tables.viewNotPopulated')} />}

      <Card
        size="small"
        title={t('tables.viewDefinition')}
        extra={!view.materialized && (
          <Button type="primary" size="small" icon={<SaveOutlined />} loading={saving} disabled={!changed || !definition.trim()} onClick={saveDefinition}>
            {t('common.save')}
          </Button>
        )}
      >
        <Paragraph type="secondary">{t(view.materialized ? 'tables.viewMatDefinitionHelp' : 'tables.viewDefinitionHelp')}</Paragraph>
        <CodeEditor value={definition} onChange={setDefinition} language="sql" height="260px" readOnly={view.materialized} />
        {saveError && <Alert type="error" showIcon message={saveError} style={{ marginTop: 12 }} />}
      </Card>

      {view.materialized && (
        <Card
          size="small"
          title={t('tables.viewRefreshes')}
          extra={
            <Space>
              <Tooltip title={t('tables.viewConcurrentlyTip')}>
                <Checkbox checked={concurrently && concurrentOk} disabled={!concurrentOk} onChange={(e) => setConcurrently(e.target.checked)}>
                  {/* i18n-ignore */}
                  concurrently
                </Checkbox>
              </Tooltip>
              <Button
                type="primary" size="small" icon={<SyncOutlined />}
                loading={queueing || !!activeJob}
                onClick={() => queue(concurrently && concurrentOk)}
              >
                {t('tables.viewRefresh')}
              </Button>
              <Button size="small" icon={<ReloadOutlined />} onClick={() => jobsQuery.refetch()}>{t('common.refresh')}</Button>
            </Space>
          }
        >
          {jobsQuery.error ? (
            <Alert type="error" showIcon message={getErrorMessage(jobsQuery.error)} />
          ) : (
            <Table
              dataSource={jobs ?? []}
              rowKey="uuid"
              size="small"
              loading={jobsQuery.isLoading}
              pagination={{ pageSize: 10, hideOnSinglePage: true }}
              locale={{ emptyText: t('tables.viewNoRefreshes') }}
              expandable={{
                rowExpandable: (job) => !!job.error,
                expandedRowRender: (job) => <Alert type="error" showIcon message={job.error} />,
              }}
              columns={[
                {
                  title: t('common.status'), key: 'status',
                  render: (_: unknown, job: RefreshJob) => (
                    <Space size={4}>
                      <Tag color={STATUS_COLOR[job.status]} style={{ margin: 0 }}>{job.status}</Tag>
                      {job.stale && (
                        <Tooltip title={t('tables.viewStaleTip')}>
                          <Tag color="orange" style={{ margin: 0 }}>{t('tileseeder.stale')}</Tag>
                        </Tooltip>
                      )}
                      {/* i18n-ignore */}
                      {job.concurrently && <Tag style={{ margin: 0 }}>concurrently</Tag>}
                    </Space>
                  ),
                },
                { title: t('tileseeder.user'), dataIndex: 'username', key: 'user', render: (v: string | null) => v ?? '—' },
                { title: t('tileseeder.created'), dataIndex: 'created', key: 'created' },
                { title: t('tileseeder.started'), dataIndex: 'started', key: 'started', render: (v: string | null) => v ?? '—' },
                { title: t('tileseeder.finished'), dataIndex: 'finished', key: 'finished', render: (v: string | null) => v ?? '—' },
                { title: t('common.actions'), key: 'actions', width: 120, render: (_: unknown, job: RefreshJob) => actions(job) },
              ]}
            />
          )}
        </Card>
      )}
    </Space>
  );
}
