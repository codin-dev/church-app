import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { Response } from 'express';

// One session per backend, never one database connection per open map.
// Notifications carry no addresses, positions or record identifiers.
export class MapChanges {
  private revision = randomUUID();
  private waiting = new Set<() => void>();
  private connected = false;

  private invalidate = () => {
    this.revision = randomUUID();
    for (const wake of this.waiting) wake();
  };

  async listen(db: Pool) {
    const client = await db.connect();
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      this.connected = false;
      client.off('notification', this.invalidate);
      client.off('error', lost);
      client.off('end', lost);
      client.release(true);
      this.invalidate();
    };
    const lost = () => {
      close();
      setTimeout(() => this.start(db), 5000).unref();
    };
    client.once('error', lost);
    client.once('end', lost);
    try {
      await client.query('LISTEN community_map_changed');
      if (closed) return close;
      client.on('notification', this.invalidate);
      this.connected = true;
      this.invalidate();
      return close;
    } catch (error) {
      if (closed) return close; // The connection loss handler already scheduled a retry.
      close();
      throw error;
    }
  }

  start(db: Pool) {
    void this.listen(db).catch(() => {
      setTimeout(() => this.start(db), 5000).unref();
    });
  }

  async wait(since: unknown, res: Response) {
    if (since === this.revision) {
      await new Promise<void>(resolve => {
        const wake = () => {
          clearTimeout(timer);
          this.waiting.delete(wake);
          res.off('close', wake);
          resolve();
        };
        const timer = setTimeout(wake, this.connected ? 20000 : 4000);
        this.waiting.add(wake);
        res.once('close', wake);
      });
    }
    return { revision: this.revision, connected: this.connected };
  }
}

export const mapChanges = new MapChanges();
