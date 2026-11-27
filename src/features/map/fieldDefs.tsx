import { Fragment, useRef, useState } from 'react';
import type { SyntheticEvent } from 'react';
import i18n from '../../i18n';
import { AutoComplete, Button, ColorPicker, Dropdown, Input, InputNumber, Select, Space, Switch, Tooltip, Typography } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { bracketQuery, insertField, suggest } from './fieldNames';
import { useLayerFields } from './layerColumns';
import { symbolShape, type MapSymbol } from './symbols';
import { useMapSymbols } from './useMapSymbols';

export interface FieldDef {
  key: string;
  label: string;
  /** numberOrField: a number, or one of the layer's numeric fields. fieldText: text with "[field]" references. */
  input: 'text' | 'number' | 'color' | 'select' | 'switch' | 'numberOrField' | 'fieldText' | 'symbol';
  options?: string[];
}

const asText = (value: unknown) => (typeof value === 'number' ? String(value) : typeof value === 'string' ? value : '');

/** Free text that suggests the layer's numeric fields; the field name is stored as it is, without brackets. */
function NumberOrFieldInput({ value, onChange }: { value: unknown; onChange: (v: unknown) => void }) {
  const { numeric } = useLayerFields();
  const text = asText(value);
  return (
    <AutoComplete
      size="small"
      style={{ width: '100%' }}
      allowClear
      value={text}
      options={suggest(numeric, text).map((n) => ({ value: n }))}
      onChange={(v) => onChange(v ?? '')}
    />
  );
}

const SYMBOL_BOX = 14;

/** The symbol's shape in the text colour, or an empty box so the names line up. */
function SymbolDrawing({ symbol }: { symbol: MapSymbol }) {
  const shape = symbolShape(symbol, SYMBOL_BOX);
  const paint = shape?.filled
    ? { fill: 'currentColor' }
    : { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5 };
  return (
    <svg width={SYMBOL_BOX} height={SYMBOL_BOX} viewBox={`0 0 ${SYMBOL_BOX} ${SYMBOL_BOX}`} aria-hidden style={{ flex: 'none' }}>
      {shape?.kind === 'path' && <path d={shape.d} {...paint} />}
      {shape?.kind === 'ellipse' && <ellipse cx={shape.cx} cy={shape.cy} rx={shape.rx} ry={shape.ry} {...paint} />}
    </svg>
  );
}

/** Free text that suggests the mapfile's symbols; an image URL or "[field]" can still be typed. */
function SymbolInput({ value, onChange }: { value: unknown; onChange: (v: unknown) => void }) {
  const symbols = useMapSymbols();
  const text = asText(value);
  const offered = new Set(suggest(symbols.map((s) => s.name), text));
  return (
    <AutoComplete
      size="small"
      style={{ width: '100%' }}
      allowClear
      value={text}
      options={symbols
        .filter((s) => offered.has(s.name))
        .map((s) => ({
          value: s.name,
          label: (
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <SymbolDrawing symbol={s} />
              {s.name}
            </span>
          ),
        }))}
      onChange={(v) => onChange(v ?? '')}
    />
  );
}

/**
 * Label text such as "Plan: [plannr] [plannavn]". A field is put in at the cursor,
 * from the button's list or from the list that opens when "[" is typed.
 */
function FieldTextInput({ value, onChange }: { value: unknown; onChange: (v: unknown) => void }) {
  const { label } = useLayerFields();
  const text = asText(value);
  // Where the cursor was last seen in the box; the button takes focus away before it is used.
  const selection = useRef<[number, number] | null>(null);
  const [cursor, setCursor] = useState(text.length);
  const box = useRef<HTMLDivElement>(null);

  const track = (e: SyntheticEvent) => {
    const el = e.target as HTMLInputElement;
    if (typeof el.selectionStart !== 'number') return;
    selection.current = [el.selectionStart, el.selectionEnd ?? el.selectionStart];
    setCursor(el.selectionStart);
  };
  const moveCursor = (to: number) => {
    selection.current = [to, to];
    setCursor(to);
    requestAnimationFrame(() => {
      const el = box.current?.querySelector('input');
      el?.focus();
      el?.setSelectionRange(to, to);
    });
  };

  const typed = bracketQuery(text, cursor);
  // Each option's value is the whole text with that field put in, so choosing one needs no special handling.
  const completions =
    typed === null
      ? []
      : suggest(label, typed).map((n) => {
          const done = insertField(text, cursor, cursor, n);
          return { value: done.text, label: `[${n}]`, cursor: done.cursor };
        });

  const insertFromButton = (name: string) => {
    const [start, end] = selection.current ?? [text.length, text.length];
    const done = insertField(text, Math.min(start, text.length), Math.min(end, text.length), name);
    onChange(done.text);
    moveCursor(done.cursor);
  };

  return (
    <div ref={box}>
      <Space.Compact style={{ width: '100%' }}>
        <AutoComplete
          size="small"
          style={{ width: '100%' }}
          value={text}
          options={completions}
          onChange={(v) => onChange(v ?? '')}
          onSelect={(_v, option) => moveCursor(option.cursor)}
          onKeyUp={track}
          onClick={track}
          onBlur={track}
        />
        {label.length > 0 && (
          <Dropdown
            trigger={['click']}
            menu={{
              style: { maxHeight: 280, overflowY: 'auto' },
              items: label.map((n) => ({ key: n, label: n })),
              onClick: ({ key }) => insertFromButton(key),
            }}
          >
            <Tooltip title={i18n.t('map.insertField')}>
              <Button size="small" icon={<PlusOutlined />} />
            </Tooltip>
          </Dropdown>
        )}
      </Space.Compact>
    </div>
  );
}

