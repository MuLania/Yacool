/**
 * Yacool — deep ReadAloud (Web Speech) and clipboard module.
 *
 * Ports the full speech engine (voice loading, local-voice preference,
 * Thai/English chunk switching, Chrome GC queue retention, runId race guard,
 * and one-time missing-Thai-voice notice) behind an injectable adapter seam
 * so it can be tested deterministically in Node.
 */
import { CONFIG } from './config.js';

export function pickVoice(voices, lang) {
  const list = Array.isArray(voices) ? voices : [];
  const target = String(lang || '').toLowerCase();
  if (!target) return null;
  const base = target.split('-')[0];
  return (
    list.find((v) => v?.lang?.toLowerCase() === target && v.localService) ||
    list.find((v) => v?.lang?.toLowerCase() === target) ||
    list.find((v) => v?.lang?.toLowerCase().startsWith(base) && v.localService) ||
    list.find((v) => v?.lang?.toLowerCase().startsWith(base)) ||
    null
  );
}

export function buildEntryChunks(entry, sections, defaultLang = CONFIG.UI.TTS_LANG) {
  if (!entry) return [];
  const chunks = [];
  const push = (text, lang = defaultLang) => {
    const cleaned = String(text ?? '').replace(/\s+/g, ' ').trim();
    if (cleaned) chunks.push({ text: cleaned, lang });
  };

  push(entry.thai_name, defaultLang);
  if (entry.generic_name) push(entry.generic_name, 'en-US');

  for (const sec of sections || []) {
    push(sec.label, defaultLang);
    for (const item of sec.items || []) push(item, defaultLang);
    for (const sub of sec.subSections || []) {
      push(sub.label, defaultLang);
      for (const item of sub.items || []) push(item, defaultLang);
    }
  }
  return chunks;
}

export function createReadAloud(adapter = {}) {
  const synth = adapter.speechSynthesis !== undefined
    ? adapter.speechSynthesis
    : (typeof speechSynthesis !== 'undefined' ? speechSynthesis : null);
  const createUtterance = adapter.createUtterance
    ?? ((text) => (typeof SpeechSynthesisUtterance !== 'undefined' ? new SpeechSynthesisUtterance(text) : null));
  const setTimeoutFn = adapter.setTimeoutFn ?? setTimeout;
  const clearTimeoutFn = adapter.clearTimeoutFn ?? clearTimeout;
  const onStateChange = adapter.onStateChange ?? (() => {});
  const onChunkStart = adapter.onChunkStart ?? (() => {});
  const onNotice = adapter.onNotice ?? (() => {});

  const supported = Boolean(synth && (adapter.createUtterance || typeof SpeechSynthesisUtterance !== 'undefined'));

  let speaking = false;
  let runId = 0;
  let queue = [];
  let voiceChecked = false;

  async function ensureVoices() {
    let voices = synth.getVoices?.() || [];
    if (voices.length === 0 && typeof synth.addEventListener === 'function') {
      await new Promise((resolve) => {
        const timer = setTimeoutFn(resolve, 1200);
        synth.addEventListener(
          'voiceschanged',
          () => {
            clearTimeoutFn(timer);
            resolve();
          },
          { once: true },
        );
      });
      voices = synth.getVoices?.() || [];
    }
    return voices;
  }

  function resetState() {
    speaking = false;
    queue = [];
    onStateChange(false);
  }

  function stop() {
    runId += 1;
    if (supported) {
      try { synth.cancel?.(); } catch { /* ignore */ }
    }
    resetState();
  }

  async function start(chunks, { rate = CONFIG.UI.TTS_RATE, defaultLang = CONFIG.UI.TTS_LANG } = {}) {
    if (!supported) {
      onNotice('ttsUnsupported');
      return false;
    }
    const list = Array.isArray(chunks) ? chunks.filter((c) => c && String(c.text || '').trim()) : [];
    const hadActiveSpeech = Boolean(speaking || synth.speaking || synth.pending);
    stop();
    if (list.length === 0) return false;

    const id = ++runId;
    const voices = await ensureVoices();
    if (hadActiveSpeech) {
      await new Promise((resolve) => setTimeoutFn(resolve, 50));
    }
    if (id !== runId) return false;

    const thVoice = pickVoice(voices, defaultLang);
    const enVoice = pickVoice(voices, 'en-US');
    if (!thVoice && !voiceChecked) onNotice('ttsNoThaiVoice');
    voiceChecked = true;

    speaking = true;
    onStateChange(true);

    const safeRate = Number(rate) > 0 ? Number(rate) : CONFIG.UI.TTS_RATE;
    list.forEach((chunk, idx) => {
      const utterance = createUtterance(chunk.text);
      if (!utterance) return;
      utterance.lang = chunk.lang || defaultLang;
      utterance.rate = safeRate;
      const voice = String(utterance.lang).toLowerCase().startsWith('en') ? enVoice : thVoice;
      if (voice) utterance.voice = voice;
      utterance.onstart = () => {
        if (id === runId) onChunkStart(chunk, idx);
      };
      utterance.onend = () => {
        if (id === runId && idx === list.length - 1) resetState();
      };
      utterance.onerror = (event) => {
        if (id === runId && event?.error !== 'interrupted' && event?.error !== 'canceled') stop();
      };
      queue.push(utterance);
      synth.speak(utterance);
    });

    return true;
  }

  return {
    supported,
    isSpeaking: () => speaking,
    start,
    stop,
  };
}

export async function copyText(text, adapter = {}) {
  const value = String(text ?? '');
  if (!value) return false;

  const clipboard = adapter.clipboard !== undefined
    ? adapter.clipboard
    : (typeof navigator !== 'undefined' ? navigator.clipboard : null);
  const doc = adapter.document !== undefined
    ? adapter.document
    : (typeof document !== 'undefined' ? document : null);
  const timeoutMs = adapter.timeoutMs ?? 150;

  if (clipboard?.writeText) {
    try {
      let ok = false;
      await Promise.race([
        clipboard.writeText(value).then(() => { ok = true; }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), timeoutMs)),
      ]);
      if (ok) return true;
    } catch {
      /* fall back to execCommand */
    }
  }

  if (doc?.createElement && doc?.body && typeof doc.execCommand === 'function') {
    const ta = doc.createElement('textarea');
    ta.value = value;
    ta.style.cssText = 'position:fixed;opacity:0';
    doc.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = Boolean(doc.execCommand('copy')); } catch { ok = false; }
    ta.remove();
    return ok;
  }

  return false;
}
