import { memo, useCallback, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useNavigate } from 'react-router-dom';
import { AutoComplete, Table, Button, Space, Drawer, Modal, Form, Input, InputNumber, Select, Checkbox, Collapse, Spin, Alert, Tabs, Typography, Tag } from 'antd';
import { message } from '../../utils/message';
import { PlusOutlined, DeleteOutlined, ArrowLeftOutlined, SaveOutlined, CodeOutlined, EditOutlined, HolderOutlined, LockOutlined, MoreOutlined } from '@ant-design/icons';
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import type { DragEndEvent } from '@dnd-kit/core';
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { TableInfo } from '@mapcentia/gc2-sdk';
import { useMetaQuery, invalidateMeta } from '../../hooks/useMetaQuery';
import { useMetaValues, matchesOption } from '../../hooks/useMetaValues';
import { useTableSummary, tableSummaryKey, SCHEMAS_KEY } from '../../hooks/useSchemaNames';
import { getAdminClient, getErrorMessage } from '../../baas/adminClient';
import BulkPrivilegeModal from './BulkPrivilegeModal';
import CreateViewDrawer from './CreateViewDrawer';
import { getViews, viewsKey } from './views';
import { MetaExtrasDrawer, MetaExtrasForm } from './MetaExtrasForm';
import { RELATION_EXTRAS, bulkValues, visibleExtras, type ExtraValues } from './metaExtras';
import { useAuth } from '../../auth/AuthProvider';
import MetaPropertiesForm from '../../components/MetaPropertiesForm';
import { confirmDelete } from '../../components/ConfirmDelete';
import { useQuery } from '@tanstack/react-query';
import { queryClient } from '../../data/queryClient';
import { rollback } from '../../data/optimistic';

// ──── Types ────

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

interface TableMeta {
  title: string;
  abstract: string;
  group: string;
  sort_id: number | null;
  /** Who may access the data through the public services; '' when the server does not send it. */
  authentication: string;
}

// i18n-ignore
const AUTHENTICATION_OPTIONS = ['Write', 'Read/write', 'None'].map((v) => ({ label: v, value: v }));

// ──── Drag helpers ────

function SortableRow(props: any) {
  // Placeholder row (empty state) has no data-row-key — render plain tr.
  if (props['data-row-key'] === undefined) {
    return <tr {...props} />;
  }
  return <SortableDataRow {...props} />;
}

function SortableDataRow(props: any) {
  const { attributes, setNodeRef, transform, transition, isDragging } = useSortable({
    id: props['data-row-key'],
  });
  const style: React.CSSProperties = {
    ...props.style,
    transform: CSS.Translate.toString(transform),
    transition,
    ...(isDragging ? { position: 'relative', zIndex: 9999, background: '#fafafa' } : {}),
  };
  return <tr {...props} ref={setNodeRef} style={style} {...attributes} />;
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

// ──── Row cells ────
//
// With many tables, rendering the whole list on every keystroke is slow. So the unsaved
// edits are kept in a store outside the list: a cell reads its own value from it, and
// typing renders that cell (and the row's save button) only. The cells are memoized and
// their callbacks keep one identity, so they also sit out the list's other renders.

/** A callback that keeps one identity but always runs the latest `fn`. */
function useStableCallback<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = useRef(fn);
  ref.current = fn;
  return useCallback((...args: A) => ref.current(...args), []);
}

type DirtyMeta = Record<string, Partial<TableMeta>>;

/** The unsaved edits of the list, by table name. */
function createDirtyStore() {
  let state: DirtyMeta = {};
  const listeners = new Set<() => void>();
  const set = (next: DirtyMeta) => { state = next; listeners.forEach((l) => l()); };
  return {
    get: () => state,
    update: (tableName: string, key: keyof TableMeta, value: unknown) =>
      set({ ...state, [tableName]: { ...state[tableName], [key]: value } }),
    clear: (tableName: string) => {
      const next = { ...state };
      delete next[tableName];
      set(next);
    },
    subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; },
  };
}

type DirtyStore = ReturnType<typeof createDirtyStore>;

/** The unsaved value of one field if there is one, else the saved value. */
function useFieldValue<K extends keyof TableMeta>(store: DirtyStore, name: string, field: K, saved: TableMeta[K]): TableMeta[K] {
  const dirty = useSyncExternalStore(store.subscribe, () => store.get()[name]?.[field]);
  return dirty !== undefined ? (dirty as TableMeta[K]) : saved;
}

