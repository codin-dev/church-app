import { execFileSync, spawn } from 'child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'fs';
import { createServer } from 'net';
import { tmpdir } from 'os';
import { join } from 'path';
import { Client, Pool } from 'pg';

/**
 * A throwaway PostgreSQL started just for one test file (initdb in a temp folder), with the real migration
 * chain applied once into a template database; each test gets a copy. Fails, rather than skips, when CI or
 * REQUIRE_PG is set and no PostgreSQL binaries are installed (see `available`).
 */
export const MIGRATIONS = join(__dirname, '../../migrations');
export const mustRun = Boolean(process.env.CI || process.env.REQUIRE_PG);

function findBinDir(): string | null {
  const candidates = [
    ...(process.env.PATH ?? '').split(':'),
    ...['/opt/homebrew/opt', '/usr/local/opt'].flatMap(root =>
      existsSync(root) ? readdirSync(root).filter(d => d.startsWith('postgresql')).map(d => join(root, d, 'bin')) : []),
    ...(existsSync('/usr/lib/postgresql') ? readdirSync('/usr/lib/postgresql').map(v => `/usr/lib/postgresql/${v}/bin`) : []),
  ];
  return candidates.find(dir => existsSync(join(dir, 'initdb')) && existsSync(join(dir, 'pg_ctl'))) ?? null;
}

export const binDir = process.getuid?.() === 0 ? null : findBinDir();

const freePort = (): Promise<number> => new Promise((resolve, reject) => {
  const server = createServer();
  server.listen(0, '127.0.0.1', () => {
    const { port } = server.address() as { port: number };
    server.close(() => resolve(port));
  });
  server.on('error', reject);
});

export class ThrowawayPostgres {
  private dataDir = '';
  private socketDir = '';
  private port = 0;
  private counter = 0;
  private open: Array<Client | Pool> = [];

  /** Starts the server and applies every migration whose file name sorts before `before` (e.g. '079') */
  async start(before: string): Promise<void> {
    this.dataDir = mkdtempSync(join(tmpdir(), 'chapp-pg-'));
    this.socketDir = mkdtempSync(join('/tmp', 'cp-'));
    this.port = await freePort();
    execFileSync(join(binDir!, 'initdb'), ['-D', this.dataDir, '-U', 'test', '-A', 'trust'], { stdio: 'ignore' });
    spawn(join(binDir!, 'pg_ctl'), ['-D', this.dataDir, '-o', `-p ${this.port} -k ${this.socketDir} -c fsync=off`, '-l', join(this.dataDir, 'log'), '-w', 'start'], { stdio: 'ignore' });
    let admin: Client | null = null;
    for (let i = 0; i < 100 && !admin; i++) {
      try { admin = await this.connect('postgres'); } catch { await new Promise(r => setTimeout(r, 200)); }
    }
    if (!admin) throw new Error('The throwaway PostgreSQL did not start');
    // Some old migrations grant to the application's role
    await admin.query('CREATE ROLE church_user SUPERUSER LOGIN');
    await admin.query('CREATE DATABASE tpl');
    const tpl = await this.connect('tpl');
    for (const file of readdirSync(MIGRATIONS).filter(f => f.endsWith('.sql') && f < before).sort()) {
      try { await tpl.query(readFileSync(join(MIGRATIONS, file), 'utf8')); } catch (error) {
        throw new Error(`Migration ${file} failed: ${(error as Error).message}`);
      }
    }
    await admin.end();
    await tpl.end();
  }

  async connect(database: string): Promise<Client> {
    const client = new Client({ host: '127.0.0.1', port: this.port, user: 'test', database });
    await client.connect();
    this.open.push(client);
    return client;
  }

  /** Where the server listens, for code that connects through the environment (pg_dump) */
  get connection(): { host: string; port: number; user: string } {
    return { host: '127.0.0.1', port: this.port, user: 'test' };
  }

  /** A copy of the template database: the client, and a pool the code under test can use */
  async freshDb(): Promise<{ db: Client; pool: Pool }> {
    const admin = await this.connect('postgres');
    const name = `t_${++this.counter}`;
    await admin.query(`CREATE DATABASE ${name} TEMPLATE tpl`);
    await admin.end();
    const db = await this.connect(name);
    const pool = new Pool({ host: '127.0.0.1', port: this.port, user: 'test', database: name, max: 4 });
    this.open.push(pool);
    return { db, pool };
  }

  async stop(): Promise<void> {
    await Promise.all(this.open.map(c => c.end().catch(() => undefined)));
    if (!binDir || !this.dataDir) return;
    try { execFileSync(join(binDir, 'pg_ctl'), ['-D', this.dataDir, '-m', 'immediate', 'stop'], { stdio: 'ignore' }); } catch { /* already stopped */ }
    rmSync(this.dataDir, { recursive: true, force: true });
    rmSync(this.socketDir, { recursive: true, force: true });
  }
}
