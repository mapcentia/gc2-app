import { lazy } from 'react';
import type { RouteObject } from 'react-router-dom';

const LoginPage = lazy(() => import('./auth/LoginPage'));
const CallbackPage = lazy(() => import('./auth/CallbackPage'));
const AppLayout = lazy(() => import('./layout/AppLayout'));
const DashboardPage = lazy(() => import('./features/dashboard/DashboardPage'));
const SchemaListPage = lazy(() => import('./features/schemas/SchemaListPage'));
const TableListPage = lazy(() => import('./features/tables/TableListPage'));
const TableDetailPage = lazy(() => import('./features/tables/TableDetailPage'));
const SqlConsolePage = lazy(() => import('./features/sql/SqlConsolePage'));
const RpcListPage = lazy(() => import('./features/rpc/RpcListPage'));
const RpcFormPage = lazy(() => import('./features/rpc/RpcFormPage'));
const FunctionListPage = lazy(() => import('./features/functions/FunctionListPage'));
const FunctionFormPage = lazy(() => import('./features/functions/FunctionFormPage'));
const GraphqlExplorerPage = lazy(() => import('./features/graphql/GraphqlExplorerPage'));
const RealtimePage = lazy(() => import('./features/realtime/RealtimePage'));
const UserListPage = lazy(() => import('./features/users/UserListPage'));
const ClientListPage = lazy(() => import('./features/clients/ClientListPage'));
const RuleListPage = lazy(() => import('./features/rules/RuleListPage'));
const MetadataEditorPage = lazy(() => import('./features/metadata/MetadataEditorPage'));
const FileImportPage = lazy(() => import('./features/import/FileImportPage'));
const GitCommitPage = lazy(() => import('./features/git/GitCommitPage'));
const MapPage = lazy(() => import('./features/map/MapPage'));
const OgcServicesPage = lazy(() => import('./features/ogc/OgcServicesPage'));
const TileCachePage = lazy(() => import('./features/ogc/TileCachePage'));
const KeyValuePage = lazy(() => import('./features/keyvalue/KeyValuePage'));
const ConfigurationsPage = lazy(() => import('./features/configurations/ConfigurationsPage'));
const WorkflowPage = lazy(() => import('./features/workflow/WorkflowPage'));
const SnapshotsPage = lazy(() => import('./features/snapshots/SnapshotsPage'));
const SchedulerPage = lazy(() => import('./features/scheduler/SchedulerPage'));
const TileSeederPage = lazy(() => import('./features/tileseeder/TileSeederPage'));
const SearchPage = lazy(() => import('./features/search/SearchPage'));

const ProtectedRoute = lazy(() => import('./auth/ProtectedRoute'));

// Spike: TanStack DB client-first prototype (PR6)
const SpikeLayout = lazy(() => import('./spike/SpikeLayout'));
const SpikeSchemaPage = lazy(() => import('./spike/SpikeSchemaPage'));
const SpikeTablePage = lazy(() => import('./spike/SpikeTablePage'));

export const routes: RouteObject[] = [
  { path: '/login', element: <LoginPage /> },
  { path: '/callback', element: <CallbackPage /> },
  {
    path: '/',
    element: (
      <ProtectedRoute>
        <AppLayout />
      </ProtectedRoute>
    ),
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'schemas', element: <SchemaListPage /> },
      { path: 'schemas/:s', element: <TableListPage /> },
      { path: 'schemas/:s/tables/:t', element: <TableDetailPage /> },
      { path: 'sql', element: <SqlConsolePage /> },
      { path: 'rpc', element: <RpcListPage /> },
      { path: 'rpc/:method', element: <RpcFormPage /> },
      { path: 'functions', element: <FunctionListPage /> },
      { path: 'functions/:name', element: <FunctionFormPage /> },
      { path: 'graphql', element: <GraphqlExplorerPage /> },
      { path: 'realtime', element: <RealtimePage /> },
      { path: 'ogc', element: <OgcServicesPage /> },
      { path: 'tilecache', element: <TileCachePage /> },
      { path: 'keyvalue', element: <KeyValuePage /> },
      { path: 'search', element: <SearchPage /> },
      { path: 'users', element: <UserListPage /> },
      { path: 'clients', element: <ClientListPage /> },
      { path: 'rules', element: <RuleListPage /> },
      { path: 'snapshots', element: <SnapshotsPage /> },
      { path: 'scheduler', element: <SchedulerPage /> },
      { path: 'tileseeder', element: <TileSeederPage /> },
      { path: 'metadata', element: <MetadataEditorPage /> },
      { path: 'import', element: <FileImportPage /> },
      { path: 'git', element: <GitCommitPage /> },
      { path: 'configurations', element: <ConfigurationsPage /> },
      { path: 'workflow', element: <WorkflowPage /> },
      { path: 'map', element: <MapPage /> },
    ],
  },
  // Spike: client-first prototype with TanStack DB (PR6)
  // Isolated routes — no impact on production pages
  {
    path: '/spike',
    element: (
      <ProtectedRoute>
        <SpikeLayout />
      </ProtectedRoute>
    ),
    children: [
      { path: 'schemas', element: <SpikeSchemaPage /> },
      { path: 'schemas/:s', element: <SpikeTablePage /> },
    ],
  },
];
