/**
 * Import a structured Thai drug/term markdown file into extension/data/drugs_database.json.
 * Usage:
 *   node scripts/import_drugs_md.mjs <path-to-markdown>           (replace database)
 *   node scripts/import_drugs_md.mjs --merge <path-to-markdown>   (merge into existing database)
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const STOP_KEYWORDS = new Set([
  'tablet', 'tablets', 'cream', 'gel', 'syrup', 'drops', 'spray', 'oral', 'topical', 'solution', 'paste', 'troche', 'injection',
  'เคี้ยว', 'ครีม', 'เจล', 'ยาน้ำ',
]);

const DEFAULT_SOURCES = Object.freeze([
  {
    id: 'mahidol_dic',
    name: 'คลังข้อมูลยา คณะเภสัชศาสตร์ มหาวิทยาลัยมหิดล (Mahidol DIC)',
    url: 'https://pharmacy.mahidol.ac.th/dic/',
  },
  {
    id: 'fda_th',
    name: 'กองยา สำนักงานคณะกรรมการอาหารและยา (อย. กระทรวงสาธารณสุข)',
    url: 'https://drug.fda.moph.go.th/home',
  },
  {
    id: 'rdu_moph',
    name: 'แนวทางการใช้ยาอย่างสมเหตุผล (Rational Drug Use - RDU) กระทรวงสาธารณสุข',
    url: 'https://www.moph.go.th',
  },
]);

export function stripMd(str) {
  return String(str ?? '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/_(.*?)_/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function slugify(str) {
  return String(str ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function extractKeywords(rawAliases, genericName, thaiName) {
  const keywords = [];
  const exactKeywords = [];
  const seen = new Set();

  const push = (token) => {
    const clean = stripMd(token).replace(/\s+/g, ' ').trim();
    if (!clean) return;
    const norm = clean.toLowerCase();
    if (seen.has(norm) || STOP_KEYWORDS.has(norm)) return;
    seen.add(norm);
    // Short/ambiguous tokens (<= 4 ASCII chars or <= 3 chars total) -> exact_keywords only
    const compact = norm.replace(/[\s().-]+/g, '');
    const isShortAscii = /^[a-z0-9]+$/.test(compact) && compact.length <= 4;
    if (isShortAscii || compact.length <= 3) exactKeywords.push(clean);
    else keywords.push(clean);
  };

  // Split generic & Thai names on "/" as well (e.g. "Chlorpheniramine / CPM")
  for (const part of `${genericName}/${thaiName}`.split('/')) push(part);

  // Split aliases by comma, and extract both outside and inside parentheses
  for (const piece of String(rawAliases ?? '').split(',')) {
    const trimmed = piece.trim();
    if (!trimmed) continue;
    const parenMatches = [...trimmed.matchAll(/\(([^)]+)\)/g)].map((m) => m[1]);
    const outside = trimmed.replace(/\([^)]*\)/g, '').trim();
    if (outside) {
      for (const sub of outside.split('/')) push(sub);
    }
    for (const inner of parenMatches) {
      // Skip descriptive notes like "สูตร NAC" or "5 มก." alone
      if (/^(สูตร|ขนาด|\d+\s*มก)/i.test(inner.trim())) continue;
      for (const sub of inner.split('/')) push(sub);
    }
  }

  return { keywords, exactKeywords };
}

export function detectRoute(catNum, heading, dosageText) {
  if (catNum === 10) return /หู|\bOtic\b|\bEar\b/i.test(heading) ? 'otic' : 'ophthalmic';
  if (/ทวารหนัก|Suppository/i.test(`${heading} ${dosageText}`)) return 'rectal';
  if (/เหน็บ|สอดช่องคลอด|Vaginal/i.test(`${heading} ${dosageText}`)) return 'other';
  if (/พ่น|Inhaler|Nasal Spray/i.test(heading) || /สูดพ่น|พ่นข้างละ/.test(dosageText)) return 'inhaled';
  if (/ฉีด|Injection|Insulin/i.test(heading) || /ฉีดเข้า/.test(dosageText)) return 'injection';
  if (catNum === 9 && !/รับประทาน/.test(dosageText)) return 'topical';
  return 'oral';
}

export function detectSafetyTag(catNum, categoryText, infoText, dosageText) {
  const combined = `${categoryText} ${infoText}`;
  if (/วัตถุออกฤทธิ์|ยาควบคุมพิเศษ|ยาควบคุมเข้มงวด/.test(combined)) return 'controlled';
  if (/ยาอันตราย/.test(combined)) return 'dangerous';
  if (/ยาสามัญประจำบ้าน/.test(combined)) return 'household';
  if (catNum === 9 || catNum === 10 || /ชนิดทาภายนอก|ยาป้ายปาก|ยาหยอดตา|ยาหยอดหู|สเปรย์พ่นจมูก/.test(combined + ' ' + dosageText)) {
    return 'external';
  }
  return null;
}

export function parseDrugsMarkdown(text, { dateIso = new Date().toISOString().slice(0, 10) } = {}) {
  const categories = [];
  const entries = [];
  const usedIds = new Set();

  const lines = String(text ?? '').split(/\r?\n/);
  let currentCat = null;
  let currentEntry = null;

  function flushEntry() {
    if (!currentEntry) return;
    const { num, genericName, thaiName, aliases, drugClass, info, definition, dosage, precautionsRaw, catNum, catId } = currentEntry;

    const baseId = slugify(genericName) || `drug-${num}`;
    let id = baseId;
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `${baseId}-${suffix++}`;
    }
    usedIds.add(id);

    // Split precautions and missed-dose on "|"
    const parts = String(precautionsRaw ?? '').split('|').map((p) => p.trim()).filter(Boolean);
    const precautionsText = stripMd(parts[0] ?? '');
    let missedDoseText = '';
    if (parts.length > 1) {
      const rawMissed = parts.slice(1).join(' ');
      // Strip standard "_เมื่อลืมยา:_ " / "_เมื่อลืมทา:_ " prefix, keep specific ones like "เมื่อลืมยา 1 เม็ด:"
      const cleaned = stripMd(rawMissed)
        .replace(/^เมื่อลืม(?:ยา|ทา)\s*:\s*/, '')
        .trim();
      missedDoseText = cleaned;
    }

    const { keywords, exactKeywords } = extractKeywords(aliases, genericName, thaiName);
    // Add common Thai shorthands
    if (id === 'paracetamol') {
      for (const k of ['ยาพารา', 'ยาพาราเซตามอล', 'พาราเซตามอล 500']) {
        if (!keywords.includes(k)) keywords.push(k);
      }
      for (const k of ['พารา', 'para']) {
        if (!exactKeywords.includes(k)) exactKeywords.push(k);
      }
    }
    if (id === 'aspirin-81-mg') {
      for (const k of ['แอสไพริน 81', 'แอสไพริน 81 มก.']) {
        if (!keywords.includes(k)) keywords.push(k);
      }
    }

    const thaiNameClean = thaiName.trim();
    const genericNameClean = genericName.trim();
    const dedupedKeywords = keywords.filter(
      (k) => k.toLowerCase() !== thaiNameClean.toLowerCase() && k.toLowerCase() !== genericNameClean.toLowerCase(),
    );

    const isTerm = Boolean(stripMd(definition));
    if (isTerm) {
      // Keep medical/label terms in exact_keywords so common words like "ก่อนนอน" or
      // "หลังอาหาร" don't hijack full-sentence drug lookups (e.g. "ควรกินมะขามแขกก่อนนอน").
      const allTermKeywords = [...new Set([...keywords, ...exactKeywords])];
      const termEntry = {
        id,
        type: 'term',
        category_id: catId,
        thai_name: thaiNameClean,
        generic_name: genericNameClean,
        route: 'other',
        exact_keywords: allTermKeywords,
        definition: stripMd(definition),
      };
      if (precautionsText) termEntry.precautions = precautionsText;
      entries.push(termEntry);
      currentEntry = null;
      return;
    }

    const cleanInfo = stripMd(info);
    const cleanDosage = stripMd(dosage);
    const route = detectRoute(catNum, `${genericName} ${thaiName}`, cleanDosage);
    const safetyTag = detectSafetyTag(catNum, drugClass, cleanInfo, cleanDosage);

    const entry = {
      id,
      category_id: catId,
      thai_name: thaiNameClean,
      generic_name: genericNameClean,
    };
    if (route !== 'oral') entry.route = route;
    if (safetyTag) entry.safety_tag = safetyTag;
    if (dedupedKeywords.length) entry.keywords = dedupedKeywords;
    if (exactKeywords.length) entry.exact_keywords = exactKeywords;
    if (cleanInfo) entry.indications = cleanInfo;
    if (cleanDosage) entry.dosage = cleanDosage;
    if (precautionsText) entry.precautions = precautionsText;
    if (missedDoseText) entry.missed_dose = missedDoseText;

    entries.push(entry);
    currentEntry = null;
  }

  for (const line of lines) {
    const catMatch = line.match(/^###\s+กลุ่มที่\s+(\d+)\s*:?\s*(.+?)\s*$/);
    if (catMatch) {
      flushEntry();
      const catNum = Number(catMatch[1]);
      const catName = catMatch[2].trim();
      const catId = `group-${String(catNum).padStart(2, '0')}`;
      currentCat = { id: catId, num: catNum, thai_name: `กลุ่มที่ ${catNum}: ${catName}` };
      categories.push({ id: catId, thai_name: catName });
      continue;
    }

    const entryMatch = line.match(/^####\s+(\d{3})\.\s+(.+?)\s*\(([^)]+)\)\s*$/);
    if (entryMatch) {
      flushEntry();
      currentEntry = {
        num: entryMatch[1],
        genericName: entryMatch[2].trim(),
        thaiName: entryMatch[3].trim(),
        aliases: '',
        drugClass: '',
        info: '',
        definition: '',
        dosage: '',
        precautionsRaw: '',
        catNum: currentCat?.num ?? 0,
        catId: currentCat?.id ?? 'other',
      };
      continue;
    }

    if (!currentEntry) continue;

    const field = (prefix) => {
      const idx = line.indexOf(prefix);
      return idx !== -1 ? line.slice(idx + prefix.length).trim() : null;
    };

    let v;
    if ((v = field('**ชื่อพ้องและชื่อการค้า:**')) !== null) currentEntry.aliases = v;
    else if ((v = field('**หมวดหมู่:**')) !== null) currentEntry.drugClass = v;
    else if ((v = field('**ความหมาย:**')) !== null) currentEntry.definition = v;
    else if ((v = field('**1. ข้อมูลทั่วไปและสรรพคุณ:**')) !== null) currentEntry.info = v;
    else if ((v = field('**2. ปริมาณและวิธีใช้ที่แนะนำ:**')) !== null) currentEntry.dosage = v;
    else if ((v = field('**3. ข้อควรระวังและวิธีปฏิบัติ:**')) !== null) currentEntry.precautionsRaw = v;
    else if ((v = field('**ข้อควรระวังและวิธีปฏิบัติ:**')) !== null) currentEntry.precautionsRaw = v;
  }
  flushEntry();

  const dateVer = dateIso.replace(/-/g, '.');
  return {
    $schema: './drugs_database.schema.json',
    schema_version: '1.1.0',
    database_version: dateVer,
    last_updated: dateIso,
    language: 'th',
    status: 'reviewed',
    notice: `คลังฐานข้อมูลยาและคำศัพท์ทางการแพทย์ ${entries.length} รายการ สังเคราะห์จาก Mahidol DIC, กองยา อย. และแนวทาง RDU กระทรวงสาธารณสุข`,
    sources: DEFAULT_SOURCES.map((s) => ({ ...s })),
    categories,
    entries,
  };
}

export function mergeDatabase(existing, imported, { dateIso = new Date().toISOString().slice(0, 10) } = {}) {
  const catMap = new Map((existing.categories ?? []).map((c) => [c.id, c]));
  for (const cat of imported.categories ?? []) {
    if (!catMap.has(cat.id)) catMap.set(cat.id, cat);
  }
  const mergedEntries = [...(existing.entries ?? [])];
  const indexById = new Map(mergedEntries.map((e, i) => [e.id, i]));
  let added = 0;
  let updated = 0;
  for (const entry of imported.entries ?? []) {
    if (indexById.has(entry.id)) {
      mergedEntries[indexById.get(entry.id)] = entry;
      updated += 1;
    } else {
      indexById.set(entry.id, mergedEntries.length);
      mergedEntries.push(entry);
      added += 1;
    }
  }
  return {
    db: {
      ...existing,
      database_version: dateIso.replace(/-/g, '.'),
      last_updated: dateIso,
      notice: `คลังฐานข้อมูลยาและคำศัพท์ทางการแพทย์ ${mergedEntries.length} รายการ สังเคราะห์จาก Mahidol DIC, กองยา อย. และแนวทาง RDU กระทรวงสาธารณสุข`,
      categories: [...catMap.values()],
      entries: mergedEntries,
    },
    added,
    updated,
  };
}

function isDirectCliRun() {
  if (!process.argv[1]) return false;
  const selfPath = path.resolve(fileURLToPath(import.meta.url));
  const invokedPath = path.resolve(process.argv[1]);
  return process.platform === 'win32'
    ? selfPath.toLowerCase() === invokedPath.toLowerCase()
    : selfPath === invokedPath;
}

if (isDirectCliRun()) {
  const args = process.argv.slice(2);
  const mergeMode = args.includes('--merge');
  const mdPath = args.find((a) => !a.startsWith('--'));
  if (!mdPath) {
    console.error('Usage: node scripts/import_drugs_md.mjs [--merge] <path-to-markdown>');
    process.exit(1);
  }

  const outPath = fileURLToPath(new URL('../extension/data/drugs_database.json', import.meta.url));
  const text = await readFile(mdPath, 'utf8');
  const imported = parseDrugsMarkdown(text);

  if (mergeMode) {
    const existing = JSON.parse(await readFile(outPath, 'utf8'));
    const { db, added, updated } = mergeDatabase(existing, imported);
    await writeFile(outPath, `${JSON.stringify(db, null, 2)}\n`, 'utf8');
    console.log(`✔ Merged +${added} new, ${updated} updated -> ${db.entries.length} total entries across ${db.categories.length} categories in extension/data/drugs_database.json`);
  } else {
    await writeFile(outPath, `${JSON.stringify(imported, null, 2)}\n`, 'utf8');
    console.log(`✔ Imported ${imported.entries.length} entries across ${imported.categories.length} categories -> extension/data/drugs_database.json`);
  }
}
