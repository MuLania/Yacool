// Unit tests for VoiceSearch (Web SpeechRecognition adapter seam).
// Run: node --test "tests/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createVoiceSearch } from '../extension/src/voice_search.js';

test('createVoiceSearch reports unsupported cleanly when SpeechRecognition is missing', () => {
  const errors = [];
  const vs = createVoiceSearch({ RecognitionCtor: null, onError: (e) => errors.push(e) });
  assert.equal(vs.supported, false);
  assert.equal(vs.start(), false);
  assert.deepEqual(errors, ['unsupported']);
});

test('createVoiceSearch starts, delivers transcript, tracks listening state, and handles permission denial', () => {
  const instances = [];
  class FakeRecognition {
    constructor() {
      this.started = false;
      this.stopped = false;
      instances.push(this);
    }
    start() { this.started = true; }
    stop() { this.stopped = true; }
  }

  const states = [];
  const results = [];
  const errors = [];
  const vs = createVoiceSearch({
    RecognitionCtor: FakeRecognition,
    onStateChange: (s) => states.push(s),
    onResult: (t) => results.push(t),
    onError: (e) => errors.push(e),
  });

  assert.equal(vs.supported, true);
  assert.equal(vs.start({ lang: 'th-TH' }), true);
  assert.equal(vs.isListening(), true);
  assert.equal(instances[0].lang, 'th-TH');
  assert.equal(instances[0].started, true);

  instances[0].onresult({ results: [[{ transcript: '  พาราเซตามอล  ' }]] });
  assert.deepEqual(results, ['พาราเซตามอล']);
  instances[0].onend();
  assert.equal(vs.isListening(), false);
  assert.deepEqual(states, [true, false]);

  // Permission denial resets state and emits code without crashing
  vs.start({ lang: 'en-US' });
  instances[1].onerror({ error: 'not-allowed' });
  assert.equal(vs.isListening(), false);
  assert.deepEqual(errors, ['not-allowed']);
});
