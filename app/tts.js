/*
 * TTS 引擎：本地服务器 /api/tts 单一路径，失败才回退浏览器语音
 *
 * - 走 http://localhost:8600 时：所有文本都由服务端合成
 *   （配置了 Azure 则用神经语音 Sonia/Jenny，否则 macOS say 女声 Flo/Samantha），
 *   服务端带缓存，每个文本只读一遍
 * - 双击 file:// 直开（无服务器）时：直接用浏览器 speechSynthesis，偏好女声
 */

const TTS = (() => {
  let audioSource = localStorage.getItem('ogdenAccent') || 'uk';
  let serverOk = null;          // null=未探测, true=服务器可用, false=不可用
  let currentAudio = null;
  let currentBtn = null;

  // ---------- 探测服务器 /api/tts 是否可用（只探一次） ----------
  async function probeServer() {
    if (serverOk !== null) return serverOk;
    if (typeof location === 'undefined' || !location.protocol.startsWith('http')) { serverOk = false; return false; }
    try {
      const r = await fetch('api/tts?text=ok&accent=' + audioSource, { method: 'GET' });
      serverOk = r.ok;
    } catch (e) {
      serverOk = false;
    }
    return serverOk;
  }

  function serverUrl(text, rate) {
    const p = new URLSearchParams();
    p.set('text', text);
    p.set('accent', audioSource === 'us' ? 'us' : 'uk');
    if (rate && rate !== 1) p.set('rate', String(Math.round(rate * 150)));
    return 'api/tts?' + p.toString();
  }

  // ---------- 浏览器 speechSynthesis（file:// 兜底，偏好女声） ----------
  const FEMALE_HINT = /female|samantha|karen|moira|tessa|fiona|kate|serena|allison|ava|susan|zoe|victoria|flo|shelley|sandy|joanna|stephanie/i;

  function pickVoice(accent) {
    const voices = speechSynthesis.getVoices();
    const want = accent === 'us' ? ['en-US', 'en_S'] : ['en-GB', 'en_GB'];
    for (const lang of want) {
      const v = voices.find(v => v.lang.replace('_', '-') === lang && FEMALE_HINT.test(v.name));
      if (v) return v;
    }
    for (const lang of want) {
      const v = voices.find(v => v.lang.replace('_', '-') === lang);
      if (v) return v;
    }
    return voices.find(v => v.lang.startsWith('en') && FEMALE_HINT.test(v.name))
        || voices.find(v => v.lang.startsWith('en')) || voices[0];
  }

  function speakBrowser(text, rate, onEnd) {
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.voice = pickVoice(audioSource);
      u.rate = rate;
      u.onend = onEnd;
      u.onerror = onEnd;
      speechSynthesis.speak(u);
    } catch (e) { onEnd(); }
  }

  function playUrl(url, onEnded, onFailed) {
    currentAudio = new Audio(url);
    currentAudio.onended = onEnded;
    currentAudio.onerror = onFailed;
    currentAudio.play().catch(onFailed);
  }

  // ---------- 对外接口 ----------
  async function speak(text, rate, btn) {
    if (!text) return;
    stop();
    if (btn) { btn.classList.add('playing'); currentBtn = btn; }
    const clear = () => {
      if (btn) btn.classList.remove('playing');
      if (currentBtn === btn) currentBtn = null;
    };

    if (await probeServer()) {
      // 服务器路径：一条链，失败就降浏览器语音（只降一级，不再叠加）
      playUrl(serverUrl(text, rate), clear, () => speakBrowser(text, rate, clear));
      return;
    }
    speakBrowser(text, rate, clear);
  }

  function stop() {
    if (currentAudio) { currentAudio.pause(); currentAudio = null; }
    try { speechSynthesis.cancel(); } catch (e) {}
    if (currentBtn) { currentBtn.classList.remove('playing'); currentBtn = null; }
  }

  function setAccent(a) {
    audioSource = a;
    serverOk = null;  // 重新探测（缓存键含口音，无需重置也行，但保险起见）
    try { localStorage.setItem('ogdenAccent', a); } catch (e) {}
  }
  function getAccent() { return audioSource; }

  // voices 列表是异步加载的，触发一次预热
  if ('speechSynthesis' in window) speechSynthesis.getVoices();

  return { speak, stop, setAccent, getAccent };
})();
