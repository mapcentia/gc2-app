import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Table, Button, Space, Input, InputNumber, Switch, Checkbox, Collapse, Drawer, Form, Select, Tag, Spin } from 'antd';
import { message } from '../../utils/message';
import { PlusOutlined, EditOutlined, DeleteOutlined, SaveOutlined, HolderOutlined, MoreOutlined } from '@ant-design/icons';
import { useMetaQuery, invalidateMeta } from '../../hooks/useMetaQuery';
import { getAdminClient, getErrorMessage } from '../../baas/adminClient';
import { confirmDelete } from '../../components/ConfirmDelete';
import ColumnFormDrawer from './ColumnFormDrawer';
import { MetaExtrasDrawer, MetaExtrasForm } from './MetaExtrasForm';
import { COLUMN_EXTRAS, bulkValues, invalidKeys, type ExtraValues } from './metaExtras';
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import type { DragEndEvent } from '@dnd-kit/core';
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

interface Props {
  schema: string;
  table: string;
  columns: any[];
  onRefresh: () => void;
}

interface FieldMeta {
  alias: string | null;
  queryable: boolean;
  sort_id: number | null;
}

function SortableRow(props: any) {
  // Placeholder row (empty state) has no data-row-key — render plain tr.
  if (props['data-row-key'] === undefined) {
    return <tr {...props} />;
  }
  return <SortableDataRow {...props} />;
}

function SortableDataRow(props: any) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: props['data-row-key'],
  });
  const style: React.CSSProperties = {
    ...props.style,
    transform: CSS.Translate.toString(transform),
    transition,
    ...(isDragging ? { position: 'relative', zIndex: 9999, background: '#fafafa' } : {}),
  };
  return <tr {...props} ref={setNodeRef} style={style} {...attributes} data-drag-listeners={JSON.stringify(listeners)} />;
}