const TextCell = memo(function TextCell({ store, name, field, saved }: {
  store: DirtyStore; name: string; field: 'title' | 'abstract'; saved: string;
}) {
  const value = useFieldValue(store, name, field, saved);
  return <Input size="small" placeholder="—" value={value ?? ''} onChange={(e) => store.update(name, field, e.target.value)} />;
});

const GroupCell = memo(function GroupCell({ store, name, saved, options }: {
  store: DirtyStore; name: string; saved: string; options: { value: string }[];
}) {
  const value = useFieldValue(store, name, 'group', saved);
  return (
    <AutoComplete size="small" placeholder="—" style={{ width: '100%' }}
      options={options} filterOption={matchesOption}
      value={value ?? ''}
      onChange={(v) => store.update(name, 'group', v ?? '')}
    />
  );
});

const SortIdCell = memo(function SortIdCell({ store, name, saved }: {
  store: DirtyStore; name: string; saved: number | null;
}) {
  const value = useFieldValue(store, name, 'sort_id', saved);
  return (
    <InputNumber size="small" placeholder="—" value={value}
      onChange={(v) => store.update(name, 'sort_id', v)} style={{ width: '100%' }}
    />
  );
});

const AuthenticationCell = memo(function AuthenticationCell({ store, name, saved }: {
  store: DirtyStore; name: string; saved: string;
}) {
  const value = useFieldValue(store, name, 'authentication', saved);
  return (
    <Select size="small" style={{ width: '100%' }} value={value || undefined}
      onChange={(v) => store.update(name, 'authentication', v)} options={AUTHENTICATION_OPTIONS}
    />
  );
});

const PropertiesCell = memo(function PropertiesCell({ name, onOpen }: { name: string; onOpen: (name: string) => void }) {
  const { t } = useTranslation();
  return <Button size="small" icon={<CodeOutlined />} onClick={() => onOpen(name)}>{t('common.edit')}</Button>;
});

const ActionsCell = memo(function ActionsCell({ store, name, showMore, saving, onMore, onSave, onRename, onDelete }: {
  store: DirtyStore; name: string; showMore: boolean; saving: boolean;
  onMore: (name: string) => void; onSave: (name: string) => void;
  onRename: (name: string) => void; onDelete: (name: string) => void;
}) {
  const { t } = useTranslation();
  const dirty = useSyncExternalStore(store.subscribe, () => !!store.get()[name]);
  return (
    <Space>
      {showMore && <Button size="small" icon={<MoreOutlined />} onClick={() => onMore(name)}>{t('tables.more')}</Button>}
      {dirty && <Button size="small" type="primary" icon={<SaveOutlined />} loading={saving} onClick={() => onSave(name)} />}
      <Button size="small" icon={<EditOutlined />} onClick={() => onRename(name)} />
      <Button size="small" danger icon={<DeleteOutlined />} onClick={() => onDelete(name)} />
    </Space>
  );
});

// ──── Tables ────

