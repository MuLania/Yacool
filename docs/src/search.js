/**
 * Yacool — search logic.
 *
 * Pure functions (no chrome.* APIs) so they can be unit-tested with Node.
 *
 * Matching rules, strongest first:
 *   exact    the whole selection equals a drug keyword       (keywords + exact_keywords + names)
 *   contains the selection contains a drug keyword           (keywords + names only)
 *   partial  the selection is part of a drug keyword         (e.g. "พาราเซต") — shown as "possibly related"
 *   symptom  the selection matches a curated symptom tag     (only when no drug name matched; controlled drugs excluded)
 * Comparison ignores case, all whitespace, common punctuation and zero-width
 * characters, and folds Thai digits and the decomposed SARA AM.
 */

const ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF\u00AD]/g;
const PUNCTUATION = /[\u2018\u2019\u201C\u201D"'`´()[\]{}<>«»,.;:!?|\\/_*~^+=#@$%&-]+/g;
const THAI_DIGITS = /[\u0E50-\u0E59]/g;
// NIKHAHIT + SARA AA (often produced by PDF copy) -> SARA AM
const DECOMPOSED_SARA_AM = /\u0E4D\u0E32/g;

export function normalize(text) {
  return String(text ?? '')
    .normalize('NFC')
    .replace(ZERO_WIDTH, '')
    .replace(DECOMPOSED_SARA_AM, '\u0E33')
    .replace(THAI_DIGITS, (d) => String(d.charCodeAt(0) - 0x0e50))
    .toLowerCase()
    .replace(PUNCTUATION, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Normalised text with every space removed — used as the comparison key. */
export function compact(text) {
  return normalize(text).replace(/ /g, '');
}

/**
 * Colloquial Thai (and common English) symptom synonym groups.
 * When a user searches any phrase in a group, sibling terms are checked
 * against curated `entry.symptoms` tags so everyday wording ("ปวดหัว",
 * "ตัวร้อน", "ท้องร่วง") matches medical wording ("ปวดศีรษะ", "มีไข้", "ท้องเสีย").
 */
export const SYMPTOM_SYNONYM_GROUPS = Object.freeze([
  ['ปวดหัว', 'ปวดศีรษะ', 'ปวดขมับ', 'headache'],
  ['มีไข้', 'ตัวร้อน', 'เป็นไข้', 'ลดไข้', 'ไข้ขึ้น', 'ไข้สูง', 'fever'],
  ['ปวดเมื่อย', 'เมื่อยตัว', 'ปวดตัว', 'ปวดกล้ามเนื้อ', 'ปวดเมื่อยกล้ามเนื้อ', 'ตึงคอ'],
  ['ท้องเสีย', 'ถ่ายเหลว', 'ท้องร่วง', 'อุจจาระร่วง', 'ถ่ายท้อง', 'diarrhea'],
  ['ท้องผูก', 'ถ่ายยาก', 'ไม่ถ่าย', 'อึไม่ออก', 'constipation'],
  ['กรดไหลย้อน', 'แสบร้อนกลางอก', 'แสบท้อง', 'แสบยอดอก', 'โรคกระเพาะ', 'ปวดท้องโรคกระเพาะ', 'gerd'],
  ['ท้องอืด', 'ท้องเฟ้อ', 'แน่นท้อง', 'มีลมในท้อง', 'จุกเสียด', 'จุกเสียดแน่นท้อง'],
  ['น้ำมูกไหล', 'น้ำมูก', 'แพ้อากาศ', 'ภูมิแพ้', 'ภูมิแพ้อากาศ', 'จาม', 'allergy'],
  ['คัดจมูก', 'แน่นจมูก', 'จมูกตัน'],
  ['ผื่นคัน', 'คันผิวหนัง', 'ผื่นแพ้', 'ผื่นแพ้สัมผัส', 'คันตามตัว'],
  ['ลมพิษ', 'ผื่นลมพิษ'],
  ['ปวดประจำเดือน', 'ปวดท้องเมนส์', 'ปวดเมนส์', 'ปวดท้องประจำเดือน', 'ปวดบิดประจำเดือน'],
  ['คลื่นไส้', 'อาเจียน', 'พะอืดพะอม', 'อ้วก', 'อยากอ้วก'],
  ['ร้อนใน', 'แผลในปาก', 'แผลร้อนใน'],
  ['ตาแห้ง', 'แสบตา', 'เคืองตา', 'ระคายเคืองตา'],
  ['ไอมีเสมหะ', 'มีเสมหะ', 'เสมหะ', 'เสมหะข้นเหนียว', 'ขับเสมหะ', 'ละลายเสมหะ'],
  ['ไอแห้ง', 'ไอกลางคืน', 'ไอค่อกแค่ก'],
  ['ปวดฟัน', 'ปวดเหงือก'],
  ['ปวดข้อ', 'ปวดเข่า', 'ข้ออักเสบ', 'ข้อเข่าเสื่อม', 'รูมาตอยด์'],
  ['สิว', 'เป็นสิว', 'สิวอักเสบ', 'สิวอุดตัน', 'สิวเสี้ยน'],
  ['เหน็บชา', 'มือเท้าชา', 'ชาปลายมือปลายเท้า', 'ปลายประสาทอักเสบ'],
  ['ไมเกรน', 'ปวดไมเกรน', 'ปวดหัวข้างเดียว'],
]);

const COMPACT_SYNONYM_GROUPS = SYMPTOM_SYNONYM_GROUPS.map((group) => group.map((term) => compact(term)).filter(Boolean));

function expandSymptomQueries(q, minContainLength) {
  const queries = new Set([q]);
  for (const group of COMPACT_SYNONYM_GROUPS) {
    const hit = group.some((term) => q === term || (term.length >= minContainLength && q.includes(term)));
    if (hit) {
      for (const term of group) queries.add(term);
    }
  }
  return [...queries];
}

const SCORE = { exact: 1000, contains: 500, partial: 100, symptomExact: 60, symptomContains: 40, symptomPartial: 20 };

/**
 * Build a reusable index from normalised database entries.
 * Controlled drugs are excluded from symptom-search indexing as a clinical safety guard.
 * @param {Array<object>} entries
 */
export function buildIndex(entries) {
  const index = [];
  entries.forEach((entry, position) => {
    const seen = new Set();
    const add = (text, mode) => {
      const key = compact(text);
      if (!key || seen.has(key + mode)) return;
      seen.add(key + mode);
      index.push({ key, mode, position, entry });
    };
    const nameMode = entry.type === 'term' ? 'exact' : 'contain';
    [entry.thai_name, entry.generic_name].forEach((k) => add(k, nameMode));
    (entry.keywords ?? []).forEach((k) => add(k, 'contain'));
    (entry.exact_keywords ?? []).forEach((k) => add(k, 'exact'));
    if (entry.safety_tag !== 'controlled') {
      (entry.symptoms ?? []).forEach((s) => add(s, 'symptom'));
    }
  });
  return index;
}

function isHousehold(entry) {
  return entry.safety_tag === 'household' || Boolean(entry.household_remedy);
}

/**
 * @param {string} query   raw selected or typed text
 * @param {Array} index    result of buildIndex
 * @param {object} options { maxQueryLength, minContainLength, minPartialLength, minSymptomContainLength, maxResults, includeSymptoms }
 * @returns {{ query: string, matchMode: 'drug' | 'symptom' | 'none', results: Array<{ entry, matchType, matchedKeyword, score }> }}
 */
export function search(query, index, options = {}) {
  const {
    maxQueryLength = 200,
    minContainLength = 3,
    minPartialLength = 4,
    minSymptomContainLength = 4,
    maxResults = 5,
    includeSymptoms = true,
  } = options;

  const cleanQuery = normalize(String(query ?? '').slice(0, maxQueryLength));
  const q = cleanQuery.replace(/ /g, '');
  if (!q) return { query: cleanQuery, matchMode: 'none', results: [] };

  const bestDrug = new Map(); // entry.id -> match
  for (const item of index) {
    if (item.mode === 'symptom') continue;
    let matchType = null;
    let score = 0;
    if (q === item.key) {
      matchType = 'exact';
      score = SCORE.exact + item.key.length;
    } else if (item.mode === 'contain' && item.key.length >= minContainLength && q.includes(item.key)) {
      matchType = 'contains';
      score = SCORE.contains + item.key.length;
    } else if (item.mode === 'contain' && q.length >= minPartialLength && item.key.startsWith(q)) {
      matchType = 'partial';
      score = SCORE.partial + q.length;
    }
    if (!matchType) continue;

    const previous = bestDrug.get(item.entry.id);
    if (!previous || score > previous.score) {
      bestDrug.set(item.entry.id, {
        entry: item.entry,
        matchType,
        matchedKeyword: item.key,
        score,
        position: item.position,
      });
    }
  }

  // Only keep the strongest drug tier: exact beats contains beats partial
  // (e.g. "ยาน้ำพาราเซตามอล" shows only the syrup, not every paracetamol).
  let results = [...bestDrug.values()];
  if (results.length > 0) {
    const tier = ['exact', 'contains', 'partial'].find((type) => results.some((r) => r.matchType === type));
    results = results.filter((r) => r.matchType === tier);
    // Within "contains", if one match's keyword strictly contains another's
    // (e.g. "พาราเซตามอล500" > "พาราเซตามอล"), drop the less-specific ones.
    if (tier === 'contains' && results.length > 1) {
      results = results.filter(
        (r) => !results.some((other) => other !== r && other.matchedKeyword.length > r.matchedKeyword.length && other.matchedKeyword.includes(r.matchedKeyword)),
      );
    }
    results.sort((a, b) => b.score - a.score || a.position - b.position);
    return {
      query: cleanQuery,
      matchMode: 'drug',
      results: results.slice(0, maxResults).map(({ position, ...rest }) => rest),
    };
  }

  // Fallback: curated symptom search when no drug name matched.
  if (!includeSymptoms) {
    return { query: cleanQuery, matchMode: 'none', results: [] };
  }

  const symptomQueries = expandSymptomQueries(q, minSymptomContainLength);
  const bestSymptom = new Map();
  for (const item of index) {
    if (item.mode !== 'symptom' || item.entry.safety_tag === 'controlled') continue;
    let bestScore = 0;
    let bestTier = null;
    for (const sq of symptomQueries) {
      const directBonus = sq === q ? 10 : 0;
      let tier = null;
      let score = 0;
      if (sq === item.key) {
        tier = 'exact';
        score = SCORE.symptomExact + directBonus + item.key.length;
      } else if (item.key.length >= minSymptomContainLength && sq.includes(item.key)) {
        tier = 'contains';
        score = SCORE.symptomContains + directBonus + item.key.length;
      } else if (sq.length >= minPartialLength && item.key.startsWith(sq)) {
        tier = 'partial';
        score = SCORE.symptomPartial + directBonus + sq.length;
      }
      if (score > bestScore) {
        bestScore = score;
        bestTier = tier;
      }
    }
    if (!bestScore) continue;

    const previous = bestSymptom.get(item.entry.id);
    if (!previous || bestScore > previous.score) {
      bestSymptom.set(item.entry.id, {
        entry: item.entry,
        matchType: 'symptom',
        symptomTier: bestTier,
        matchedKeyword: item.key,
        score: bestScore,
        position: item.position,
        household: isHousehold(item.entry),
      });
    }
  }

  let symptomResults = [...bestSymptom.values()];
  if (symptomResults.length === 0) {
    return { query: cleanQuery, matchMode: 'none', results: [] };
  }

  // Keep only the strongest symptom tier (exact > contains > partial) so e.g.
  // exact "ท้องเสีย" (ORS, Loperamide) does not pull in partial "ท้องเสียติดเชื้อแบคทีเรีย" (antibiotics).
  const strongestSymptomTier = ['exact', 'contains', 'partial'].find((t) => symptomResults.some((r) => r.symptomTier === t));
  symptomResults = symptomResults.filter((r) => r.symptomTier === strongestSymptomTier);

  // Household remedies always rank first in symptom search, then specificity score, then DB order.
  symptomResults.sort((a, b) => Number(b.household) - Number(a.household) || b.score - a.score || a.position - b.position);
  return {
    query: cleanQuery,
    matchMode: 'symptom',
    results: symptomResults.slice(0, maxResults).map(({ position, household, symptomTier, ...rest }) => rest),
  };
}
