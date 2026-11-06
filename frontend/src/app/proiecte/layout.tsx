import type { Metadata } from 'next';
import ModuleGate from '@/components/ModuleGate';

// Project pages are shared by link only: search engines must never list them.
export const metadata: Metadata = {
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false, noimageindex: true } },
};

export default function ProjectsLayout({ children }: { children: React.ReactNode }) {
  return <ModuleGate module="projects" isPublic>{children}</ModuleGate>;
}
