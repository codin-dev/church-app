import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'http';
import type { AddressInfo } from 'net';

export interface EnrollCall {
  code: string;
  issuer: string;
  client_id: string;
  client_secret: string;
  church_name: string;
}

export type HubHandler = (body: EnrollCall, res: ServerResponse, req: IncomingMessage) => void | Promise<void>;

/** A songs hub on 127.0.0.1 that answers POST /api/v1/enroll with whatever the test's handler does */
export class FakeHub {
  server: Server | null = null;
  base = '';
  calls: EnrollCall[] = [];
  handler: HubHandler = (_body, res) => json(res, 200, { hub_name: 'Cântări Exemplu' });

  async start(): Promise<void> {
    this.server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        if (req.method !== 'POST' || req.url !== '/api/v1/enroll') return json(res, 404, {});
        const body = JSON.parse(Buffer.concat(chunks).toString() || '{}') as EnrollCall;
        this.calls.push(body);
        Promise.resolve(this.handler(body, res, req)).catch(() => json(res, 500, {}));
      });
    });
    await new Promise<void>((resolve) => this.server!.listen(0, '127.0.0.1', resolve));
    this.base = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  code(secret = 'Secret_code-0123456789'): string {
    return `${this.base}/e/${secret}`;
  }

  async stop(): Promise<void> {
    if (!this.server) return;
    this.server.closeAllConnections();
    await new Promise((resolve) => this.server!.close(resolve));
    this.server = null;
  }
}

export function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}
