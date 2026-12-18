import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../services/api';
import type {
  AppSettings,
  DocumentRecord,
  HealthResponse,
  NavPageId,
  SourceInspectionTarget,
} from '../types/index';

interface AppContextValue {
  activePage: NavPageId;
  setActivePage: (page: NavPageId) => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (v: boolean) => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  settings: AppSettings | null;
  capabilities: {
    geminiConfigured: boolean;
    qdrantConfigured: boolean;
    generationModels: Array<{ id: string; label: string; tier: string }>;
    embeddingModels: Array<{ id: string; label: string; provider: string; defaultDimensions: number }>;
  } | null;
  health: HealthResponse | null;
  documents: DocumentRecord[];
  selectedDocId: string | null;
  setSelectedDocId: (id: string | null) => void;
  inspectionTarget: SourceInspectionTarget | null;
  openSourceInspector: (target: SourceInspectionTarget) => void;
  refreshAll: () => Promise<void>;
  updateAppSettings: (partial: Partial<AppSettings>) => Promise<void>;
  isLoadingInitial: boolean;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [activePage, setActivePage] = useState<NavPageId>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('documind_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [capabilities, setCapabilities] = useState<AppContextValue['capabilities']>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [inspectionTarget, setInspectionTarget] = useState<SourceInspectionTarget | null>(null);
  const [isLoadingInitial, setIsLoadingInitial] = useState(true);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('documind_theme', theme);
  }, [theme]);

  const refreshAll = useCallback(async () => {
    try {
      const [healthRes, settingsRes, docsRes] = await Promise.all([
        api.getHealth(),
        api.getSettings(),
        api.getDocuments(),
      ]);
      setHealth(healthRes);
      setSettings(settingsRes.settings);
      setCapabilities(settingsRes.capabilities);
      setDocuments(docsRes.documents);
      if (!selectedDocId && docsRes.documents.length > 0) {
        setSelectedDocId(docsRes.documents[0].id);
      }
    } catch {
      // Handled gracefully by individual views
    } finally {
      setIsLoadingInitial(false);
    }
  }, [selectedDocId]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'light' ? 'dark' : 'light';
      void api.updateSettings({ theme: next }).catch(() => undefined);
      return next;
    });
  }, []);

  const updateAppSettings = useCallback(async (partial: Partial<AppSettings>) => {
    const res = await api.updateSettings(partial);
    setSettings(res.settings);
    if (partial.theme) {
      setTheme(partial.theme);
    }
    const h = await api.getHealth();
    setHealth(h);
  }, []);

  const openSourceInspector = useCallback((target: SourceInspectionTarget) => {
    setInspectionTarget(target);
    setSelectedDocId(target.documentId);
    setActivePage('inspector');
  }, []);

  return (
    <AppContext.Provider
      value={{
        activePage,
        setActivePage,
        sidebarCollapsed,
        setSidebarCollapsed,
        theme,
        toggleTheme,
        settings,
        capabilities,
        health,
        documents,
        selectedDocId,
        setSelectedDocId,
        inspectionTarget,
        openSourceInspector,
        refreshAll,
        updateAppSettings,
        isLoadingInitial,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
