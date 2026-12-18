import { AppProvider, useApp } from './context/AppContext';
import { WorkspaceLayout } from './layouts/WorkspaceLayout';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { ChatDocumentsPage } from './pages/ChatDocumentsPage';
import { ChunkExplorerPage } from './pages/ChunkExplorerPage';
import { DashboardPage } from './pages/DashboardPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { EmbeddingStudioPage } from './pages/EmbeddingStudioPage';
import { ProcessingStudioPage } from './pages/ProcessingStudioPage';
import { RagEvaluationPage } from './pages/RagEvaluationPage';
import { SemanticSearchPage } from './pages/SemanticSearchPage';
import { SettingsPage } from './pages/SettingsPage';
import { SourceInspectorPage } from './pages/SourceInspectorPage';
import { VectorDatabasePage } from './pages/VectorDatabasePage';

function ActivePageRenderer() {
  const { activePage } = useApp();

  switch (activePage) {
    case 'dashboard':
      return <DashboardPage />;
    case 'documents':
      return <DocumentsPage />;
    case 'processing':
      return <ProcessingStudioPage />;
    case 'chunks':
      return <ChunkExplorerPage />;
    case 'embeddings':
      return <EmbeddingStudioPage />;
    case 'vectors':
      return <VectorDatabasePage />;
    case 'search':
      return <SemanticSearchPage />;
    case 'chat':
      return <ChatDocumentsPage />;
    case 'inspector':
      return <SourceInspectorPage />;
    case 'evaluation':
      return <RagEvaluationPage />;
    case 'analytics':
      return <AnalyticsPage />;
    case 'settings':
      return <SettingsPage />;
    default:
      return <DashboardPage />;
  }
}

export default function App() {
  return (
    <AppProvider>
      <WorkspaceLayout>
        <ActivePageRenderer />
      </WorkspaceLayout>
    </AppProvider>
  );
}