export default function ColumnEditor({ schema, table, columns, onRefresh }: Props) {
  const { t } = useTranslation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editCol, setEditCol] = useState<any>(null);
  const [search, setSearch] = useState('');
  const [dirtyMeta, setDirtyMeta] = useState<Record<string, Partial<FieldMeta>>>({});
  const [savingMeta, setSavingMeta] = useState<string | null>(null);
  const [selectedRows, setSelectedRows] = useState<string[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkForm] = Form.useForm();
  const [bulkEnabled, setBulkEnabled] = useState<Record<string, boolean>>({});
  const [savingBulk, setSavingBulk] = useState(false);
  /** Column whose "More" drawer is open. */
  const [moreCol, setMoreCol] = useState<string | null>(null);
  const [bulkExtras, setBulkExtras] = useState<ExtraValues>({});
  const [bulkExtrasTicked, setBulkExtrasTicked] = useState<Record<string, boolean>>({});

  const qualifiedName = `${schema}.${table}`;

  const { data: metaData, isLoading: metaLoading } = useMetaQuery(schema);

  const fieldsMeta = useMemo(() => {
    const rel = metaData?.relations?.[qualifiedName] ?? metaData?.[qualifiedName] ?? {};
    const fields: Record<string, FieldMeta> = {};
    for (const [name, f] of Object.entries(rel.fields ?? {} as Record<string, any>)) {
      fields[name] = {
        alias: (f as any).alias ?? null,
        queryable: (f as any).queryable ?? false,
        sort_id: (f as any).sort_id ?? null,
      };
    }
    return fields;
  }, [metaData, qualifiedName]);

  const rawFields: Record<string, Record<string, unknown>> =
    (metaData?.relations?.[qualifiedName] ?? metaData?.[qualifiedName] ?? {}).fields ?? {};
  // An older server has none of the newer column settings: no "More" then.
  const extrasSupported = Object.values(rawFields).some((f) => 'searchable' in f);

  const saveMore = async (patch: ExtraValues) => {
    if (!moreCol) return;
    try {
      await getAdminClient().provisioning.metadata.patchMetaData({
        relations: { [qualifiedName]: { fields: { [moreCol]: patch } } },
      });
      message.success(t('tables.metadataUpdatedFor', { name: moreCol }));
      await invalidateMeta(schema);
      setMoreCol(null);
    } catch (e: unknown) {
      message.error(getErrorMessage(e));
    }
  };

  const updateDirty = (colName: string, key: keyof FieldMeta, value: any) => {
    setDirtyMeta((prev) => ({
      ...prev,
      [colName]: { ...prev[colName], [key]: value },
    }));
  };

  const saveMeta = async (colName: string) => {
    const current = fieldsMeta[colName] ?? { alias: null, queryable: false, sort_id: null };
    const changes = dirtyMeta[colName];
    if (!changes) return;

    const merged = { ...current, ...changes };
    setSavingMeta(colName);
    try {
      await getAdminClient().provisioning.metadata.patchMetaData({
        relations: {
          [qualifiedName]: {
            fields: {
              [colName]: {
                alias: merged.alias || null,
                queryable: merged.queryable,
                sort_id: merged.sort_id,
              },
            },
          },
        },
      });
      message.success(t('tables.metadataUpdatedFor', { name: colName }));
      await invalidateMeta(schema);
      setDirtyMeta((prev) => {
        const next = { ...prev };
        delete next[colName];
        return next;
      });
    } catch (e: unknown) {
      message.error(getErrorMessage(e));
    } finally {
      setSavingMeta(null);
    }
  };

  // Only a ticked setting is sent, so only a ticked one can be in the way of saving.
  const bulkInvalid = invalidKeys(COLUMN_EXTRAS, {}, bulkExtras).filter((key) => bulkExtrasTicked[key]);

  const openBulkModal = () => {
    bulkForm.resetFields();
    setBulkEnabled({});
    setBulkExtras({});
    setBulkExtrasTicked({});
    setBulkOpen(true);
  };

  const saveBulk = async () => {
    const values = bulkForm.getFieldsValue();
    const enabledKeys = Object.entries(bulkEnabled).filter(([, v]) => v).map(([k]) => k);
    if (bulkInvalid.length) {
      message.error(t('tables.metaInvalidJson'));
      return;
    }
    const extras = bulkValues(COLUMN_EXTRAS, bulkExtrasTicked, bulkExtras);
    if (!enabledKeys.length && !Object.keys(extras).length) {
      message.warning(t('tables.noFieldsSelected'));
      return;
    }

    const fieldsPatch: Record<string, any> = {};
    for (const colName of selectedRows) {
      const patch: Record<string, any> = { ...extras };
      if (enabledKeys.includes('alias')) patch.alias = values.alias || null;
      if (enabledKeys.includes('queryable')) patch.queryable = !!values.queryable;
      if (enabledKeys.includes('sort_id')) patch.sort_id = values.sort_id ?? null;
      fieldsPatch[colName] = patch;
    }

    setSavingBulk(true);
    try {
      await getAdminClient().provisioning.metadata.patchMetaData({
        relations: {
          [qualifiedName]: { fields: fieldsPatch },
        },
      });
      message.success(t('tables.metadataUpdatedForColumns', { count: selectedRows.length }));
      setBulkOpen(false);
      setSelectedRows([]);
      invalidateMeta(schema);
    } catch (e: unknown) {
      message.error(getErrorMessage(e));
    } finally {
      setSavingBulk(false);
    }
  };

  const handleDelete = (name: string) => {
    confirmDelete(name, async () => {
      try {
        const admin = getAdminClient();
        await admin.provisioning.columns.deleteColumn(schema, table, name);
        message.success(t('tables.columnDeleted', { name }));
        onRefresh();
      } catch (e: unknown) {
        message.error(getErrorMessage(e));
      }
    });
  };

  const getFieldValue = (colName: string, key: keyof FieldMeta) => {
    if (dirtyMeta[colName] && key in dirtyMeta[colName]) return dirtyMeta[colName][key];
    return fieldsMeta[colName]?.[key] ?? (key === 'queryable' ? false : null);
  };

  // Sort dataSource by sort_id (nulls last), then by name
  const sortedByMeta = useMemo(() => {
    const filtered = columns
      .map((r: any) => ({ ...r, _sort_id: fieldsMeta[r.name]?.sort_id ?? null }))
      .filter((r: any) => !search || [r.name, r.type].some((v: string) => (v ?? '').toLowerCase().includes(search.toLowerCase())));
    return filtered.sort((a: any, b: any) => {
      if (a._sort_id == null && b._sort_id == null) return (a.name ?? '').localeCompare(b.name ?? '');
      if (a._sort_id == null) return 1;
      if (b._sort_id == null) return -1;
      return a._sort_id - b._sort_id;
    });
  }, [columns, fieldsMeta, search]);

  // Local order state to avoid flicker on drag-end
  const [localOrder, setLocalOrder] = useState<string[] | null>(null);

  const dataSource = useMemo(() => {
    if (!localOrder) return sortedByMeta;
    const byName = new Map(sortedByMeta.map((r: any) => [r.name, r]));
    return localOrder.map((name) => byName.get(name)).filter(Boolean);
  }, [sortedByMeta, localOrder]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = dataSource.findIndex((r: any) => r.name === active.id);
    const newIndex = dataSource.findIndex((r: any) => r.name === over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    // Immediate local reorder to prevent flicker
    const reordered = arrayMove(dataSource, oldIndex, newIndex);
    setLocalOrder(reordered.map((r: any) => r.name));

    // Assign sort_id in steps of 10
    const fieldsPatch: Record<string, { sort_id: number }> = {};
    reordered.forEach((row: any, i: number) => {
      fieldsPatch[row.name] = { sort_id: (i + 1) * 10 };
    });

    try {
      await getAdminClient().provisioning.metadata.patchMetaData({
        relations: {
          [qualifiedName]: { fields: fieldsPatch },
        },
      });
      message.success(t('tables.columnOrderUpdated'));
      await invalidateMeta(schema);
    } catch (e: unknown) {
      message.error(getErrorMessage(e));
      await invalidateMeta(schema);
    } finally {
      setLocalOrder(null);
    }
  };

  if (metaLoading) return <Spin style={{ display: 'block', marginTop: 24 }} />;

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 12 }}>
      <Input.Search placeholder={t('tables.searchColumns')} allowClear onChange={(e) => setSearch(e.target.value)} style={{ flex: '1 1 200px', maxWidth: 300 }} />
      <Space wrap style={{ marginLeft: 'auto', justifyContent: 'flex-end' }}>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => { setEditCol(null); setDrawerOpen(true); }}>
          {t('tables.addColumn')}
        </Button>
        {selectedRows.length > 0 && (
          <Button icon={<EditOutlined />} onClick={openBulkModal}>
            {t('tables.editMetadata', { count: selectedRows.length })}
          </Button>
        )}
      </Space>
      </div>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={dataSource.map((r: any) => r.name)} strategy={verticalListSortingStrategy}>
          <Table
            dataSource={dataSource}
            rowKey="name"
            size="small"
            pagination={false}
            components={{ body: { row: SortableRow } }}
            rowSelection={{
              selectedRowKeys: selectedRows,
              onChange: (keys) => setSelectedRows(keys as string[]),
            }}
            columns={[
              { title: '', key: 'drag', width: 40, align: 'center' as const,
                render: (_: unknown, record: any) => <DragHandle rowKey={record.name} />,
              },
              { title: t('common.name'), dataIndex: 'name', key: 'name',
                sorter: (a: any, b: any) => (a.name ?? '').localeCompare(b.name ?? ''),
              },
              { title: t('common.type'), dataIndex: 'type', key: 'type',
                sorter: (a: any, b: any) => (a.type ?? '').localeCompare(b.type ?? ''),
              },
              { title: t('tables.nullable'), dataIndex: 'is_nullable', key: 'nullable',
                render: (v: boolean) => v ? <Tag color="blue">{t('tables.yesTag')}</Tag> : <Tag>{t('tables.noTag')}</Tag>,
              },
              { title: t('tables.default'), dataIndex: 'default_value', key: 'default' },
              { title: t('tables.alias'), key: 'alias', width: 140,
                render: (_: unknown, record: any) => (
                  <Input
                    size="small"
                    placeholder="—"
                    value={(getFieldValue(record.name, 'alias') as string | null) ?? ''}
                    onChange={(e) => updateDirty(record.name, 'alias', e.target.value || null)}
                  />
                ),
              },
              { title: t('tables.queryable'), key: 'queryable', width: 90, align: 'center' as const,
                render: (_: unknown, record: any) => (
                  <Switch
                    size="small"
                    checked={!!getFieldValue(record.name, 'queryable')}
                    onChange={(v) => updateDirty(record.name, 'queryable', v)}
                  />
                ),
              },
              { title: t('tables.sortId'), key: 'sort_id', width: 90,
                render: (_: unknown, record: any) => (
                  <InputNumber
                    size="small"
                    placeholder="—"
                    value={getFieldValue(record.name, 'sort_id') as number | null}
                    onChange={(v) => updateDirty(record.name, 'sort_id', v)}
                    style={{ width: '100%' }}
                  />
                ),
              },
              { title: t('common.actions'), key: 'actions', width: 210,
                render: (_: unknown, record: any) => (
                  <Space>
                    {extrasSupported && (
                      <Button size="small" icon={<MoreOutlined />} onClick={() => setMoreCol(record.name)}>
                        {t('tables.more')}
                      </Button>
                    )}
                    {dirtyMeta[record.name] && (
                      <Button
                        size="small"
                        type="primary"
                        icon={<SaveOutlined />}
                        loading={savingMeta === record.name}
                        onClick={() => saveMeta(record.name)}
                      />
                    )}
                    <Button size="small" icon={<EditOutlined />} onClick={() => { setEditCol(record); setDrawerOpen(true); }} />
                    <Button size="small" danger icon={<DeleteOutlined />} onClick={() => handleDelete(record.name)} />
                  </Space>
                ),
              },
            ]}
          />
        </SortableContext>
      </DndContext>
      <ColumnFormDrawer
        open={drawerOpen}
        schema={schema}
        table={table}
        column={editCol}
        onClose={() => setDrawerOpen(false)}
        onDone={(nameChanged) => {
          setDrawerOpen(false);
          if (nameChanged) {
            message.loading({ content: t('tables.reloadingTableData'), key: 'col-reload', duration: 0 });
            setTimeout(() => message.destroy('col-reload'), 3000);
          }
          onRefresh();
          invalidateMeta(schema);
        }}
      />
      <Drawer
        title={t('tables.bulkEditFieldMetadata', { count: selectedRows.length })}
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        width={500}
        destroyOnClose
        extra={
          <Button type="primary" onClick={saveBulk} loading={savingBulk}>
            {t('tables.apply')}
          </Button>
        }
      >
        <p style={{ marginBottom: 16, color: '#888' }}>
          {t('tables.onlyCheckedFields')}
        </p>
        <Form form={bulkForm} layout="vertical">
          <Form.Item label={<Checkbox checked={!!bulkEnabled.alias} onChange={(e) => setBulkEnabled((p) => ({ ...p, alias: e.target.checked }))}>{t('tables.alias')}</Checkbox>} name="alias">
            <Input placeholder={t('tables.alias')} disabled={!bulkEnabled.alias} />
          </Form.Item>
          <Form.Item label={<Checkbox checked={!!bulkEnabled.queryable} onChange={(e) => setBulkEnabled((p) => ({ ...p, queryable: e.target.checked }))}>{t('tables.queryable')}</Checkbox>} name="queryable" valuePropName="checked">
            <Switch disabled={!bulkEnabled.queryable} />
          </Form.Item>
          <Form.Item label={<Checkbox checked={!!bulkEnabled.sort_id} onChange={(e) => setBulkEnabled((p) => ({ ...p, sort_id: e.target.checked }))}>{t('tables.sortId')}</Checkbox>} name="sort_id">
            <InputNumber style={{ width: '100%' }} placeholder={t('tables.sortId')} disabled={!bulkEnabled.sort_id} />
          </Form.Item>
        </Form>
        {extrasSupported && (
          <Collapse
            size="small"
            style={{ marginTop: 8 }}
            items={[{
              key: 'more',
              label: t('tables.more'),
              children: (
                <MetaExtrasForm
                  defs={COLUMN_EXTRAS}
                  invalid={bulkInvalid}
                  values={bulkExtras}
                  onChange={(key, v) => setBulkExtras((old) => ({ ...old, [key]: v }))}
                  ticked={bulkExtrasTicked}
                  onTick={(key, on) => setBulkExtrasTicked((old) => ({ ...old, [key]: on }))}
                />
              ),
            }]}
          />
        )}
      </Drawer>
      <MetaExtrasDrawer
        title={t('tables.moreTitle', { name: moreCol })}
        open={!!moreCol}
        defs={COLUMN_EXTRAS}
        meta={moreCol ? rawFields[moreCol] : undefined}
        onClose={() => setMoreCol(null)}
        onSave={saveMore}
      />
    </div>
  );
}

function DragHandle({ rowKey }: { rowKey: string }) {
  const { listeners, setActivatorNodeRef } = useSortable({ id: rowKey });
  return (
    <HolderOutlined
      ref={setActivatorNodeRef}
      {...listeners}
      style={{ cursor: 'grab', color: '#999' }}
    />
  );
}
