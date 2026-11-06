import { EventEmitter } from 'events';
import { describe, it, expect, vi } from 'vitest';
import { acquireBackupLock } from '../backupLock';

/** A client that behaves like a pg client for the lock: queries answer, and it is an event emitter */
function fakeClient(locked = true) {
  const client: any = new EventEmitter();
  client.query = vi.fn().mockResolvedValue({ rows: [{ locked }] });
  client.release = vi.fn();
  return client;
}

describe('acquireBackupLock connection errors', () => {
  it('a dropped connection while the lock is held is logged and does not crash the process', async () => {
    const client = fakeClient();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const lock = await acquireBackupLock({ connect: async () => client } as any);
    expect(lock).not.toBeNull();
    expect(client.listenerCount('error')).toBe(1);
    // An EventEmitter throws on an 'error' event without a listener; with one, this returns
    expect(() => client.emit('error', new Error('Connection terminated unexpectedly'))).not.toThrow();
    expect(errorSpy).toHaveBeenCalled();
    expect(errorSpy.mock.calls.flat().join(' ')).toContain('Connection terminated unexpectedly');
    errorSpy.mockRestore();
  });

  it('the listener is removed when the lock is released or refused', async () => {
    const held = fakeClient();
    const lock = await acquireBackupLock({ connect: async () => held } as any);
    await lock!.release();
    expect(held.listenerCount('error')).toBe(0);
    const busy = fakeClient(false);
    expect(await acquireBackupLock({ connect: async () => busy } as any)).toBeNull();
    expect(busy.listenerCount('error')).toBe(0);
  });
});
