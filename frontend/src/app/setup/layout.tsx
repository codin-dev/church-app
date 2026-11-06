import type { Metadata } from 'next';

// The address may carry the one-time code: no Referer to anything this page loads or links to
export const metadata: Metadata = {
  title: 'Configurare',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
};

export default function SetupLayout({ children }: { children: React.ReactNode }) {
  return children;
}