function TablesPanel({ schema }: { schema: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [form] = Form.useForm();
  const [dirtyStore] = useState(createDirtyStore);
  const [savingMeta, setSavingMeta] = useState<string | null>(null);
  const [propsModal, setPropsModal] = useState<string | null>(null);
  const [propsForm] = Form.useForm();
  const [savingProps, setSavingProps] = useState(false);
  const [selectedRows, setSelectedRows] = useState<string[]>([]);
  const [privOpen, setPrivOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkForm] = Form.useForm();
  const [bulkEnabled, setBulkEnabled] = useState<Record<string, boolean>>({});
  const [bulkPropsForm] = Form.useForm();
  const [bulkPropsEnabled, setBulkPropsEnabled] = useState<Record<string, boolean>>({});
  const [savingBulk, setSavingBulk] = useState(false);
  const { user } = useAuth();
  const extraDefs = visibleExtras(RELATION_EXTRAS, user?.superUser === true);
  /** Table whose "More" drawer is open. */
  const [moreTable, setMoreTable] = useState<string | null>(null);
  const [bulkExtras, setBulkExtras] = useState<ExtraValues>({});
  const [bulkExtrasTicked, setBulkExtrasTicked] = useState<Record<string, boolean>>({});
  const [renameTable, setRenameTable] = useState<string | null>(null);
  const [renameForm] = Form.useForm();
  const [savingRename, setSavingRename] = useState(false);

  const queryKey = tableSummaryKey(schema);

  // A table's full definition is only fetched on its own page.
  const { data, isLoading, error } = useTableSummary(schema);
  // Answers only for the database owner on a server that has the view routes; otherwise no "new view".
  const [createViewOpen, setCreateViewOpen] = useState(false);
  const metaValues = useMetaValues();
  const viewsQuery = useQuery({ queryKey: viewsKey(schema), queryFn: async () => await getViews(schema), retry: false, staleTime: 60_000 });

  // Memoized: everything below is derived from it, and would otherwise be rebuilt on every render.
  const tables = useMemo(() =>
    data?.map((t) => ({
      name: t.name,
      columnCount: t._column_count,
      relationType: t._type as RelationType,
    })) ?? [], [data]);

  const { data: metaData, isLoading: metaLoading, error: metaError } = useMetaQuery(schema, tables.length > 0);

  const { tablesMeta, tablesProps } = useMemo(() => {
    const rels = metaData?.relations ?? {};
    const meta: Record<string, TableMeta> = {};
    const props: Record<string, Record<string, any>> = {};
    for (const t of tables) {
      const key = `${schema}.${t.name}`;
      const m = rels[key] ?? {};
      meta[t.name] = {
        title: m.title ?? '',
        abstract: m.abstract ?? '',
        group: m.group ?? '',
        sort_id: m.sort_id ?? null,
        authentication: typeof m.authentication === 'string' ? m.authentication : '',
      };
      props[t.name] = m.properties ?? {};
    }
    return { tablesMeta: meta, tablesProps: props };
  }, [metaData, tables, schema]);
  // An older server has none of the newer settings: no authentication in the row and no "More".
  const extrasSupported = Object.values(metaData?.relations ?? {}).some((m: any) => 'authentication' in m);

  const saveMeta = async (tableName: string) => {
    const current = tablesMeta[tableName] ?? { title: '', abstract: '', group: '', sort_id: null, authentication: '' };
    const changes = dirtyStore.get()[tableName];
    if (!changes) return;

    const merged = { ...current, ...changes };
    const qualifiedName = `${schema}.${tableName}`;
    setSavingMeta(tableName);
    try {
      await getAdminClient().provisioning.metadata.patchMetaData({
        relations: {
          [qualifiedName]: {
            title: merged.title || null,
            abstract: merged.abstract || null,
            group: merged.group || null,
            sort_id: merged.sort_id,
            ...(merged.authentication ? { authentication: merged.authentication as 'Write' | 'Read/write' | 'None' } : {}),
          },
        },
      });
      message.success(t('tables.metadataUpdatedFor', { name: tableName }));
      metaValues.refresh();
      await invalidateMeta(schema);
      dirtyStore.clear(tableName);
    } catch (e: unknown) {
      message.error(getErrorMessage(e));
    } finally {
      setSavingMeta(null);
    }
  };

  const openPropsModal = (tableName: string) => {
    propsForm.resetFields();
    propsForm.setFieldsValue(tablesProps[tableName] ?? {});
    setPropsModal(tableName);
  };

  const saveProps = async () => {
    if (!propsModal) return;
    const properties = propsForm.getFieldsValue();
    // Strip undefined/null values
    const cleaned: Record<string, any> = {};
    for (const [k, v] of Object.entries(properties)) {
      if (v !== undefined && v !== null && v !== '') cleaned[k] = v;
    }
    const qualifiedName = `${schema}.${propsModal}`;
    setSavingProps(true);
    try {
      await getAdminClient().provisioning.metadata.patchMetaData({
        relations: {
          [qualifiedName]: {
            properties: Object.keys(cleaned).length ? cleaned : null,
          },
        },
      });
      message.success(t('tables.propertiesUpdatedFor', { name: propsModal }));
      invalidateMeta(schema);
      setPropsModal(null);
    } catch (e: unknown) {
      message.error(getErrorMessage(e));
    } finally {
      setSavingProps(false);
    }
  };

  const openBulkModal = () => {
    bulkForm.resetFields();
    bulkPropsForm.resetFields();
    setBulkEnabled({});
    setBulkPropsEnabled({});
    setBulkExtras({});
    setBulkExtrasTicked({});
    setBulkOpen(true);
  };

  const saveBulk = async () => {
    const values = bulkForm.getFieldsValue();
    const enabledKeys = Object.entries(bulkEnabled).filter(([, v]) => v).map(([k]) => k);
    const enabledPropKeys = Object.entries(bulkPropsEnabled).filter(([, v]) => v).map(([k]) => k);

    const extras = bulkValues(extraDefs, bulkExtrasTicked, bulkExtras);

    if (!enabledKeys.length && !enabledPropKeys.length && !Object.keys(extras).length) {
      message.warning(t('tables.noFieldsSelected'));
      return;
    }

    let properties: Record<string, any> | undefined;
    if (enabledPropKeys.length) {
      const propValues = bulkPropsForm.getFieldsValue();
      properties = {};
      for (const key of enabledPropKeys) {
        const v = propValues[key];
        if (v !== undefined && v !== null && v !== '') properties[key] = v;
      }
    }

    const relations: Record<string, any> = {};
    for (const tableName of selectedRows) {
      const patch: Record<string, any> = { ...extras };
      for (const key of enabledKeys) {
        if (key === 'title') patch.title = values.title || null;
        if (key === 'abstract') patch.abstract = values.abstract || null;
        if (key === 'group') patch.group = values.group || null;
        if (key === 'sort_id') patch.sort_id = values.sort_id ?? null;
        if (key === 'authentication' && values.authentication) patch.authentication = values.authentication;
      }
      if (properties !== undefined) {
        // Merge with existing properties for each table
        const existing = tablesProps[tableName] ?? {};
        patch.properties = { ...existing, ...properties };
        if (!Object.keys(patch.properties).length) patch.properties = null;
      }
      relations[`${schema}.${tableName}`] = patch;
    }

    setSavingBulk(true);
    try {
      await getAdminClient().provisioning.metadata.patchMetaData({ relations });
      message.success(t('tables.metadataUpdatedForTables', { count: selectedRows.length }));
      setBulkOpen(false);
      setSelectedRows([]);
      metaValues.refresh();
      invalidateMeta(schema);
    } catch (e: unknown) {
      message.error(getErrorMessage(e));
    } finally {
      setSavingBulk(false);
    }
  };

  const saveMore = async (patch: ExtraValues) => {
    if (!moreTable) return;
    try {
      await getAdminClient().provisioning.metadata.patchMetaData({ relations: { [`${schema}.${moreTable}`]: patch } });
      message.success(t('tables.metadataUpdatedFor', { name: moreTable }));
      metaValues.refresh();
      await invalidateMeta(schema);
      setMoreTable(null);
    } catch (e: unknown) {
      message.error(getErrorMessage(e));
    }
  };

  const handleCreate = async () => {
    const values = await form.validateFields();
    setSaving(true);
    try {
      await getAdminClient().provisioning.tables.postTable(schema, { name: values.name });
      message.success(t('tables.tableCreated', { name: values.name }));
      queryClient.invalidateQueries({ queryKey });
      queryClient.invalidateQueries({ queryKey: SCHEMAS_KEY });
      form.resetFields();
      setCreateOpen(false);
    } catch (e: unknown) {
      message.error(getErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (name: string) => {
    confirmDelete(name, async () => {
      const ctx = {
        queryKey,
        previous: queryClient.getQueryData(queryKey),
      };
      queryClient.setQueryData(queryKey, (old: TableInfo[] | undefined) =>
        old?.filter((t) => t.name !== name));
      try {
        await getAdminClient().provisioning.tables.deleteTable(schema, name);
        message.success(t('tables.tableDeleted', { name }));
        queryClient.invalidateQueries({ queryKey });
        queryClient.invalidateQueries({ queryKey: SCHEMAS_KEY });
      } catch (e: unknown) {
        rollback(ctx);
        message.error(getErrorMessage(e));
      }
    });
  };

  const handleRename = async () => {
    const { name: newName } = await renameForm.validateFields();
    if (!renameTable || newName === renameTable) return;
    setSavingRename(true);
    try {
      await getAdminClient().provisioning.tables.patchTable(schema, renameTable, { name: newName });
      message.success(t('tables.tableRenamed', { name: newName }));
      queryClient.invalidateQueries({ queryKey });
      queryClient.invalidateQueries({ queryKey: SCHEMAS_KEY });
      await invalidateMeta(schema);
      setRenameTable(null);
    } catch (e: unknown) {
      message.error(getErrorMessage(e));
    } finally {
      setSavingRename(false);
    }
  };

  const sortedByMeta = useMemo(() => {
    const filtered = tables.filter((r) => !search || r.name.toLowerCase().includes(search.toLowerCase()));
    return filtered.sort((a, b) => {
      const av = tablesMeta[a.name]?.sort_id ?? null;
      const bv = tablesMeta[b.name]?.sort_id ?? null;
      // Highest sort_id first, as on the map; tables without one last.
      if (av == null && bv == null) return a.name.localeCompare(b.name);
      if (av == null) return 1;
      if (bv == null) return -1;
      return bv - av || a.name.localeCompare(b.name);
    });
  }, [tables, tablesMeta, search]);

  // Local order state to avoid flicker on drag-end
  const [localOrder, setLocalOrder] = useState<string[] | null>(null);

  const sortedTables = useMemo(() => {
    if (!localOrder) return sortedByMeta;
    const byName = new Map(sortedByMeta.map((r) => [r.name, r]));
    return localOrder.map((name) => byName.get(name)).filter(Boolean) as typeof sortedByMeta;
  }, [sortedByMeta, localOrder]);

  // A new array here would re-render every sortable row.
  const sortableItems = useMemo(() => sortedTables.map((r) => r.name), [sortedTables]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );

  // One identity each, so the memoized cells are not rendered again when another row changes.
  const openTable = useStableCallback((name: string) => navigate(`/schemas/${schema}/tables/${name}`));
  const onOpenProps = useStableCallback(openPropsModal);
  const onSaveMeta = useStableCallback(saveMeta);
  const onDelete = useStableCallback(handleDelete);
  const onRename = useStableCallback((name: string) => { setRenameTable(name); renameForm.setFieldsValue({ name }); });

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = sortedTables.findIndex((r) => r.name === active.id);
    const newIndex = sortedTables.findIndex((r) => r.name === over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    // Immediate local reorder to prevent flicker
    const reordered = arrayMove(sortedTables, oldIndex, newIndex);
    setLocalOrder(reordered.map((r) => r.name));

    // Assign sort_id in steps of 10, highest at the top of the list
    const relations: Record<string, { sort_id: number }> = {};
    reordered.forEach((row, i) => {
      relations[`${schema}.${row.name}`] = { sort_id: (reordered.length - i) * 10 };
    });

    try {
      await getAdminClient().provisioning.metadata.patchMetaData({ relations });
      message.success(t('tables.tableOrderUpdated'));
      await invalidateMeta(schema);
    } catch (e: unknown) {
      message.error(getErrorMessage(e));
      await invalidateMeta(schema);
    } finally {
      setLocalOrder(null);
    }
  };

  if (isLoading || metaLoading) return <Spin />;
  if (error) return <Alert type="error" message={String(error)} />;

  return (
    <div>
      {metaError && (
        <Alert type="warning" showIcon style={{ marginBottom: 12 }}
          message={t('tables.metadataLoadFailed')} description={getErrorMessage(metaError)} />
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 12 }}>
      <Input.Search placeholder={t('tables.searchTables')} allowClear onChange={(e) => setSearch(e.target.value)} style={{ flex: '1 1 200px', maxWidth: 300 }} />
      <Space wrap style={{ marginLeft: 'auto', justifyContent: 'flex-end' }}>
        {selectedRows.length > 0 && (
          <Button icon={<EditOutlined />} onClick={openBulkModal}>
            {t('tables.editMetadata', { count: selectedRows.length })}
          </Button>
        )}
        {selectedRows.length > 0 && (
          <Button icon={<LockOutlined />} onClick={() => setPrivOpen(true)}>
            {t('tables.editPrivileges', { count: selectedRows.length })}
          </Button>
        )}
        {viewsQuery.isSuccess && (
          <Button icon={<PlusOutlined />} onClick={() => setCreateViewOpen(true)}>{t('tables.newView')}</Button>
        )}
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>{t('tables.newTable')}</Button>
      </Space>
      </div>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={sortableItems} strategy={verticalListSortingStrategy}>
      <Table
        dataSource={sortedTables}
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
          { title: t('common.name'), dataIndex: 'name', key: 'name', width: 160,
            sorter: (a, b) => a.name.localeCompare(b.name),
            render: (name: string) => <a onClick={() => openTable(name)}>{name}</a>,
          },
          { title: t('common.type'), dataIndex: 'relationType', key: 'relationType', width: 110,
            sorter: (a, b) => a.relationType.localeCompare(b.relationType),
            render: (v: RelationType) => {
              const meta = RELATION_TYPE_META[v] ?? { label: v, color: 'default' };
              return <Tag color={meta.color} style={{ margin: 0 }}>{meta.label}</Tag>;
            },
          },
          // i18n-ignore
          { title: 'Columns', dataIndex: 'columnCount', key: 'columnCount', width: 80,
            sorter: (a, b) => a.columnCount - b.columnCount,
          },
          { title: t('tables.title'), key: 'title', width: 150,
            render: (_: unknown, record: any) => (
              <TextCell store={dirtyStore} name={record.name} field="title" saved={tablesMeta[record.name]?.title ?? ''} />
            ),
          },
          { title: t('tables.abstract'), key: 'abstract', width: 180,
            render: (_: unknown, record: any) => (
              <TextCell store={dirtyStore} name={record.name} field="abstract" saved={tablesMeta[record.name]?.abstract ?? ''} />
            ),
          },
          { title: t('tables.group'), key: 'group', width: 120,
            render: (_: unknown, record: any) => (
              <GroupCell store={dirtyStore} name={record.name} options={metaValues.groups} saved={tablesMeta[record.name]?.group ?? ''} />
            ),
          },
          { title: t('tables.sortId'), key: 'sort_id', width: 80,
            render: (_: unknown, record: any) => (
              <SortIdCell store={dirtyStore} name={record.name} saved={tablesMeta[record.name]?.sort_id ?? null} />
            ),
          },
          // i18n-ignore
          ...(extrasSupported ? [{ title: 'Authentication', key: 'authentication', width: 130,
            render: (_: unknown, record: any) => (
              <AuthenticationCell store={dirtyStore} name={record.name} saved={tablesMeta[record.name]?.authentication ?? ''} />
            ),
          }] : []),
          { title: t('tables.properties'), key: 'properties', width: 90, align: 'center' as const,
            render: (_: unknown, record: any) => <PropertiesCell name={record.name} onOpen={onOpenProps} />,
          },
          { title: t('common.actions'), key: 'actions', width: 220,
            render: (_: unknown, record: any) => (
              <ActionsCell store={dirtyStore} name={record.name} showMore={extrasSupported}
                saving={savingMeta === record.name}
                onMore={setMoreTable} onSave={onSaveMeta} onRename={onRename} onDelete={onDelete} />
            ),
          },
        ]}
      />
        </SortableContext>
      </DndContext>
      <Drawer
        title={t('tables.propertiesTitle', { name: propsModal })}
        open={!!propsModal}
        onClose={() => setPropsModal(null)}
        width={500}
        destroyOnClose
        extra={
          <Button type="primary" onClick={saveProps} loading={savingProps}>
            {t('common.save')}
          </Button>
        }
      >
        <MetaPropertiesForm form={propsForm} />
      </Drawer>
      <Drawer
        title={t('tables.bulkEditMetadata', { count: selectedRows.length })}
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
          <Form.Item label={<Checkbox checked={!!bulkEnabled.title} onChange={(e) => setBulkEnabled((p) => ({ ...p, title: e.target.checked }))}>{t('tables.title')}</Checkbox>} name="title">
            <Input placeholder={t('tables.title')} disabled={!bulkEnabled.title} />
          </Form.Item>
          <Form.Item label={<Checkbox checked={!!bulkEnabled.abstract} onChange={(e) => setBulkEnabled((p) => ({ ...p, abstract: e.target.checked }))}>{t('tables.abstract')}</Checkbox>} name="abstract">
            <Input.TextArea rows={2} placeholder={t('tables.abstract')} disabled={!bulkEnabled.abstract} />
          </Form.Item>
          <Form.Item label={<Checkbox checked={!!bulkEnabled.group} onChange={(e) => setBulkEnabled((p) => ({ ...p, group: e.target.checked }))}>{t('tables.group')}</Checkbox>} name="group">
            <AutoComplete options={metaValues.groups} filterOption={matchesOption} placeholder={t('tables.group')} disabled={!bulkEnabled.group} />
          </Form.Item>
          <Form.Item label={<Checkbox checked={!!bulkEnabled.sort_id} onChange={(e) => setBulkEnabled((p) => ({ ...p, sort_id: e.target.checked }))}>{t('tables.sortId')}</Checkbox>} name="sort_id">
            <InputNumber style={{ width: '100%' }} placeholder={t('tables.sortId')} disabled={!bulkEnabled.sort_id} />
          </Form.Item>
          {extrasSupported && (
            // i18n-ignore
            <Form.Item label={<Checkbox checked={!!bulkEnabled.authentication} onChange={(e) => setBulkEnabled((p) => ({ ...p, authentication: e.target.checked }))}>Authentication</Checkbox>} name="authentication">
              <Select options={AUTHENTICATION_OPTIONS} disabled={!bulkEnabled.authentication} />
            </Form.Item>
          )}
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
                  defs={extraDefs}
                  values={bulkExtras}
                  onChange={(key, v) => setBulkExtras((old) => ({ ...old, [key]: v }))}
                  ticked={bulkExtrasTicked}
                  onTick={(key, on) => setBulkExtrasTicked((old) => ({ ...old, [key]: on }))}
                  tagOptions={metaValues.tags}
                />
              ),
            }]}
          />
        )}
        <div style={{ marginTop: 16, borderTop: '1px solid #f0f0f0', paddingTop: 16 }}>
          <Typography.Text strong style={{ display: 'block', marginBottom: 12 }}>{t('tables.properties')}</Typography.Text>
          <p style={{ marginBottom: 12, color: '#888', fontSize: 13 }}>
            {t('tables.onlyCheckedProperties')}
          </p>
          <MetaPropertiesForm
            form={bulkPropsForm}
            enabledFields={bulkPropsEnabled}
            onEnabledChange={setBulkPropsEnabled}
          />
        </div>
      </Drawer>
      <MetaExtrasDrawer
        title={t('tables.moreTitle', { name: moreTable })}
        open={!!moreTable}
        defs={extraDefs}
        meta={moreTable ? metaData?.relations?.[`${schema}.${moreTable}`] : undefined}
        onClose={() => setMoreTable(null)}
        onSave={saveMore}
        tagOptions={metaValues.tags}
      />
      <BulkPrivilegeModal
        open={privOpen}
        schema={schema}
        tables={selectedRows}
        onClose={() => setPrivOpen(false)}
        onApplied={() => setSelectedRows([])}
      />
      <CreateViewDrawer
        schema={schema}
        open={createViewOpen}
        onClose={() => setCreateViewOpen(false)}
        onCreated={(name) => {
          setCreateViewOpen(false);
          queryClient.invalidateQueries({ queryKey });
          queryClient.invalidateQueries({ queryKey: SCHEMAS_KEY });
          queryClient.invalidateQueries({ queryKey: viewsKey(schema) });
          navigate(`/schemas/${schema}/tables/${name}?tab=view`);
        }}
      />
      <Drawer title={t('tables.createTable')} open={createOpen} onClose={() => setCreateOpen(false)} width={400}
        extra={<Button type="primary" onClick={handleCreate} loading={saving}>{t('common.save')}</Button>}>
        <Form form={form} layout="vertical">
          <Form.Item name="name" label={t('tables.tableName')} rules={[{ required: true }]}>
            <Input />
          </Form.Item>
        </Form>
      </Drawer>
      <Drawer
        title={t('tables.renameTableTitle', { name: renameTable })}
        open={!!renameTable}
        onClose={() => setRenameTable(null)}
        width={400}
        destroyOnClose
        extra={<Button type="primary" onClick={handleRename} loading={savingRename}>{t('tables.rename')}</Button>}
      >
        <Form form={renameForm} layout="vertical">
          <Form.Item name="name" label={t('tables.newName')} rules={[{ required: true, message: t('tables.nameRequired') }]}>
            <Input />
          </Form.Item>
        </Form>
      </Drawer>
    </div>
  );
}

