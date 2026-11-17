import { describe, expect, it } from 'vitest';
import { errorPageHtml, escapeHtml } from '../errorPage';

describe('OIDC error page', () => {
  it('escapes HTML special characters', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  });

  it('is a Romanian page with no script and no details', () => {
    const html = errorPageHtml();
    expect(html).toContain('<html lang="ro">');
    expect(html).toContain('<h1>Conectarea nu a reușit</h1>');
    expect(html).not.toMatch(/<script|\son\w+=/i);
  });
});
