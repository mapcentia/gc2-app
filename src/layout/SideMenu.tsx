import { Menu } from 'antd';
import { useEffect, useRef } from 'react';
import {
  CameraOutlined,
  FieldTimeOutlined, BuildOutlined,
  DashboardOutlined,
  DatabaseOutlined,
  TableOutlined,
  CodeOutlined,
  ApiOutlined,
  FunctionOutlined,
  CodeSandboxOutlined,
  UserOutlined,
  KeyOutlined,
  SafetyOutlined,
  FileTextOutlined,
  CloudUploadOutlined,
  BranchesOutlined,
  EnvironmentOutlined,
  ThunderboltOutlined,
  GlobalOutlined,
  AppstoreOutlined,
  TagsOutlined,
  ControlOutlined, AuditOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';

/** Pages only the database owner can use (the API answers 403 SUPER_USER_ONLY to sub-users). */
const SUPER_USER_ONLY = new Set(['/configurations']);

const items = [
  { type: 'group' as const, label: 'Overview', children: [
    { key: '/', icon: <DashboardOutlined />, label: 'Dashboard' },
  ]},
  { type: 'group' as const, label: 'Schema', children: [
    { key: '/schemas', icon: <DatabaseOutlined />, label: 'Schemas' },
  ]},
  { type: 'group' as const, label: 'Visualization', children: [
    { key: '/map', icon: <EnvironmentOutlined />, label: 'Map' },
  ]},
  { type: 'group' as const, label: 'Data', children: [
    { key: '/sql', icon: <CodeOutlined />, label: 'SQL Console' },
    { key: '/graphql', icon: <ApiOutlined />, label: 'GraphQL Explorer' },
    { key: '/realtime', icon: <ThunderboltOutlined />, label: 'Realtime' },
    { key: '/keyvalue', icon: <TagsOutlined />, label: 'Key/Value' },
    { key: '/search', icon: <SearchOutlined />, label: 'Search' },
    { key: '/ogc', icon: <GlobalOutlined />, label: 'OGC Services' },
    { key: '/tilecache', icon: <AppstoreOutlined />, label: 'Tile Cache' },
  ]},
  { type: 'group' as const, label: 'API', children: [
    { key: '/rpc', icon: <FunctionOutlined />, label: 'JSON-RPC Methods' },
    { key: '/functions', icon: <CodeSandboxOutlined />, label: 'Functions' },
  ]},
  { type: 'group' as const, label: 'Access', children: [
    { key: '/users', icon: <UserOutlined />, label: 'Users' },
    { key: '/clients', icon: <KeyOutlined />, label: 'OAuth Clients' },
    { key: '/rules', icon: <SafetyOutlined />, label: 'Rules' },
  ]},
  { type: 'group' as const, label: 'Tools', children: [
    { key: '/snapshots', icon: <CameraOutlined />, label: 'Snapshots' },
    { key: '/scheduler', icon: <FieldTimeOutlined />, label: 'Scheduler' },
    { key: '/tileseeder', icon: <BuildOutlined />, label: 'Tile Seeder' },
    { key: '/metadata', icon: <FileTextOutlined />, label: 'Metadata' },
    { key: '/import', icon: <CloudUploadOutlined />, label: 'File Import' },
    { key: '/git', icon: <BranchesOutlined />, label: 'Git Commit' },
    { key: '/configurations', icon: <ControlOutlined />, label: 'Configurations' },
    { key: '/workflow', icon: <AuditOutlined />, label: 'Workflow' },
  ]},
];

const sectionKeys = items
  .flatMap((g) => g.children.map((c) => c.key as string))
  .filter((k) => k !== '/')
  .sort((a, b) => b.length - a.length);

function findSection(pathname: string): string | undefined {
  for (const key of sectionKeys) {
    if (pathname === key || pathname.startsWith(key + '/')) return key;
  }
  return pathname === '/' ? '/' : undefined;
}

export default function SideMenu() {
  const navigate = useNavigate();
  const location = useLocation();
  const lastPathBySection = useRef<Record<string, string>>({});
  const { user } = useAuth();
  const visibleItems = user?.superUser === true
    ? items
    : items.map((g) => ({ ...g, children: g.children.filter((c) => !SUPER_USER_ONLY.has(c.key)) }));

  useEffect(() => {
    const section = findSection(location.pathname);
    if (section) {
      lastPathBySection.current[section] = location.pathname + location.search;
    }
  }, [location.pathname, location.search]);

  const handleClick = ({ key }: { key: string }) => {
    navigate(lastPathBySection.current[key] ?? key);
  };

  return (
    <Menu
      mode="inline"
      selectedKeys={[findSection(location.pathname) ?? location.pathname]}
      items={visibleItems}
      onClick={handleClick}
      style={{ borderRight: 0 }}
    />
  );
}
