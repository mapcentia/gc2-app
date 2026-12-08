import { Drawer } from 'antd';
import { AgentChat } from '@mapcentia/gc2-agent-ui';
import '@mapcentia/gc2-agent-ui/styles.css';
import { queryClient } from '../data/queryClient';
import { bumpWmsRefresh } from '../features/map/mapStore';
import { lang } from '../i18n';
import { useTheme } from '../theme/ThemeProvider';
import { agentStore, closeAgent, useAgentStore } from './agentStore';
import { getAgentContext } from './agentContext';
import { getAgentAccessToken } from './agentToken';

/** Agent backend; relative default is proxied (Vite dev proxy / reverse proxy). */
const AGENT_ENDPOINT = import.meta.env.VITE_AGENT_ENDPOINT || '/agent/api/chat';

const LAYER_TOOL = /Layer|Style|Label|Class/;
const WRITE_TOOL = /^(post|patch|delete)[A-Z]/;
/** Tools the server classifies as read-only despite matching WRITE_TOOL's naming convention. */
const READ_EXTRA = new Set(['postSql']);
const isWriteTool = (name: string) => !READ_EXTRA.has(name) && WRITE_TOOL.test(name);

export default function AgentDrawer() {
  const { open, messages } = useAgentStore();
  const { resolved } = useTheme();

  return (
    <Drawer
      // i18n-ignore
      title="GC2 Agent"
      placement="right"
      width={480}
      open={open}
      onClose={closeAgent}
      mask={false}
      styles={{ body: { padding: 0 } }}
      destroyOnClose={false}
    >
      <div data-ca-theme={resolved} style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
        <AgentChat
          endpoint={AGENT_ENDPOINT}
          getToken={getAgentAccessToken}
          getContext={getAgentContext}
          initialMessages={messages}
          onMessagesChange={(m) => agentStore.set({ messages: m })}
          onToolExecuted={(name) => {
            if (!isWriteTool(name)) return;
            queryClient.invalidateQueries();
            if (LAYER_TOOL.test(name)) bumpWmsRefresh();
          }}
          locale={lang}
        />
      </div>
    </Drawer>
  );
}