export function FieldInput({
  def,
  value,
  onChange,
}: {
  def: FieldDef;
  value: unknown;
  onChange: (v: unknown) => void;
}) {
  switch (def.input) {
    case 'numberOrField':
      return <NumberOrFieldInput value={value} onChange={onChange} />;
    case 'fieldText':
      return <FieldTextInput value={value} onChange={onChange} />;
    case 'symbol':
      return <SymbolInput value={value} onChange={onChange} />;
    case 'color':
      return (
        <ColorPicker
          size="small"
          allowClear
          value={typeof value === 'string' && value ? value : null}
          onChange={(c) => onChange(c.toHexString())}
          onClear={() => onChange('')}
        />
      );
    case 'number':
      return (
        <InputNumber
          size="small"
          style={{ width: '100%' }}
          // GC2 returns these as strings or as numbers, depending on how they were stored.
          value={
            typeof value === 'number' ? value : typeof value === 'string' && value !== '' ? Number(value) : null
          }
          onChange={(v) => onChange(v === null ? '' : String(v))}
        />
      );
    case 'select':
      return (
        <Select
          size="small"
          style={{ width: '100%' }}
          allowClear
          value={(value as string) || undefined}
          options={(def.options ?? []).map((o) => ({ label: o, value: o }))}
          onChange={(v) => onChange(v ?? '')}
        />
      );
    case 'switch':
      return <Switch size="small" checked={!!value} onChange={(v) => onChange(v)} />;
    default:
      return (
        <Input
          size="small"
          value={(value as string) ?? ''}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }
}

export function FieldGrid({
  fields,
  entity,
  onChange,
}: {
  fields: FieldDef[];
  entity: Record<string, unknown>;
  onChange: (patch: Record<string, unknown>) => void;
}) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '140px 1fr',
        gap: '6px 8px',
        alignItems: 'center',
      }}
    >
      {fields.map((f) => (
        <Fragment key={f.key}>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {f.label}
          </Typography.Text>
          <FieldInput def={f} value={entity[f.key]} onChange={(v) => onChange({ [f.key]: v })} />
        </Fragment>
      ))}
    </div>
  );
}

export const STYLE_FIELDS: FieldDef[] = [
  { key: 'name', label: 'Name', input: 'text' },
  { key: 'color', label: 'Fill color', input: 'color' },
  { key: 'outlinecolor', label: 'Outline color', input: 'color' },
  { key: 'width', label: 'Line width', input: 'numberOrField' },
  { key: 'symbol', label: 'Symbol', input: 'symbol' },
  { key: 'size', label: 'Size', input: 'numberOrField' },
  { key: 'angle', label: 'Angle', input: 'numberOrField' },
  { key: 'gap', label: 'Gap', input: 'number' },
  { key: 'opacity', label: 'Opacity (0-100)', input: 'number' },
  { key: 'pattern', label: 'Dash pattern', input: 'text' },
  { key: 'linecap', label: 'Line cap', input: 'select', options: ['round', 'butt', 'square'] },
  {
    key: 'geomtransform',
    label: 'Geom transform',
    input: 'select',
    options: ['bbox', 'centroid', 'end', 'labelpnt', 'labelpoly', 'start', 'vertices'],
  },
  { key: 'minsize', label: 'Min size', input: 'number' },
  { key: 'maxsize', label: 'Max size', input: 'number' },
  { key: 'offsetx', label: 'Offset X', input: 'numberOrField' },
  { key: 'offsety', label: 'Offset Y', input: 'numberOrField' },
  { key: 'polaroffsetr', label: 'Polar offset radius', input: 'numberOrField' },
  { key: 'polaroffsetd', label: 'Polar offset angle', input: 'numberOrField' },
];

