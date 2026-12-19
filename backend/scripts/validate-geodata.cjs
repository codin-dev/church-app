const { DatabaseSync } = require('node:sqlite');

const index = new DatabaseSync(process.argv[2], { readOnly: true });
try {
  if (index.prepare('PRAGMA quick_check').get().quick_check !== 'ok') {
    throw new Error('Invalid offline geocoding database');
  }
  for (const [table, columns] of [
    ['places', 'city, lat, lon'],
    ['streets', 'city, street, lat, lon'],
    ['houses', 'city, street, number, lat, lon'],
  ]) {
    if (!index.prepare(`SELECT ${columns} FROM ${table} LIMIT 1`).get()) {
      throw new Error(`Empty offline geocoding table: ${table}`);
    }
  }
} finally {
  index.close();
}
