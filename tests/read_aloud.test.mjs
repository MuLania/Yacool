// Unit tests for ReadAloud (voice selection, bilingual chunks, race guard,
// missing-voice notice) and copyText fallback.
// Run: node --test "tests/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickVoice, buildEntryChunks, createReadAloud, copyText } from '../extension/src/read_aloud.js';

function fakeSynth({ voices = [], asyncVoices = false } = {}) {
  const spoken = [];
  let cancelCount = 0;
  let voicesReady = !asyncVoices;
  const listeners = new Map();

  return {
    spoken,
    get cancelCount() { return cancelCount; },
    speaking: false,
    pending: false,
    getVoices() { return voicesReady ? voices : []; },
    addEventListener(type, fn) { listeners.set(type, fn); },
    fireVoicesChanged() {
      voicesReady = true;
      const fn = listeners.get('voiceschanged');
      if (fn) { listeners.delete('voiceschanged'); fn(); }
    },
    cancel() {
      cancelCount += 1;
      this.speaking = false;
    },
    speak(utterance) {
      this.speaking = true;
      spoken.push(utterance);
    },
  };
}

test('pickVoice prefers localService exact match, then exact, then prefix', () => {
  const voices = [
    { name: 'Cloud TH', lang: 'th-TH', localService: false },
    { name: 'Local TH', lang: 'th-TH', localService: true },
    { name: 'EN Generic', lang: 'en-GB', localService: true },
  ];
  assert.equal(pickVoice(voices, 'th-TH').name, 'Local TH');
  assert.equal(pickVoice(voices, 'en-US').name, 'EN Generic');
  assert.equal(pickVoice(voices, 'ja-JP'), null);
});

test('buildEntryChunks assigns th-TH to Thai fields and en-US to generic_name', () => {
  const entry = { thai_name: 'พาราเซตามอล', generic_name: 'Paracetamol' };
  const sections = [
    {
      label: 'สรรพคุณ',
      items: ['ลดไข้'],
      subSections: [{ label: 'เมื่อลืมยา', items: ['ทานทันทีที่นึกได้'] }],
    },
  ];
  const chunks = buildEntryChunks(entry, sections, 'th-TH');
  assert.deepEqual(chunks, [
    { text: 'พาราเซตามอล', lang: 'th-TH' },
    { text: 'Paracetamol', lang: 'en-US' },
    { text: 'สรรพคุณ', lang: 'th-TH' },
    { text: 'ลดไข้', lang: 'th-TH' },
    { text: 'เมื่อลืมยา', lang: 'th-TH' },
    { text: 'ทานทันทีที่นึกได้', lang: 'th-TH' },
  ]);
});

test('createReadAloud speaks chunks with matching voices, tracks state, and stops cleanly on race', async () => {
  const synth = fakeSynth({
    voices: [
      { name: 'Pattara', lang: 'th-TH', localService: true },
      { name: 'Zira', lang: 'en-US', localService: true },
    ],
  });
  const states = [];
  const started = [];
  const notices = [];

  const tts = createReadAloud({
    speechSynthesis: synth,
    createUtterance: (text) => ({ text }),
    setTimeoutFn: (fn) => { fn(); return 0; },
    clearTimeoutFn: () => {},
    onStateChange: (s) => states.push(s),
    onChunkStart: (chunk) => started.push(chunk.text),
    onNotice: (key) => notices.push(key),
  });

  const ok = await tts.start(
    [
      { text: 'พาราเซตามอล', lang: 'th-TH' },
      { text: 'Paracetamol', lang: 'en-US' },
    ],
    { rate: 1.1 },
  );
  assert.equal(ok, true);
  assert.equal(tts.isSpeaking(), true);
  assert.equal(notices.length, 0);
  assert.equal(synth.spoken.length, 2);
  assert.equal(synth.spoken[0].voice.name, 'Pattara');
  assert.equal(synth.spoken[1].voice.name, 'Zira');
  assert.equal(synth.spoken[0].rate, 1.1);

  synth.spoken[0].onstart();
  synth.spoken[1].onstart();
  assert.deepEqual(started, ['พาราเซตามอล', 'Paracetamol']);

  // Interrupted errors must not stop active speech; end of last chunk resets state.
  synth.spoken[0].onerror({ error: 'interrupted' });
  assert.equal(tts.isSpeaking(), true);
  synth.spoken[1].onend();
  assert.equal(tts.isSpeaking(), false);
  assert.equal(states.at(-1), false);
});

test('createReadAloud emits one-time ttsNoThaiVoice notice and aborts if stopped while waiting for voices', async () => {
  const synth = fakeSynth({ voices: [{ name: 'Zira', lang: 'en-US', localService: true }], asyncVoices: true });
  const notices = [];
  const tts = createReadAloud({
    speechSynthesis: synth,
    createUtterance: (text) => ({ text }),
    onNotice: (key) => notices.push(key),
  });

  // Start then stop before voiceschanged resolves -> must not speak.
  const pending = tts.start([{ text: 'พารา', lang: 'th-TH' }]);
  tts.stop();
  synth.fireVoicesChanged();
  assert.equal(await pending, false);
  assert.equal(synth.spoken.length, 0);

  // Now voices are ready (EN only) -> warns once.
  await tts.start([{ text: 'พารา', lang: 'th-TH' }]);
  await tts.start([{ text: 'พารา', lang: 'th-TH' }]);
  assert.deepEqual(notices, ['ttsNoThaiVoice']);
});

test('copyText uses clipboard first and falls back to execCommand on failure', async () => {
  let copied = '';
  const ok1 = await copyText('hello', {
    clipboard: { writeText: async (v) => { copied = v; } },
    document: null,
  });
  assert.equal(ok1, true);
  assert.equal(copied, 'hello');

  let removed = false;
  const ok2 = await copyText('fallback-text', {
    clipboard: { writeText: async () => { throw new Error('denied'); } },
    document: {
      body: { append() {} },
      createElement: () => ({
        value: '',
        style: {},
        select() {},
        remove() { removed = true; },
      }),
      execCommand: (cmd) => cmd === 'copy',
    },
  });
  assert.equal(ok2, true);
  assert.equal(removed, true);

  const ok3 = await copyText('fail', { clipboard: null, document: null });
  assert.equal(ok3, false);
});
