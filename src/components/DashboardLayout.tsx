import { useState, type ReactNode } from 'react';
import {
  Activity,
  Bell,
  ChevronLeft,
  ChevronRight,
  FileText,
  Film,
  FolderLock,
  LayoutDashboard,
  Link2,
  LogOut,
  Menu,
  ScanSearch,
  Settings,
  ShieldAlert,
  UploadCloud,
  Wallet,
  X,
  Search,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import type { AppPage, UserProfile } from '../types/creatorshield';
import { shortenHash, type WalletConnectionState } from '../utils/blockchain';

interface DashboardLayoutProps {
  activePage: AppPage;
  onNavigate: (page: AppPage) => void;
  user: UserProfile;
  unreadNotifications: number;
  wallet: WalletConnectionState;
  onConnectWallet: () => void;
  onLogout: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  demoModeActive: boolean;
  children: ReactNode;
}

const NAV_ITEMS: Array<{ id: AppPage; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'my-content', label: 'My Content', icon: FolderLock },
  { id: 'register', label: 'Register Content', icon: UploadCloud },
  { id: 'studio', label: 'Media Studio', icon: Film },
  { id: 'scanner', label: 'Scan Content', icon: ScanSearch },
  { id: 'monitoring', label: 'Monitoring', icon: Activity },
  { id: 'results', label: 'Detection Results', icon: ShieldAlert },
  { id: 'blockchain', label: 'Blockchain Records', icon: Link2 },
  { id: 'reports', label: 'Evidence Reports', icon: FileText },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function DashboardLayout({
  activePage,
  onNavigate,
  user,
  unreadNotifications,
  wallet,
  onConnectWallet,
  onLogout,
  searchQuery,
  onSearchChange,
  demoModeActive,
  children,
}: DashboardLayoutProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeLabel = NAV_ITEMS.find((n) => n.id === activePage)?.label || 'Overview';

  const handleNavClick = (page: AppPage) => {
    onNavigate(page);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#101010] text-white flex">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col border-r border-white/10 bg-[#141414] transition-all duration-200 shrink-0 ${
          collapsed ? 'w-[76px]' : 'w-[252px]'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-white/10">
          <button
            type="button"
            onClick={() => handleNavClick('landing')}
            className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5D547] rounded"
            aria-label="CreatorShield Home"
          >
            <BrandLogo size={28} showWordmark={!collapsed} />
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded text-[#A3A3A3] hover:text-white hover:bg-white/5 transition-colors"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 py-4 px-2.5 space-y-1 overflow-y-auto" aria-label="Workspace Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#F5D547] text-[#101010]'
                    : 'text-[#A3A3A3] hover:text-white hover:bg-white/5'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!collapsed && item.id === 'notifications' && unreadNotifications > 0 && (
                  <span
                    className={`text-xs font-mono tabular-nums px-1.5 py-0.5 rounded ${
                      isActive ? 'bg-[#101010] text-[#F5D547]' : 'bg-white/10 text-white'
                    }`}
                  >
                    {unreadNotifications}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10">
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-[#A3A3A3] hover:text-white hover:bg-white/5 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-[#141414] border-r border-white/10 flex flex-col h-full">
            <div className="h-16 px-4 flex items-center justify-between border-b border-white/10">
              <BrandLogo size={28} />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 rounded text-[#A3A3A3] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 py-4 px-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      isActive
                        ? 'bg-[#F5D547] text-[#101010]'
                        : 'text-[#A3A3A3] hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {item.id === 'notifications' && unreadNotifications > 0 && (
                      <span className="text-xs font-mono tabular-nums">{unreadNotifications}</span>
                    )}
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 px-4 sm:px-6 border-b border-white/10 bg-[#101010] flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg text-[#A3A3A3] hover:text-white hover:bg-white/5"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[#A3A3A3] hidden sm:inline">Workspace</span>
              <span className="text-[#A3A3A3] hidden sm:inline" aria-hidden="true">/</span>
              <h1 className="font-display font-semibold text-white truncate">{activeLabel}</h1>
              {demoModeActive && (
                <span className="hidden md:inline text-xs text-[#F5A623] ml-2 whitespace-nowrap">
                  · Demo Data Active
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="relative hidden md:block w-56 lg:w-64">
              <Search className="w-4 h-4 text-[#A3A3A3] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search videos or hashes..."
                aria-label="Search protected content"
                className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#191919] border border-white/10 text-sm text-white placeholder:text-[#A3A3A3] focus:outline-none focus:border-[#F5D547]"
              />
            </div>

            <button
              type="button"
              onClick={onConnectWallet}
              aria-label="Connect MetaMask wallet"
              className="inline-flex items-center gap-2 h-9 px-2.5 sm:px-3 rounded-lg border border-white/15 bg-[#191919] hover:border-[#F5D547]/60 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Wallet className="w-3.5 h-3.5 text-[#F5D547]" />
              {wallet.connected && wallet.address ? (
                <span className="font-mono tabular-nums">{shortenHash(wallet.address, 6, 4)}</span>
              ) : (
                <span className="hidden sm:inline">Connect Wallet</span>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleNavClick('notifications')}
              aria-label={`Notifications (${unreadNotifications} unread)`}
              className="relative h-9 w-9 rounded-lg border border-white/15 bg-[#191919] hover:border-[#F5D547]/60 flex items-center justify-center text-[#A3A3A3] hover:text-white transition-colors shrink-0"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#F5D547] text-[#101010] text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadNotifications}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleNavClick('settings')}
              aria-label="Creator profile and settings"
              className="h-9 px-2.5 rounded-lg border border-white/15 bg-[#191919] hover:border-[#F5D547]/60 flex items-center gap-2 transition-colors shrink-0"
            >
              <span
                className="w-6 h-6 rounded flex items-center justify-center text-xs font-bold text-[#101010]"
                style={{ backgroundColor: user.avatarColor || '#F5D547' }}
              >
                {user.initials}
              </span>
              <span className="hidden sm:inline text-xs font-medium text-white max-w-[110px] truncate">
                {user.fullName}
              </span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
