import { pool } from '../config/database';

export class AppKeysRepository {
  async findByNames(names: string[]): Promise<Map<string, string>> {
    const { rows } = await pool.query('SELECT name, value FROM app_keys WHERE name = ANY($1::text[])', [names]);
    return new Map(rows.map((row: { name: string; value: string }) => [row.name, row.value]));
  }

  /**
   * Inserts the entries in one statement (one transaction, fixed order, so concurrent callers cannot
   * deadlock). Names that already exist are left untouched: the first writer wins.
   */
  async insertIfMissing(entries: Array<{ name: string; value: string }>): Promise<void> {
    const sorted = [...entries].sort((a, b) => a.name.localeCompare(b.name));
    const placeholders = sorted.map((_, i) => `($${i * 2 + 1}, $${i * 2 + 2})`).join(', ');
    await pool.query(
      `INSERT INTO app_keys (name, value) VALUES ${placeholders} ON CONFLICT (name) DO NOTHING`,
      sorted.flatMap(entry => [entry.name, entry.value])
    );
  }
}
