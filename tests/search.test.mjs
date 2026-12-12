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

test('exact generic name and brand aliases resolve accurately across 125 drugs', () => {
  assert.deepEqual(ids('พาราเซตามอล'), ['paracetamol']);
  assert.deepEqual(ids('  PARACETAMOL '), ['paracetamol']);
  assert.deepEqual(ids('Tylenol'), ['paracetamol']);
  assert.deepEqual(ids('โพสตินอร์'), ['levonorgestrel-emergency-contraceptive']);
  assert.deepEqual(ids('เบนแซค'), ['benzoyl-peroxide']);
  assert.deepEqual(ids('แอสไพริน'), ['aspirin', 'aspirin-81-mg']);
});

test('specific names and strengths win over generic ones', () => {
  assert.deepEqual(ids('แอสไพริน 81 มก.'), ['aspirin-81-mg']);
  assert.deepEqual(ids('ยาพาราเซตามอล 500 มก. ครั้งละ 1 เม็ด'), ['paracetamol']);
  assert.deepEqual(ids('Augmentin'), ['amoxicillin-clavulanic-acid']);
});

test('ignores whitespace inside the selection', () => {
  assert.deepEqual(ids('มะขาม แขก'), ['senna']);
  assert.deepEqual(ids('Folic   Acid'), ['folic-acid']);
});

test('short / ambiguous aliases match only on their own', () => {
  assert.deepEqual(ids('พารา'), ['paracetamol']);
  assert.deepEqual(ids('para'), ['paracetamol']);
  assert.deepEqual(ids('ยางพารา'), [], 'rubber (ยางพารา) must not match paracetamol');
  assert.deepEqual(ids('CPM'), ['chlorpheniramine-cpm']);
  assert.deepEqual(ids('ORS'), ['ors']);
});

test('selection containing a drug name inside a sentence', () => {
  assert.deepEqual(ids('ควรรับประทานมะขามแขกก่อนนอน'), ['senna']);
  assert.deepEqual(types('ควรรับประทานมะขามแขกก่อนนอน'), ['contains']);
});

test('partial selection is flagged as a possible match', () => {
  assert.deepEqual(ids('พาราเซต'), ['paracetamol']);
  assert.deepEqual(types('พาราเซต'), ['partial']);
});

test('no match returns an empty list (including common non-drug substrings)', () => {
  assert.deepEqual(ids('ยาสมมติไม่มีในระบบ'), []);
  assert.deepEqual(ids('บรรเทา'), []);
  assert.deepEqual(ids('สำหรับ'), []);
  assert.deepEqual(ids('tablet'), []);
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
