import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Alert, Segmented, Space, Switch, Table, Tooltip, Typography } from 'antd';
import { Workflow } from '@mapcentia/gc2-sdk';
import type { WorkflowRole, WorkflowRoleName } from '@mapcentia/gc2-sdk';
import { getAdminClient, getErrorMessage } from '../../baas/adminClient';
import { useAuth } from '../../auth/AuthProvider';
import { message } from '../../utils/message';
import { modal } from '../../utils/modal';
import { queryClient } from '../../data/queryClient';
import { WORKFLOW_ROLES, roleRows } from './workflowRoles';

const { Text } = Typography;

interface Props {
  schema: string;
  table: string;
  versioning: boolean;
  workflow: boolean;
  /** Read the table again after a switch was flipped. */
  onRefresh: () => void;
}

/** Versioning and workflow switches for a table, and the workflow role of each sub-user. */
export default function WorkflowManager({ schema, table, versioning, workflow, onRefresh }: Props) {
  const { t } = useTranslation();
  const { user } = useAuth();
  // Only the database owner may switch versioning and workflow and set roles; others see them.
  const isOwner = user?.superUser === true;
  const [saving, setSaving] = useState<'versioning' | 'workflow' | null>(null);
  const rolesKey = ['workflow-roles', schema, table];

  const rolesQuery = useQuery({
    queryKey: rolesKey,
    enabled: workflow,
    queryFn: async () => {
      const admin = getAdminClient();
      const roles = await new Workflow(admin.http).getWorkflowRoles(schema, table);
      // A sub-user may not list the users; they then see the roles alone.
      const subusers = isOwner ? (await admin.provisioning.users.getUser()).map((u) => u.name) : null;
      return roleRows(subusers, roles);
    },
  });

  const patch = async (which: 'versioning' | 'workflow', value: boolean) => {
    setSaving(which);
    try {
      await getAdminClient().provisioning.tables.patchTable(schema, table, { [which]: value });
      message.success(t('tables.workflowSaved'));
      onRefresh();
    } catch (e) {
      message.error(getErrorMessage(e));
    } finally {
      setSaving(null);
    }
  };

  const setVersioning = (value: boolean) => {
    if (value) {
      void patch('versioning', true);
      return;
    }
    modal.confirm({
      title: t('tables.versioningOffTitle'),
      content: t('tables.versioningOffContent', { table: [schema, table].join('.') }),
      okText: t('tables.turnOff'),
      okButtonProps: { danger: true },
      onOk: () => patch('versioning', false),
    });
  };

  const setRole = async (subuser: string, role: WorkflowRoleName) => {
    try {
      await new Workflow(getAdminClient().http).patchWorkflowRoles(schema, table, { subuser, role });
      queryClient.setQueryData<WorkflowRole[]>(rolesKey, (rows) =>
        rows?.map((r) => (r.subuser === subuser ? { subuser, role } : r)),
      );
      message.success(t('tables.workflowRoleUpdated', { subuser, role }));
    } catch (e) {
      message.error(getErrorMessage(e));
    }
  };

  // Workflow rests on versioning, so the two are switched in order.
  const versioningLocked = workflow ? t('tables.workflowOffFirst') : null;
  const workflowLocked = versioning ? null : t('tables.versioningOnFirst');

  return (
    <Space direction="vertical" size="large" style={{ width: '100%', maxWidth: 720 }}>
      {!isOwner && <Alert type="info" showIcon message={t('tables.workflowOwnerOnly')} />}
      <Space direction="vertical">
        <Space>
          <Tooltip title={isOwner ? versioningLocked : null}>
            <Switch
              checked={versioning}
              loading={saving === 'versioning'}
              disabled={!isOwner || !!versioningLocked}
              onChange={setVersioning}
            />
          </Tooltip>
          <Text strong>{t('tables.versioning')}</Text>
        </Space>
        <Text type="secondary">{t('tables.versioningHelp')}</Text>
      </Space>
      <Space direction="vertical">
        <Space>
          <Tooltip title={isOwner ? workflowLocked : null}>
            <Switch
              checked={workflow}
              loading={saving === 'workflow'}
              disabled={!isOwner || !!workflowLocked}
              onChange={(v) => patch('workflow', v)}
            />
          </Tooltip>
          {/* i18n-ignore */}
          <Text strong>Workflow</Text>
        </Space>
        <Text type="secondary">{t('tables.workflowHelp')}</Text>
      </Space>
      {workflow && (
        <Space direction="vertical" style={{ width: '100%' }}>
          <Text strong>{t('tables.workflowRoles')}</Text>
          <Text type="secondary">{t('tables.workflowRolesHelp')}</Text>
          {rolesQuery.error ? (
            <Alert type="error" showIcon message={getErrorMessage(rolesQuery.error)} />
          ) : (
            <Table
              dataSource={rolesQuery.data ?? []}
              rowKey="subuser"
              size="small"
              pagination={false}
              loading={rolesQuery.isLoading}
              locale={{ emptyText: t('tables.workflowNoRoles') }}
              columns={[
                { title: t('tables.user'), dataIndex: 'subuser', key: 'subuser' },
                {
                  title: t('tables.workflowRole'),
                  key: 'role',
                  render: (_: unknown, row: WorkflowRole) => (
                    <Segmented
                      size="small"
                      options={WORKFLOW_ROLES}
                      value={row.role}
                      disabled={!isOwner}
                      onChange={(v) => setRole(row.subuser, v as WorkflowRoleName)}
                    />
                  ),
                },
              ]}
            />
          )}
        </Space>
      )}
    </Space>
  );
}
