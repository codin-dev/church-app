'use client';

import { Appearance } from './feedback/Appearance';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import { LogOut, Menu } from 'lucide-react';
import { InstallAppButton } from '@/components/pwa/InstallAppButton';

interface HeaderProps {
  menuOpen?: boolean;
  onToggleMobileMenu?: () => void;
}

export default function Header({ onToggleMobileMenu, menuOpen }: HeaderProps) {
  const { user, logout } = useAuth();
  const router = useRouter();

  const handleLogout = () => {
    logout();
    router.push('/login');
  };

  return (
    <header className="border-b border-line bg-surface">
      <div className="flex justify-between items-center px-2 sm:px-4 lg:px-8 py-4">
        <div className="flex items-center gap-2 sm:gap-4">
          {/* Mobile hamburger menu */}
          <button
            id="menu-trigger" aria-expanded={menuOpen} aria-controls="app-sidebar"
            onClick={onToggleMobileMenu}
            className="lg:hidden flex h-12 w-12 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            aria-label="Deschide meniul"
          >
            <Menu className="h-6 w-6" aria-hidden="true" />
          </button>

          <div>
            <h2 className="hidden min-[420px]:block font-display text-xl lg:text-2xl font-semibold tracking-tight text-ink">
              Bine ai venit!
            </h2>
            <p className="text-xs lg:text-sm text-ink-muted hidden sm:block">
              Roluri: {user?.roles.join(', ')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Appearance />
          <InstallAppButton />
          <button
            onClick={handleLogout}
            aria-label="Deconectare"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line-strong bg-surface px-3 lg:px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Deconectare</span>
          </button>
        </div>
      </div>
    </header>
  );
}
