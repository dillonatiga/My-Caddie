// Backup: everything in one JSON file you can keep in iCloud Drive / Files.
import { db } from '../db/db';
import { getSettings, updateSettings, type Settings } from './settings';

const TABLES = ['courses', 'teeSets', 'holes', 'features', 'kv'] as const;

export async function exportBackup(): Promise<Blob> {
  const data: Record<string, unknown[]> = {};
  for (const t of TABLES) data[t] = await db.table(t).toArray();
  const { linzKey: _omit, ...settings } = getSettings(); // never put the key in a file you might share
  const json = JSON.stringify({ app: 'nz-golf', version: 1, exportedAt: new Date().toString(), settings, data });
  return new Blob([json], { type: 'application/json' });
}

export function backupFileName(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `nz-golf-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
}

/** Adds/updates everything in the backup. Nothing already on the phone is deleted. */
export async function importBackup(file: File): Promise<number> {
  const parsed = JSON.parse(await file.text());
  if (parsed?.app !== 'nz-golf' || typeof parsed.data !== 'object') throw new Error('That file is not an NZ Golf backup');
  let n = 0;
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) {
      const rows = parsed.data[t];
      if (Array.isArray(rows)) {
        await db.table(t).bulkPut(rows);
        n += rows.length;
      }
    }
  });
  if (parsed.settings) updateSettings(parsed.settings as Partial<Settings>);
  return n;
}
