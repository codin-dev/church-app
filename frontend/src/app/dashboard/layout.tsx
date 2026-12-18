'use client';

import Sidebar from '@/components/Sidebar';
import Header from '@/components/Header';
import ModuleGate from '@/components/ModuleGate';
import ProtectedRoute from '@/components/ProtectedRoute';
import RecoveryKitBanner from '@/components/settings/RecoveryKitBanner';
import ReleaseNoticeModal from '@/components/releaseNotice/ReleaseNoticeModal';
import NotificationPrompt from '@/components/notifications/NotificationPrompt';
import { useState, useEffect, useCallback } from 'react';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);

  // Load collapsed state from localStorage on mount
  useEffect(() => {
    const savedState = localStorage.getItem('sidebarCollapsed');
    if (savedState !== null) {
      setIsCollapsed(savedState === 'true');
    }
  }, []);

  // Save collapsed state to localStorage
  const handleToggleCollapse = () => {
    const newState = !isCollapsed;
    setIsCollapsed(newState);
    localStorage.setItem('sidebarCollapsed', String(newState));
  };

  const handleToggleMobileMenu = () => {
    setIsMobileOpen(!isMobileOpen);
  };

  const handleCloseMobile = useCallback(() => setIsMobileOpen(false), []);

  return (
    <ProtectedRoute>
      <div className="flex min-h-screen">
        <Sidebar
          isCollapsed={isCollapsed}
          isMobileOpen={isMobileOpen}
          onToggleCollapse={handleToggleCollapse}
          onCloseMobile={handleCloseMobile}
        />
        <div inert={isMobileOpen} className="flex-1 flex flex-col min-w-0">
          <Header menuOpen={isMobileOpen} onToggleMobileMenu={handleToggleMobileMenu} />
          <main className="flex-1 p-4 lg:p-8 bg-ground"><RecoveryKitBanner /><ReleaseNoticeModal /><ModuleGate homeHref="/dashboard">{children}</ModuleGate></main>
          <NotificationPrompt />
        </div>
      </div>
    </ProtectedRoute>
  );
}
