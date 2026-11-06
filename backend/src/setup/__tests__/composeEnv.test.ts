import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';

describe('docker-compose.prod.yml', () => {
  it('forwards CADDY_ADMIN_URL and SERVER_PUBLIC_IP to the backend', () => {
    const compose = readFileSync(join(__dirname, '../../../../docker-compose.prod.yml'), 'utf8');
    const backend = compose.slice(compose.indexOf('  backend:'));
    const environment = backend.slice(backend.indexOf('environment:'), backend.indexOf('ports:'));
    expect(environment).toContain('CADDY_ADMIN_URL: ${CADDY_ADMIN_URL:-}');
    expect(environment).toContain('SERVER_PUBLIC_IP: ${SERVER_PUBLIC_IP:-}');
  });
});