// ──── Sequences ────

function SequencesPanel({ schema }: { schema: string }) {
  const { t } = useTranslation();
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [form] = Form.useForm();

  const { data, isLoading, error } = useQuery({
    queryKey: ['sequences', schema],
    queryFn: async () => {
      return await getAdminClient().provisioning.sequences.getSequence(schema);
    },
    staleTime: 30_000,
  });

  const sequences = data ?? [];

  const handleCreate = async () => {
    const values = await form.validateFields();
    setSaving(true);
    try {
      await getAdminClient().provisioning.sequences.postSequence(schema, values);
      message.success(t('tables.sequenceCreated'));
      queryClient.invalidateQueries({ queryKey: ['sequences', schema] });
      form.resetFields();
      setCreateOpen(false);
    } catch (e: unknown) {
      message.error(getErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (name: string) => {
    confirmDelete(name, async () => {
      try {
        await getAdminClient().provisioning.sequences.deleteSequence(schema, name);
        message.success(t('tables.sequenceDeleted'));
        queryClient.invalidateQueries({ queryKey: ['sequences', schema] });
      } catch (e: unknown) {
        message.error(getErrorMessage(e));
      }
    });
  };

  if (isLoading) return <Spin />;
  if (error) return <Alert type="error" message={String(error)} />;

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <Input.Search placeholder={t('tables.searchSequences')} allowClear onChange={(e) => setSearch(e.target.value)} style={{ flex: '1 1 200px', maxWidth: 300 }} />
        <Space wrap style={{ marginLeft: 'auto', justifyContent: 'flex-end' }}>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>{t('tables.newSequence')}</Button>
        </Space>
      </div>
      <Table
        dataSource={(sequences as any[]).filter((r) => !search || (r.name ?? '').toLowerCase().includes(search.toLowerCase()))}
        rowKey="name"
        size="small"
        pagination={false}
        columns={[
          { title: t('common.name'), dataIndex: 'name', key: 'name',
            sorter: (a: any, b: any) => (a.name ?? '').localeCompare(b.name ?? ''),
          },
          { title: t('tables.dataType'), dataIndex: 'data_type', key: 'data_type',
            sorter: (a: any, b: any) => (a.data_type ?? '').localeCompare(b.data_type ?? ''),
          },
          { title: t('tables.start'), dataIndex: 'start_value', key: 'start' },
          { title: t('tables.increment'), dataIndex: 'increment_by', key: 'increment' },
          { title: t('common.actions'), key: 'actions', width: 80,
            render: (_: unknown, record: any) => (
              <Button size="small" danger icon={<DeleteOutlined />} onClick={() => handleDelete(record.name)} />
            ),
          },
        ]}
      />
      <Drawer title={t('tables.createSequence')} open={createOpen} onClose={() => setCreateOpen(false)} width={400}
        extra={<Button type="primary" onClick={handleCreate} loading={saving}>{t('common.save')}</Button>}>
        <Form form={form} layout="vertical" initialValues={{ data_type: 'bigint', increment_by: 1 }}>
          <Form.Item name="name" label={t('common.name')} rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="data_type" label={t('tables.dataType')}>
            <Select options={[
              // i18n-ignore
              { label: 'smallint', value: 'smallint' },
              // i18n-ignore
              { label: 'integer', value: 'integer' },
              // i18n-ignore
              { label: 'bigint', value: 'bigint' },
            ]} />
          </Form.Item>
          <Form.Item name="start_value" label={t('tables.startValue')}>
            <Input type="number" />
          </Form.Item>
          <Form.Item name="increment_by" label={t('tables.incrementBy')}>
            <Input type="number" />
          </Form.Item>
        </Form>
      </Drawer>
    </div>
  );
}

// ──── Page ────

export default function TableListPage() {
  const { t } = useTranslation();
  const { s: schema } = useParams<{ s: string }>();
  const navigate = useNavigate();

  return (
    <div>
      <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => navigate('/schemas')} style={{ marginBottom: 8 }}>
        {/* i18n-ignore */}Schemas
      </Button>
      <h2>{schema}</h2>
      <Tabs
        defaultActiveKey="tables"
        items={[
          // i18n-ignore
          { key: 'tables', label: 'Tables', children: <TablesPanel schema={schema!} /> },
          // i18n-ignore
          { key: 'sequences', label: 'Sequences', children: <SequencesPanel schema={schema!} /> },
        ]}
      />
    </div>
  );
}
