import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Table, Button, Input, Tag } from 'antd';
import { message } from '../../utils/message';
import { PlusOutlined, DeleteOutlined } from '@ant-design/icons';
import { getAdminClient, getErrorMessage } from '../../baas/adminClient';
import { confirmDelete } from '../../components/ConfirmDelete';
import ConstraintFormModal from './ConstraintFormModal';

interface Props {
  schema: string;
  table: string;
  constraints: any[];
  columns: string[];
  onRefresh: () => void;
}

export default function ConstraintManager({ schema, table, constraints, columns, onRefresh }: Props) {
  const { t } = useTranslation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');

  const handleCreate = async (values: any) => {
    setSaving(true);
    try {
      await getAdminClient().provisioning.constraints.postConstraint(schema, table, values);
      message.success(t('tables.constraintCreated'));
      setDrawerOpen(false);
      onRefresh();
    } catch (e: unknown) {
      message.error(getErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (name: string) => {
    confirmDelete(name, async () => {
      try {
        const admin = getAdminClient();
        await admin.provisioning.constraints.deleteConstraint(schema, table, name);
        message.success(t('tables.constraintDeleted'));
        onRefresh();
      } catch (e: unknown) {
        message.error(getErrorMessage(e));
      }
    });
  };

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <Input.Search placeholder={t('tables.searchConstraints')} allowClear onChange={(e) => setSearch(e.target.value)} style={{ flex: '1 1 200px', maxWidth: 300 }} />
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setDrawerOpen(true)} style={{ marginLeft: 'auto' }}>
          {t('tables.addConstraint')}
        </Button>
      </div>
      <Table
        dataSource={constraints.filter((r: any) => !search || [r.name, r.constraint].some((v: string) => (v ?? '').toLowerCase().includes(search.toLowerCase())))}
        rowKey="name"
        size="small"
        pagination={false}
        columns={[
          { title: t('common.name'), dataIndex: 'name', key: 'name',
            sorter: (a: any, b: any) => (a.name ?? '').localeCompare(b.name ?? ''),
          },
          { title: t('common.type'), dataIndex: 'constraint', key: 'type',
            sorter: (a: any, b: any) => (a.constraint ?? '').localeCompare(b.constraint ?? ''),
            render: (v: string) => <Tag color={v === 'primary' ? 'gold' : v === 'foreign' ? 'blue' : 'default'}>{v}</Tag>,
          },
          // i18n-ignore
          { title: 'Columns', dataIndex: 'columns', key: 'columns',
            render: (v: string[]) => v?.join(', ') ?? '',
          },
          { title: t('tables.references'), key: 'ref',
            render: (_: unknown, r: any) => r.referenced_table ? `${r.referenced_table}(${r.referenced_columns?.join(', ')})` : '',
          },
          { title: t('common.actions'), key: 'actions', width: 80,
            render: (_: unknown, record: any) => (
              <Button size="small" danger icon={<DeleteOutlined />} onClick={() => handleDelete(record.name)} />
            ),
          },
        ]}
      />
      <ConstraintFormModal open={drawerOpen} columns={columns} onOk={handleCreate} onCancel={() => setDrawerOpen(false)} saving={saving} />
    </div>
  );
}