export const LABEL_FIELDS: FieldDef[] = [
  { key: 'name', label: 'Name', input: 'text' },
  { key: 'on', label: 'Enabled', input: 'switch' },
  { key: 'text', label: 'Text', input: 'fieldText' },
  { key: 'expression', label: 'Expression', input: 'text' },
  { key: 'font', label: 'Font', input: 'text' },
  {
    key: 'fontweight',
    label: 'Font weight',
    input: 'select',
    options: ['normal', 'bold', 'italic', 'bolditalic'],
  },
  { key: 'size', label: 'Size', input: 'numberOrField' },
  { key: 'color', label: 'Color', input: 'color' },
  { key: 'outlinecolor', label: 'Outline color', input: 'color' },
  {
    key: 'position',
    label: 'Position',
    input: 'select',
    options: ['auto', 'ul', 'uc', 'ur', 'cl', 'cc', 'cr', 'll', 'lc', 'lr'],
  },
  { key: 'buffer', label: 'Buffer', input: 'number' },
  { key: 'repeatdistance', label: 'Repeat distance', input: 'number' },
  { key: 'angle', label: 'Angle', input: 'numberOrField' },
  { key: 'backgroundcolor', label: 'Background color', input: 'color' },
  { key: 'backgroundpadding', label: 'Background padding', input: 'number' },
  { key: 'offsetx', label: 'Offset X', input: 'text' },
  { key: 'offsety', label: 'Offset Y', input: 'text' },
  { key: 'force', label: 'Force placement', input: 'switch' },
  { key: 'minscaledenom', label: 'Min scale denom', input: 'number' },
  { key: 'maxscaledenom', label: 'Max scale denom', input: 'number' },
  { key: 'maxsize', label: 'Max size', input: 'number' },
  { key: 'minfeaturesize', label: 'Min feature size', input: 'text' },
];

export const CLASS_FIELDS: FieldDef[] = [
  { key: 'name', label: 'Name', input: 'text' },
  { key: 'expression', label: 'Expression', input: 'text' },
  { key: 'minscaledenom', label: 'Min scale denom', input: 'number' },
  { key: 'maxscaledenom', label: 'Max scale denom', input: 'number' },
  { key: 'leader', label: 'Leader line', input: 'switch' },
  { key: 'leader_gridstep', label: 'Leader grid step', input: 'number' },
  { key: 'leader_maxdistance', label: 'Leader max distance', input: 'number' },
  { key: 'leader_color', label: 'Leader color', input: 'color' },
];

export const LAYER_PROP_GROUPS: { title: string; fields: FieldDef[] }[] = [
  {
    title: i18n.t('map.groupRendering'),
    fields: [
      { key: 'opacity', label: 'Opacity (0-100)', input: 'number' },
      {
        key: 'geotype',
        label: 'Geometry type',
        input: 'select',
        options: ['Default', 'POINT', 'LINE', 'POLYGON'],
      },
      {
        key: 'format',
        label: 'Tile format',
        input: 'select',
        options: ['PNG', 'jpeg_low', 'jpeg_medium', 'jpeg_high'],
      },
      { key: 'offsite', label: 'Offsite color', input: 'color' },
      { key: 'polyline_no_clip', label: 'Polyline no clip', input: 'switch' },
    ],
  },
  {
    title: i18n.t('map.groupScaleLimits'),
    fields: [
      { key: 'minscaledenom', label: 'Min scale denom', input: 'number' },
      { key: 'maxscaledenom', label: 'Max scale denom', input: 'number' },
      { key: 'symbolscaledenom', label: 'Symbol scale denom', input: 'number' },
    ],
  },
  {
    title: i18n.t('map.groupLabels'),
    fields: [
      { key: 'label_column', label: 'Label column', input: 'text' },
      { key: 'label_min_scale', label: 'Label min scale', input: 'number' },
      { key: 'label_max_scale', label: 'Label max scale', input: 'number' },
      { key: 'label_no_clip', label: 'Label no clip', input: 'switch' },
    ],
  },
  {
    title: i18n.t('map.groupTheming'),
    fields: [
      { key: 'theme_column', label: 'Theme column', input: 'text' },
      { key: 'cluster', label: 'Cluster distance', input: 'number' },
    ],
  },
  {
    title: i18n.t('map.groupCaching'),
    fields: [
      { key: 'meta_tiles', label: 'Meta tiles', input: 'number' },
      { key: 'meta_buffer', label: 'Meta buffer', input: 'number' },
      { key: 'auto_expire', label: 'Auto expire', input: 'number' },
    ],
  },
];
