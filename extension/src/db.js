/**
 * Yacool — database loader.
 *
 * Loads the bundled JSON once per service-worker lifetime, checks the schema
 * version, and normalises every entry into the shape the rest of the code
 * expects. Unknown fields are kept untouched (forward compatible), and small
 * format drifts (a string where an array is expected, missing optional
 * fields) are repaired instead of crashing the extension.
 */
import { CONFIG } from './config.js';

let cache = null;

const LIST_FIELDS = ['keywords', 'exact_keywords', 'symptoms', 'indications', 'dosage', 'precautions', 'missed_dose', 'definition', 'references'];

function toList(value) {
  if (value == null) return [];
  if (Array.isArray(value)) return value.filter((v) => typeof v === 'string' && v.trim() !== '');
  if (typeof value === 'string' && value.trim() !== '') return [value];
  return [];
}

export function normalizeDatabase(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Database is not an object');

  const major = Number(String(raw.schema_version ?? '').split('.')[0]);
  if (!CONFIG.DATABASE.SUPPORTED_SCHEMA_MAJOR.includes(major)) {
    throw new Error(`Unsupported database schema_version "${raw.schema_version}"`);
  }

  const categories = new Map((raw.categories ?? []).map((c) => [c.id, c]));
  // Schema 1.0 uses "entries"; accept the older working name "drugs" too.
  const rawEntries = Array.isArray(raw.entries) ? raw.entries : Array.isArray(raw.drugs) ? raw.drugs : [];

  const entries = rawEntries
    .filter((e) => e && typeof e.id === 'string' && typeof e.thai_name === 'string')
    .map((e) => {
      const entry = { ...e, type: e.type ?? 'drug', route: e.route ?? 'other' };
      for (const field of LIST_FIELDS) entry[field] = toList(e[field]);
      const category = categories.get(e.category_id);
      entry.category_name = category ? category.thai_name : '';
      return entry;
    });

  return {
    meta: {
      schemaVersion: raw.schema_version,
      databaseVersion: raw.database_version ?? '',
      lastUpdated: raw.last_updated ?? '',
      status: raw.status ?? 'published',
    },
    entries,
  };
}

export async function loadDatabase() {
  if (cache) return cache;
  const url =
    typeof chrome !== 'undefined' && chrome.runtime?.getURL
      ? chrome.runtime.getURL(CONFIG.DATABASE.PATH)
      : CONFIG.DATABASE.PATH;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Cannot load database (${response.status})`);
  cache = normalizeDatabase(await response.json());
  return cache;
}

/** For future remote updates: drop the cache so the next lookup reloads. */
export function invalidateDatabase() {
  cache = null;
}
