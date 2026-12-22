import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Table, Button, Space, Input, Spin, Alert, Tabs, Tag } from 'antd';
import { message } from '../../utils/message';
import { PlusOutlined, DeleteOutlined, PlayCircleOutlined, CodeOutlined, ReloadOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { queryClient } from '../../data/queryClient';
import { getAdminClient, getErrorMessage } from '../../baas/adminClient';
import { confirmDelete } from '../../components/ConfirmDelete';
import type { FunctionInfo, FunctionTriggers } from '@mapcentia/gc2-sdk';
import FunctionInvokeDrawer from './FunctionInvokeDrawer';
import FunctionTypesDrawer from './FunctionTypesDrawer';
import InvocationsPanel, { useInvocationList } from './InvocationsPanel';

function triggerTags(t: FunctionTriggers | null | undefined) {
  if (!t) return null;
  const tags = [];
  if (t.schedule) tags.push(<Tag key="s" color="blue">⏱ {t.schedule}</Tag>);
  if (t.event?.table) tags.push(<Tag key="e" color="geekblue">⚡ {t.event.table}</Tag>);
  return <>{tags}</>;
}

export default function FunctionListPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [invokeName, setInvokeName] = useState<string | null>(null);
  const [typesOpen, setTypesOpen] = useState(false);
  const [search, setSearch] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['functions'],
    queryFn: async () => await getAdminClient().provisioning.functions.getFunctions(),
    staleTime: 30_000,
  });

  const functions = Array.isArray(data) ? data : [];
  const invocations = useInvocationList();

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['functions'] });
    queryClient.invalidateQueries({ queryKey: ['function-invocations'] });
  };

  const handleDelete = (name: string) => {
    confirmDelete(name, async () => {
      try {
        await getAdminClient().provisioning.functions.deleteFunction(name);
        message.success(t('functions.deleted'));
        queryClient.invalidateQueries({ queryKey: ['functions'] });
      } catch (e: unknown) {
        message.error(getErrorMessage(e));
      }
    });
  };

  if (isLoading) return <Spin />;
  if (error) return <Alert type="error" message={String(error)} />;

  return (
    <div>
      <h2>{/* i18n-ignore */}Functions</h2>
      <Tabs
        defaultActiveKey="functions"
        tabBarExtraContent={
          <Button size="small" icon={<ReloadOutlined />} onClick={refreshAll}>{t('common.refresh')}</Button>
        }
        items={[
          { key: 'functions',
            label: t('functions.functionsTab', { count: functions.length }),
            children: (
              <>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                  <Input.Search placeholder={t('functions.search')} allowClear onChange={(e) => setSearch(e.target.value)} style={{ flex: '1 1 200px', maxWidth: 300 }} />
                  <Space wrap style={{ marginLeft: 'auto', justifyContent: 'flex-end' }}>
                    <Button icon={<CodeOutlined />} onClick={() => setTypesOpen(true)}>{t('rpc.typeScriptTypes')}</Button>
                    <Button type="primary" icon={<PlusOutlined />} onClick={() => navigate('/functions/new')}>{t('functions.newFunction')}</Button>
                  </Space>
                </div>
                <Table
                  dataSource={functions.filter((r) => !search || (r.name ?? '').toLowerCase().includes(search.toLowerCase()))}
                  rowKey="name"
                  size="small"
                  pagination={false}
                  columns={[
                    { title: t('common.name'), dataIndex: 'name', key: 'name',
                      sorter: (a: FunctionInfo, b: FunctionInfo) => (a.name ?? '').localeCompare(b.name ?? ''),
                      render: (n: string) => <a onClick={() => navigate(`/functions/${n}`)}>{n}</a>,
                    },
                    { title: t('functions.colRuntime'), dataIndex: 'runtime', key: 'runtime',
                      render: (v: string) => <Tag>{v}</Tag>,
                    },
                    { title: t('functions.colPackage'), dataIndex: 'package', key: 'package',
                      render: (v: string) => <Tag color={v === 'zip' ? 'purple' : 'default'}>{v ?? (
                        // i18n-ignore
                        'inline'
                      )}</Tag>,
                    },
                    { title: t('functions.triggers'), key: 'triggers',
                      render: (_: unknown, r: FunctionInfo) => triggerTags(r.triggers),
                    },
                    { title: t('functions.colVersion'), dataIndex: 'version', key: 'version', width: 80 },
                    { title: t('common.actions'), key: 'actions', width: 180,
                      render: (_: unknown, record: FunctionInfo) => (
                        <Space>
                          <Button size="small" icon={<PlayCircleOutlined />} onClick={() => setInvokeName(record.name)}>{t('functions.invoke')}</Button>
                          <Button size="small" danger icon={<DeleteOutlined />} onClick={() => handleDelete(record.name)} />
                        </Space>
                      ),
                    },
                  ]}
                />
              </>
            ),
          },
          { key: 'invocations',
            label: (
              <Space size={6}>
                {t('functions.invocationsTab')}
                {invocations.anyActive && <Tag color="processing" style={{ margin: 0 }}>{t('functions.live')}</Tag>}
              </Space>
            ),
            children: <InvocationsPanel list={invocations} functions={functions} />,
          },
        ]}
      />
      <FunctionInvokeDrawer name={invokeName} onClose={() => setInvokeName(null)} />
      <FunctionTypesDrawer open={typesOpen} onClose={() => setTypesOpen(false)} />
    </div>
  );
}
