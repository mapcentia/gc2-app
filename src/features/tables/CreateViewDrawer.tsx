import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Checkbox, Drawer, Form, Input } from 'antd';
import { message } from '../../utils/message';
import { getErrorMessage } from '../../baas/adminClient';
import CodeEditor from '../../components/CodeEditor';
import { createView } from './views';

interface Props {
  schema: string;
  open: boolean;
  onClose: () => void;
  /** Called with the new view's name once it exists. */
  onCreated: (name: string, materialized: boolean) => void;
}

export default function CreateViewDrawer({ schema, open, onClose, onCreated }: Props) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [definition, setDefinition] = useState('');
  const [materialized, setMaterialized] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async () => {
    setSaving(true);
    setError(null);
    try {
      const created = name.trim();
      await createView(schema, { name: created, definition, materialized });
      message.success(t('tables.viewCreated', { name: created }));
      setName('');
      setDefinition('');
      setMaterialized(false);
      onCreated(created, materialized);
    } catch (e) {
      // Kept on screen: for a faulty SELECT the message is PostgreSQL's own.
      setError(getErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      title={t('tables.createView')}
      open={open}
      onClose={onClose}
      width={640}
      extra={
        <Button type="primary" onClick={handleCreate} loading={saving} disabled={!name.trim() || !definition.trim()}>
          {t('common.save')}
        </Button>
      }
    >
      <Form layout="vertical">
        <Form.Item label={t('common.name')} required>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Form.Item>
        <Form.Item label={t('tables.viewDefinition')} required help={t('tables.viewSelectHelp')}>
          <CodeEditor value={definition} onChange={setDefinition} language="sql" height="260px" />
        </Form.Item>
        <Form.Item help={t('tables.viewMaterializedHelp')}>
          <Checkbox checked={materialized} onChange={(e) => setMaterialized(e.target.checked)}>
            {/* i18n-ignore */}
            Materialized view
          </Checkbox>
        </Form.Item>
        {error && <Alert type="error" showIcon message={error} />}
      </Form>
    </Drawer>
  );
}
