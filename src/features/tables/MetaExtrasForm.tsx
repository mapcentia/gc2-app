import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Checkbox, Drawer, Input, Select, Switch, Typography } from 'antd';
import type { ValueOption } from '../../hooks/useMetaValues';
import { changedValues, invalidKeys, readValues, type ExtraDef, type ExtraKey, type ExtraValues } from './metaExtras';

const { Text } = Typography;

/**
 * The inputs for a list of extra metadata settings. Each is named as in the API,
 * with a line of help. In bulk mode (`ticked` given) each setting has a tick
 * box and only ticked settings can be filled in.
 */
export function MetaExtrasForm({
  defs,
  values,
  onChange,
  ticked,
  onTick,
  invalid,
  tagOptions,
}: {
  defs: ExtraDef<ExtraKey>[];
  values: ExtraValues;
  onChange: (key: string, value: unknown) => void;
  ticked?: Record<string, boolean>;
  onTick?: (key: string, on: boolean) => void;
  /** The settings whose text cannot be saved as it stands. */
  invalid?: string[];
  /** Tags already in use, offered as suggestions; a new tag can still be typed. */
  tagOptions?: ValueOption[];
}) {
  const { t } = useTranslation();
  const bulk = !!ticked;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {defs.map((d) => {
        const disabled = bulk && !ticked[d.key];
        const name = <Text code>{d.key}</Text>;
        const label = bulk ? (
          <Checkbox checked={!!ticked[d.key]} onChange={(e) => onTick?.(d.key, e.target.checked)}>{name}</Checkbox>
        ) : name;
        const value = values[d.key];
        return (
          <div key={d.key} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {d.kind === 'switch' ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Switch size="small" checked={value === true} disabled={disabled} onChange={(v) => onChange(d.key, v)} />
                {label}
              </div>
            ) : (
              <>
                {label}
                {d.kind === 'tags' ? (
                  <Select
                    mode="tags"
                    options={tagOptions}
                    style={{ width: '100%' }}
                    value={Array.isArray(value) ? (value as string[]) : []}
                    disabled={disabled}
                    onChange={(v) => onChange(d.key, v)}
                  />
                ) : d.kind === 'json' ? (
                  <Input.TextArea
                    autoSize={{ minRows: 2, maxRows: 12 }}
                    style={{ fontFamily: 'monospace' }}
                    spellCheck={false}
                    status={invalid?.includes(d.key) ? 'error' : undefined}
                    value={(value as string) ?? ''}
                    disabled={disabled}
                    onChange={(e) => onChange(d.key, e.target.value)}
                  />
                ) : d.kind === 'textarea' ? (
                  <Input.TextArea
                    autoSize={{ minRows: 2, maxRows: 8 }}
                    value={(value as string) ?? ''}
                    disabled={disabled}
                    onChange={(e) => onChange(d.key, e.target.value)}
                  />
                ) : (
                  <Input value={(value as string) ?? ''} disabled={disabled} onChange={(e) => onChange(d.key, e.target.value)} />
                )}
              </>
            )}
            {invalid?.includes(d.key) && <Text type="danger" style={{ fontSize: 12 }}>{t('tables.metaInvalidJson')}</Text>}
            <Text type="secondary" style={{ fontSize: 12 }}>{t(`tables.metaHelp.${d.key}`)}</Text>
          </div>
        );
      })}
    </div>
  );
}

/**
 * The "More" drawer of one table or column: its extra settings, saved together.
 * Only the settings that were changed are handed to `onSave`.
 */
export function MetaExtrasDrawer({
  title,
  open,
  defs,
  meta,
  onClose,
  onSave,
  tagOptions,
}: {
  title: string;
  open: boolean;
  defs: ExtraDef<ExtraKey>[];
  /** The relation's or the column's metadata as read from the server. */
  meta: Record<string, unknown> | undefined;
  onClose: () => void;
  onSave: (patch: ExtraValues) => Promise<void>;
  tagOptions?: ValueOption[];
}) {
  const { t } = useTranslation();
  const [before, setBefore] = useState<ExtraValues>({});
  const [values, setValues] = useState<ExtraValues>({});
  const [saving, setSaving] = useState(false);

  // Start from the stored values each time the drawer opens.
  useEffect(() => {
    if (!open) return;
    const read = readValues(defs, meta);
    setBefore(read);
    setValues(read);
    // `meta` and `defs` are read at the moment of opening only, so a refetch does not wipe what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const patch = changedValues(defs, before, values);
  const invalid = invalidKeys(defs, before, values);
  const save = async () => {
    if (!patch || invalid.length) return;
    setSaving(true);
    try {
      await onSave(patch);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      title={title}
      open={open}
      onClose={onClose}
      width={500}
      extra={
        <Button type="primary" onClick={save} loading={saving} disabled={!patch || invalid.length > 0}>
          {t('common.save')}
        </Button>
      }
    >
      <MetaExtrasForm defs={defs} values={values} invalid={invalid} tagOptions={tagOptions} onChange={(key, v) => setValues((old) => ({ ...old, [key]: v }))} />
    </Drawer>
  );
}
