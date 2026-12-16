import { useState } from 'react';
import { Table, Button, Space, Drawer, Form, Input, Select, Spin, Alert, Switch, Tag } from 'antd';
import { useTranslation } from 'react-i18next';
import { message } from '../../utils/message';
import { PlusOutlined, DeleteOutlined, EditOutlined, SearchOutlined } from '@ant-design/icons';
import type { CreateUserRequest, PatchUserRequest } from '@mapcentia/gc2-sdk';
import { getAdminClient, getErrorMessage } from '../../baas/adminClient';
import { confirmDelete } from '../../components/ConfirmDelete';
import { useQuery } from '@tanstack/react-query';
import { queryClient } from '../../data/queryClient';
import CodeEditor from '../../components/CodeEditor';
import { propertiesToText, isPropertiesText, propertiesChange } from './userProperties';
import { optimisticInsert, optimisticDelete, optimisticUpdate, rollback } from '../../data/optimistic';

/** Normalize user_group to a string array (tolerates the legacy JSON-string encoding). */
function toGroups(v: unknown): string[] {
  if (Array.isArray(v)) return v as string[];
  if (typeof v === 'string' && v.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(v);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

export default function UserListPage() {
  const { t } = useTranslation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [editUser, setEditUser] = useState<any>(null);
  const [form] = Form.useForm();

  const { data, isLoading, error } = useQuery({
    queryKey: ['users'],
    queryFn: async () => {
      return await getAdminClient().provisioning.users.getUser();
    },
    staleTime: 30_000,
  });

  const users = data ?? [];

  /** Groups are users: any other user can act as a group for the one being edited. */
  const groupOptions = (users as any[])
    .map((u) => u.name as string)
    .filter((n) => n && n !== editUser?.name)
    .sort()
    .map((g) => ({ label: g, value: g }));

  const handleSave = async () => {
    const values = await form.validateFields();
    const isEdit = !!editUser;
    // default_user must always be sent explicitly: the API resets an omitted flag to false.
    const payload: Record<string, unknown> = {
      ...values,
      user_group: values.user_group?.length ? values.user_group : null,
      default_user: !!values.default_user,
    };
    // A blank password on edit means "leave unchanged" — omit the property so
    // the API does not try to set it. (Create requires a password via validation.)
    if (!payload.password) delete payload.password;
    // properties is free-form JSON. Only a changed value is sent: the API leaves an omitted
    // key untouched, and re-sending would rewrite the stored JSON needlessly.
    delete payload.properties;
    Object.assign(payload, propertiesChange(values.properties ?? '', isEdit ? editUser.properties : undefined));
    setSaving(true);
    try {
      // A partial unique index allows only one default user, so demote the current one first.
      if (payload.default_user) {
        const previous = (users as any[]).find(
          (u) => u.default_user && u.name !== (isEdit ? editUser.name : values.name),
        );
        if (previous) {
          // password omitted deliberately: sending it (even null/'') makes the API try to set it.
          // properties omitted deliberately: the API leaves an omitted value unchanged.
          await getAdminClient().provisioning.users.patchUser(previous.name, {
            email: previous.email,
            default_user: false,
            user_group: toGroups(previous.user_group).length ? toGroups(previous.user_group) : null,
          });
        }
      }
      if (isEdit) {
        await getAdminClient().provisioning.users.patchUser(editUser.name, payload as unknown as PatchUserRequest);
      } else {
        await getAdminClient().provisioning.users.postUser(payload as unknown as CreateUserRequest);
      }
      message.success(isEdit ? t('users.updated') : t('users.created'));
      queryClient.invalidateQueries({ queryKey: ['users'] });
      form.resetFields();
      setDrawerOpen(false);
      setEditUser(null);
    } catch (e: unknown) {
      message.error(getErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (name: string) => {
    confirmDelete(name, async () => {
      const ctx = optimisticDelete(['users'], 'name', name);
      try {
        await getAdminClient().provisioning.users.deleteUser(name);
        message.success(t('users.deleted'));
        queryClient.invalidateQueries({ queryKey: ['users'] });
      } catch (e: unknown) {
        rollback(ctx);
        message.error(getErrorMessage(e));
      }
    });
  };

  if (isLoading) return <Spin />;
  if (error) return <Alert type="error" message={String(error)} />;

  return (
    <div>
      <h2>{t('users.title')}</h2>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <Input.Search placeholder={t('users.search')} allowClear onChange={(e) => setSearch(e.target.value)} style={{ flex: '1 1 200px', maxWidth: 300 }} />
        <Space wrap style={{ marginLeft: 'auto', justifyContent: 'flex-end' }}>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => { setEditUser(null); form.resetFields(); form.setFieldsValue({ properties: '' }); setDrawerOpen(true); }}>
            {t('users.newUser')}
          </Button>
        </Space>
      </div>
      <Table
        dataSource={(users as any[]).filter((r) => !search || [r.name, r.email].some((v) => (v ?? '').toLowerCase().includes(search.toLowerCase())))}
        rowKey="name"
        size="small"
        pagination={false}
        columns={[
          { title: t('common.name'), dataIndex: 'name', key: 'name',
            sorter: (a: any, b: any) => (a.name ?? '').localeCompare(b.name ?? ''),
            render: (v: string, record: any) => (
              <Space size={6}>
                {v}
                {record.default_user && <Tag color="blue" style={{ margin: 0 }}>{t('users.defaultTag')}</Tag>}
              </Space>
            ),
          },
          { title: t('users.email'), dataIndex: 'email', key: 'email',
            sorter: (a: any, b: any) => (a.email ?? '').localeCompare(b.email ?? ''),
          },
          { title: t('users.groups'), dataIndex: 'user_group', key: 'groups',
            render: (v: unknown) => toGroups(v).map((g) => <Tag key={g}>{g}</Tag>),
          },
          { title: t('common.actions'), key: 'actions', width: 120,
            render: (_: unknown, record: any) => (
              <Space>
                <Button size="small" icon={<EditOutlined />} onClick={() => {
                  setEditUser(record);
                  form.setFieldsValue({ ...record, user_group: toGroups(record.user_group), properties: propertiesToText(record.properties) });
                  setDrawerOpen(true);
                }} />
                <Button size="small" danger icon={<DeleteOutlined />} onClick={() => handleDelete(record.name)} />
              </Space>
            ),
          },
        ]}
      />
      <Drawer title={editUser ? t('users.editTitle') : t('users.createTitle')} open={drawerOpen}
        onClose={() => { setDrawerOpen(false); setEditUser(null); }} width={480}
        extra={<Button type="primary" onClick={handleSave} loading={saving}>{t('common.save')}</Button>}>
        <Form form={form} layout="vertical">
          <Form.Item name="name" label={t('users.username')} rules={[{ required: true }]}>
            <Input disabled={!!editUser} />
          </Form.Item>
          <Form.Item name="email" label={t('users.email')} rules={[{ required: true, type: 'email' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="password" label={t('users.password')} rules={editUser ? [] : [{ required: true, min: 8 }]}>
            <Input.Password />
          </Form.Item>
          <Form.Item name="user_group" label={t('users.groups')} tooltip={t('users.groupsTooltip')}>
            <Select mode="multiple" allowClear showSearch placeholder={t('users.noGroups')} options={groupOptions} />
          </Form.Item>
          <Form.Item name="default_user" label={t('users.defaultUser')} valuePropName="checked"
            tooltip={t('users.defaultUserTooltip')}>
            <Switch />
          </Form.Item>
          <Form.Item name="properties" label={t('users.properties')} tooltip={t('users.propertiesTooltip')}
            initialValue=""
            rules={[{
              validator: (_, v) => isPropertiesText(v ?? '')
                ? Promise.resolve()
                : Promise.reject(new Error(t('users.propertiesInvalid'))),
            }]}>
            <CodeEditor value="" language="json" height="220px" />
          </Form.Item>
        </Form>
      </Drawer>
    </div>
  );
}
