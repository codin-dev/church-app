import { JetBrains_Mono, Source_Serif_4 } from 'next/font/google';

export const jetBrainsMono = JetBrains_Mono({
  weight: ['400', '500', '600', '700'],
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-jetbrains-mono',
});

// Display serif for page and hero headings (design system: `display`)
export const sourceSerif = Source_Serif_4({
  weight: ['600'],
  subsets: ['latin', 'latin-ext'],
  display: 'swap',
  variable: '--font-source-serif',
});
