import React, { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Boxes,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Database,
  FileSearch,
  FlaskConical,
  FolderOpen,
  LayoutDashboard,
  Menu,
  MessageSquareText,
  Moon,
  Search,
  Settings,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import { DocuMindLogo } from '../components/Logo';
import { useApp } from '../context/AppContext';
import type { NavPageId } from '../types/index';

interface NavItem {
  id: NavPageId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'Workspace' | 'RAG Pipeline' | 'Insights & Config';
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Workspace' },
  { id: 'documents', label: 'Document Library', icon: FolderOpen, group: 'Workspace' },
  { id: 'chat', label: 'Chat With Documents', icon: MessageSquareText, group: 'Workspace' },
  { id: 'search', label: 'Semantic Search', icon: Search, group: 'Workspace' },
  { id: 'inspector', label: 'Source Inspector', icon: FileSearch, group: 'Workspace' },
  { id: 'processing', label: 'Processing Studio', icon: Cpu, group: 'RAG Pipeline' },
  { id: 'chunks', label: 'Chunk Explorer', icon: Boxes, group: 'RAG Pipeline' },
  { id: 'embeddings', label: 'Embedding Studio', icon: BookOpen, group: 'RAG Pipeline' },
  { id: 'vectors', label: 'Vector Database', icon: Database, group: 'RAG Pipeline' },
  { id: 'evaluation', label: 'RAG Evaluation', icon: FlaskConical, group: 'Insights & Config' },
  { id: 'analytics', label: 'Analytics', icon: BarChart3, group: 'Insights & Config' },
  { id: 'settings', label: 'Settings', icon: Settings, group: 'Insights & Config' },
];

export function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const { activePage, setActivePage, sidebarCollapsed, setSidebarCollapsed, theme, toggleTheme, health } =
    useApp();
  const [mobileOpen, setMobileOpen] = useState(false);

  const currentNav = NAV_ITEMS.find((item) => item.id === activePage) ?? NAV_ITEMS[0];
  const groups: Array<NavItem['group']> = ['Workspace', 'RAG Pipeline', 'Insights & Config'];

  const renderSidebarNav = (collapsed: boolean) => (
    <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Primary">
      {groups.map((group) => (
        <div key={group}>
          {!collapsed && (
            <p className="px-3 mb-1.5 text-[11px] font-semibold tracking-wider text-slate-400 dark:text-slate-500">
              {group}
            </p>
          )}
          <div className="space-y-0.5">
            {NAV_ITEMS.filter((i) => i.group === group).map((item) => {
              const Icon = item.icon;
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActivePage(item.id);
                    setMobileOpen(false);
                  }}
                  title={collapsed ? item.label : undefined}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-indigo-50 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-all duration-150 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[256px]'
        }`}
      >
        <div className="h-16 flex items-center justify-between px-4 border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setActivePage('dashboard')}
            className="flex items-center gap-2.5 min-w-0 text-left focus:outline-none"
          >
            <DocuMindLogo className="w-8 h-8 shrink-0" />
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <div className="font-display text-sm font-bold tracking-tight text-slate-900 dark:text-white truncate">
                  DocuMind AI
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Knowledge Platform
                </div>
              </div>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors"
          >
            {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {renderSidebarNav(sidebarCollapsed)}

        {!sidebarCollapsed && (
          <div className="p-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 space-y-1">
            <p className="font-medium text-slate-700 dark:text-slate-300">
              Understand Your Documents.
            </p>
            <p>Discover Knowledge.</p>
            {health && (
              <p className="pt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {health.counts.totalDocuments} docs · {health.counts.totalVectors} vectors
              </p>
            )}
          </div>
        )}
      </aside>

      {/* Mobile Sidebar Overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col z-10">
            <div className="h-16 flex items-center justify-between px-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <DocuMindLogo className="w-8 h-8 shrink-0" />
                <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  DocuMind AI
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderSidebarNav(false)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 shrink-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 dark:text-slate-500 hidden sm:inline whitespace-nowrap">
                DocuMind AI
              </span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-semibold text-slate-900 dark:text-white truncate">
                {currentNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setActivePage('documents')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Documents</span>
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="max-w-[1280px] mx-auto">{children}</div>
        </main>
      </div>
    </div>
  );
}
