import type { KoaContextWithOIDC } from 'oidc-provider';

export const ERROR_TITLE = 'Conectarea nu a reușit';
export const ERROR_TEXT = 'Deschide din nou biblioteca de cântări și încearcă încă o dată.';

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!
  ));
}

/**
 * The page a person sees when the provider cannot go on (an expired or broken login, an unknown client). The
 * library's own page is in English and shows the error codes; this one is in Romanian, shows no details, and has no
 * script, so helmet's Content-Security-Policy is enough (inline styles are allowed by helmet's default).
 */
export function errorPageHtml(): string {
  const title = escapeHtml(ERROR_TITLE);
  return `<!DOCTYPE html>
<html lang="ro">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
body { font-family: system-ui, sans-serif; margin: 0; padding: 48px 16px; background: #f8fafc; color: #1e293b; }
main { max-width: 32rem; margin: 0 auto; }
h1 { font-size: 1.75rem; margin: 0 0 16px; }
p { font-size: 1.25rem; line-height: 1.5; margin: 0; }
</style>
</head>
<body>
<main>
<h1>${title}</h1>
<p>${escapeHtml(ERROR_TEXT)}</p>
</main>
</body>
</html>
`;
}

/** oidc-provider's renderError hook; the status code is already set by the library */
export function renderError(ctx: KoaContextWithOIDC): void {
  ctx.type = 'html';
  ctx.body = errorPageHtml();
}
