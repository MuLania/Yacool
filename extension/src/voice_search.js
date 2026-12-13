/**
 * Yacool — Voice Search (Web SpeechRecognition) module.
 *
 * Wraps SpeechRecognition / webkitSpeechRecognition behind an injectable
 * adapter seam so Thai/English voice queries can be tested deterministically
 * in Node and degrade gracefully when unsupported or microphone access is denied.
 */

export function createVoiceSearch(adapter = {}) {
  const RecognitionCtor = adapter.RecognitionCtor !== undefined
    ? adapter.RecognitionCtor
    : (typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition || null) : null);
  const onStateChange = adapter.onStateChange ?? (() => {});
  const onResult = adapter.onResult ?? (() => {});
  const onError = adapter.onError ?? (() => {});

  const supported = typeof RecognitionCtor === 'function';
  let recognition = null;
  let listening = false;

  function setListening(next) {
    if (listening === next) return;
    listening = next;
    onStateChange(next);
  }

  function stop() {
    if (recognition) {
      const active = recognition;
      recognition = null;
      try { active.stop?.(); } catch { /* ignore */ }
    }
    setListening(false);
  }

  function start({ lang = 'th-TH' } = {}) {
    if (!supported) {
      onError('unsupported');
      return false;
    }
    stop();

    const rec = new RecognitionCtor();
    rec.lang = lang;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.continuous = false;

    rec.onstart = () => {
      if (recognition === rec) setListening(true);
    };
    rec.onresult = (event) => {
      if (recognition !== rec) return;
      const transcript = String(event?.results?.[0]?.[0]?.transcript ?? '').trim();
      if (transcript) onResult(transcript);
    };
    rec.onerror = (event) => {
      if (recognition !== rec) return;
      const code = String(event?.error || 'error');
      recognition = null;
      setListening(false);
      if (code !== 'aborted') onError(code);
    };
    rec.onend = () => {
      if (recognition === rec) recognition = null;
      setListening(false);
    };

    recognition = rec;
    try {
      rec.start();
      setListening(true);
      return true;
    } catch {
      recognition = null;
      setListening(false);
      onError('error');
      return false;
    }
  }

  return {
    supported,
    isListening: () => listening,
    start,
    stop,
  };
}
