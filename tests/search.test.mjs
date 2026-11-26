// Unit tests for the search logic.  Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { normalizeDatabase } from '../extension/src/db.js';
import { buildIndex, search, normalize } from '../extension/src/search.js';

const raw = JSON.parse(await readFile(new URL('../extension/data/drugs_database.json', import.meta.url), 'utf8'));
const db = normalizeDatabase(raw);
const index = buildIndex(db.entries);
const ids = (query) => search(query, index).results.map((r) => r.entry.id);
const types = (query) => search(query, index).results.map((r) => r.matchType);

test('normalize: trims, lowercases, collapses spaces, strips punctuation', () => {
  assert.equal(normalize('  Paracetamol   500 MG. '), 'paracetamol 500 mg');
  assert.equal(normalize('“มะขามแขก”'), 'มะขามแขก');
});

test('normalize: Thai digits, zero-width chars and decomposed SARA AM', () => {
  assert.equal(normalize('๕๐๐'), '500');
  assert.equal(normalize('พารา\u200Bเซตามอล'), 'พาราเซตามอล');
  assert.equal(normalize('น\u0E4D\u0E32'), 'น\u0E33');
});

test('exact generic name returns every strength, in database order', () => {
  assert.deepEqual(ids('พาราเซตามอล'), ['paracetamol-500-tablet', 'paracetamol-325-tablet', 'paracetamol-syrup']);
  assert.deepEqual(ids('  PARACETAMOL '), ['paracetamol-500-tablet', 'paracetamol-325-tablet', 'paracetamol-syrup']);
});

test('specific names win over generic ones', () => {
  assert.deepEqual(ids('ยาน้ำพาราเซตามอล'), ['paracetamol-syrup']);
  assert.equal(ids('ยาพาราเซตามอล 500 มก. ครั้งละ 1 เม็ด')[0], 'paracetamol-500-tablet');
  assert.equal(ids('ยาเหน็บทวารเด็ก')[0], 'glycerin-suppository-child');
});

test('ignores whitespace inside the selection', () => {
  assert.deepEqual(ids('มะขาม แขก'), ['senna']);
  assert.deepEqual(ids('Milk  of\nMagnesia'), ['milk-of-magnesia']);
});

test('short / ambiguous aliases match only on their own', () => {
  assert.deepEqual(ids('พารา'), ['paracetamol-500-tablet', 'paracetamol-325-tablet', 'paracetamol-syrup']);
  assert.deepEqual(ids('ยางพารา'), [], 'rubber (ยางพารา) must not match paracetamol');
  assert.deepEqual(ids('กลีเซอรีน'), ['glycerin-suppository-child', 'glycerin-suppository-adult']);
});

test('selection containing a drug name inside a sentence', () => {
  assert.deepEqual(ids('ควรรับประทานมะขามแขกก่อนนอน'), ['senna']);
  assert.deepEqual(types('ควรรับประทานมะขามแขกก่อนนอน'), ['contains']);
});

test('partial selection is flagged as a possible match', () => {
  assert.deepEqual(ids('แมกนีเซียม'), ['milk-of-magnesia']);
  assert.deepEqual(types('แมกนีเซียม'), ['partial']);
});

test('no match returns an empty list', () => {
  assert.deepEqual(ids('วิตามินซี'), []);
  assert.deepEqual(ids(''), []);
  assert.deepEqual(ids('   '), []);
});

test('loader repairs format drift instead of crashing', () => {
  const fixed = normalizeDatabase({
    schema_version: '1.4.0',
    drugs: [{ id: 'x', thai_name: 'ยาเอ็กซ์', keywords: 'ยาเอ็กซ์', dosage: 'วันละครั้ง', future_field: 1 }],
  });
  assert.deepEqual(fixed.entries[0].keywords, ['ยาเอ็กซ์']);
  assert.deepEqual(fixed.entries[0].dosage, ['วันละครั้ง']);
  assert.deepEqual(fixed.entries[0].precautions, []);
  assert.equal(fixed.entries[0].future_field, 1);
  assert.throws(() => normalizeDatabase({ schema_version: '2.0.0', entries: [] }), /Unsupported/);
});
