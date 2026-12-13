// Validate extension/data/drugs_database.json beyond JSON syntax.
// Usage: node scripts/validate_db.mjs        (exit code 1 when errors are found)
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { CONFIG } from '../extension/src/config.js';
import { normalizeDatabase } from '../extension/src/catalog.js';
import { buildIndex, search, compact } from '../extension/src/search.js';

const dbPath = fileURLToPath(new URL('../extension/data/drugs_database.json', import.meta.url));
const errors = [];
const warnings = [];

let raw;
try {
  raw = JSON.parse(await readFile(dbPath, 'utf8'));
} catch (error) {
  console.error(`✖ JSON syntax error: ${error.message}`);
  process.exit(1);
}

for (const field of ['schema_version', 'database_version', 'entries']) {
  if (!(field in raw)) errors.push(`missing top-level field "${field}"`);
}

const categoryIds = new Set((raw.categories ?? []).map((c) => c.id));
const sourceIds = new Set((raw.sources ?? []).map((s) => s.id));
const ids = new Set();
const sectionKeys = CONFIG.SECTIONS.flatMap((s) => [s.key, ...(s.subSections ?? []).map((sub) => sub.key)]);
const knownFields = new Set([
  'id', 'code', 'type', 'category_id', 'drug_class', 'thai_name', 'generic_name', 'active_ingredients',
  'dosage_form', 'route', 'safety_tag', 'household_remedy', 'keywords', 'exact_keywords', 'symptoms', 'summary',
  'references', 'review', ...sectionKeys,
]);
let unreviewedCount = 0;

for (const [i, entry] of (raw.entries ?? []).entries()) {
  const where = `entries[${i}] (${entry.id ?? 'no id'})`;
  for (const field of ['id', 'thai_name']) {
    if (entry[field] == null || entry[field] === '') errors.push(`${where}: missing "${field}"`);
  }
  const type = entry.type ?? 'drug';
  if (entry.id && !/^[a-z0-9][a-z0-9-]*$/.test(entry.id)) errors.push(`${where}: id must be lowercase a-z, 0-9, "-"`);
  if (ids.has(entry.id)) errors.push(`${where}: duplicate id`);
  ids.add(entry.id);
  if (!CONFIG.DATABASE.ENTRY_TYPES.includes(type)) errors.push(`${where}: type must be one of ${CONFIG.DATABASE.ENTRY_TYPES.join(', ')}`);
  if (entry.category_id && !categoryIds.has(entry.category_id)) errors.push(`${where}: unknown category_id "${entry.category_id}"`);
  for (const ref of entry.references ?? []) if (!sourceIds.has(ref)) errors.push(`${where}: unknown reference "${ref}"`);
  if (entry.route && !CONFIG.DATABASE.ROUTES.includes(entry.route)) {
    errors.push(`${where}: unknown route "${entry.route}"`);
  }
  if (entry.safety_tag != null && !CONFIG.DATABASE.SAFETY_TAGS.includes(entry.safety_tag)) {
    errors.push(`${where}: unknown safety_tag "${entry.safety_tag}"`);
  }

  const required = type === 'term' ? ['definition'] : ['indications', 'dosage', 'precautions'];
  for (const key of required) {
    const value = entry[key];
    const empty = value == null || (Array.isArray(value) ? value.length === 0 : String(value).trim() === '');
    if (empty) errors.push(`${where}: "${key}" is empty`);
  }
  for (const key of Object.keys(entry)) {
    if (!knownFields.has(key)) warnings.push(`${where}: field "${key}" is not shown by the current UI (ok if intentional)`);
  }
  for (const k of [...(entry.keywords ?? []), ...(entry.exact_keywords ?? []), ...(entry.symptoms ?? [])]) {
    if (!compact(k)) errors.push(`${where}: empty keyword/symptom after normalisation ("${k}")`);
  }
  if (entry.safety_tag === 'controlled' && Array.isArray(entry.symptoms) && entry.symptoms.length > 0) {
    errors.push(`${where}: controlled drugs must not declare symptom-search keywords`);
  }
  if (entry.review?.reviewed !== true) unreviewedCount += 1;
}

// Every entry must be findable by its own Thai and generic name.
let db;
try {
  db = normalizeDatabase(raw);
  const index = buildIndex(db.entries);
  for (const entry of db.entries) {
    for (const name of [entry.thai_name, entry.generic_name].filter(Boolean)) {
      const { results } = search(name, index, { maxResults: 50 });
      if (!results.some((r) => r.entry.id === entry.id)) errors.push(`${entry.id}: not found when searching its own name "${name}"`);
    }
  }
} catch (error) {
  errors.push(error.message);
}

for (const w of warnings) console.warn(`⚠ ${w}`);
if (unreviewedCount) console.warn(`⚠ ${unreviewedCount} entr${unreviewedCount === 1 ? 'y has' : 'ies have'} not been reviewed by a pharmacist yet`);
for (const e of errors) console.error(`✖ ${e}`);

if (errors.length) {
  console.error(`\n✖ ${errors.length} error(s) in drugs_database.json`);
  process.exit(1);
}
console.log(`✔ drugs_database.json is valid — ${db.entries.length} entries, schema ${raw.schema_version}, data ${raw.database_version}`);
