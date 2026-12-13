/*
 * TTS 引擎：本地服务器 /api/tts 单一路径，失败才回退浏览器语音
 *
 * 关键约束（Safari 自动播放策略）：Audio.play() 必须在用户手势的同步调用栈内，
 * 一旦经过 await（哪怕是微任务）就会脱离手势上下文而被静默拦截。
 * 因此 speak() 全程同步：先同步读 serverOk 标志（页面加载时后台探测写入），
 * 立即 play()；服务器实际失败时由 onerror 降级到浏览器语音。
 *
 * - 走 http://localhost:8600 时：所有文本由服务端合成（Azure 神经语音或 macOS say 女声）
 * - 双击 file:// 直开（无服务器）时：直接用浏览器 speechSynthesis，偏好女声
 */

const TTS = (() => {
  let audioSource = localStorage.getItem('ogdenAccent') || 'uk';
  let serverOk = null;          // null=未探测, true=服务器可用, false=不可用（后台探测写入）
  let currentAudio = null;
  let currentBtn = null;

  // ---------- 后台探测（不阻塞 speak）：页面加载后立刻发起，结果写入 serverOk ----------
  function probeServerAsync() {
    if (typeof location === 'undefined' || !location.protocol.startsWith('http')) {
      serverOk = false;
      return;
    }
    fetch('api/tts?probe=1&text=ok&accent=' + audioSource)
      .then(r => { serverOk = r.ok; })
      .catch(() => { serverOk = false; });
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
  const MALE_HINT = /male|daniel|alex|fred|tom|david|mark|george|james|oliver|rishi|aman|aaron|arthur/i;

  function pickVoice(accent) {
    const voices = speechSynthesis.getVoices();
    if (!voices.length) return null;   // 列表未加载完成——宁可晚说也不用系统默认（可能男声）
    const want = accent === 'us' ? ['en-US', 'en_S'] : ['en-GB', 'en_GB'];
    const inLang = v => want.some(l => v.lang.replace('_', '-') === l);
    return voices.find(v => inLang(v) && FEMALE_HINT.test(v.name))
        || voices.find(v => inLang(v) && !MALE_HINT.test(v.name))
        || voices.find(v => FEMALE_HINT.test(v.name))
        || voices.find(v => inLang(v))
        || voices.find(v => v.lang.startsWith('en') && !MALE_HINT.test(v.name))
        || null;
  }

  function speakBrowser(text, rate, onEnd) {
    try {
      const start = () => {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        const v = pickVoice(audioSource);
        if (v) u.voice = v;
        u.rate = rate;
        u.onend = onEnd;
        u.onerror = onEnd;
        speechSynthesis.speak(u);
      };
      if (speechSynthesis.getVoices().length) { start(); return; }
      let waited = 0;
      const iv = setInterval(() => {
        waited += 100;
        if (speechSynthesis.getVoices().length || waited >= 600) { clearInterval(iv); start(); }
      }, 100);
    } catch (e) { onEnd(); }
  }

  // ---------- 播放：fetch → blob → Audio（消除 Safari 连续 Audio 请求的一拍延迟） ----------
  // 直接 new Audio(url) 在 Safari 下连续点击时会出现"点下一个响上一个"的排队错位；
  // 改为每次点击立即 fetch 音频（缓存命中 ~5ms），转 blob URL 后再播，且用
  // AbortController 立即掐断上一次未完成的请求——出声的永远是最后点的那个词。
  let abortCtrl = null;

  let currentBlobUrl = null;    // 当前播放中的 blob URL（中断时必须 revoke，否则泄漏）

  function playFetched(url, onEnded, onFailed) {
    // 掐断上一次还没完成的 fetch
    if (abortCtrl) { try { abortCtrl.abort(); } catch (e) {} }
    const ctrl = new AbortController();
    abortCtrl = ctrl;

    fetch(url, { signal: ctrl.signal })
      .then(r => {
        if (!r.ok) throw new Error('http ' + r.status);
        return r.blob();
      })
      .then(blob => {
        if (ctrl.signal.aborted || abortCtrl !== ctrl) return;   // 已被新点击取代
        const blobUrl = URL.createObjectURL(blob);
        currentBlobUrl = blobUrl;
        const a = new Audio(blobUrl);
        currentAudio = a;
        let finished = false;
        const cleanup = () => {
          URL.revokeObjectURL(blobUrl);
          if (currentBlobUrl === blobUrl) currentBlobUrl = null;
          if (currentAudio === a) currentAudio = null;
        };
        const done = () => {
          if (finished) return;
          finished = true;
          cleanup();
          onEnded();
        };
        const fail = () => {
          if (finished) return;
          finished = true;
          cleanup();
          onFailed();
        };
        a.onended = done;
        a.onerror = fail;
        a.play().catch(fail);
      })
      .catch(err => {
        if (err && err.name === 'AbortError') return;   // 被新点击掐断，静默
        onFailed();
      });
  }

  // ---------- 对外接口（全同步，保持手势上下文） ----------
  let lastSpeakKey = '';
  let lastSpeakTime = 0;

  function speak(text, rate, btn) {
    if (!text) return;
    const key = text + '|' + rate + '|' + audioSource;
    const now = Date.now();
    if (key === lastSpeakKey && now - lastSpeakTime < 200) return;
    lastSpeakKey = key;
    lastSpeakTime = now;

    stop();
    if (btn) { btn.classList.add('playing'); currentBtn = btn; }
    const clear = () => {
      if (btn) btn.classList.remove('playing');
      if (currentBtn === btn) currentBtn = null;
    };

    // serverOk 尚未探测完成时（页面刚打开就点击）：乐观尝试服务器路径，
    // 失败由 fetch 失败降级浏览器语音——fetch 不受手势限制，只有 play 受。
    if (serverOk !== false) {
      playFetched(serverUrl(text, rate), clear, () => speakBrowser(text, rate, clear));
      return;
    }
    speakBrowser(text, rate, clear);
  }

  function stop() {
    if (abortCtrl) { try { abortCtrl.abort(); } catch (e) {} abortCtrl = null; }
    if (currentAudio) {
      const a = currentAudio;
      currentAudio = null;
      a.onended = null;
      a.onerror = null;
      try { a.pause(); } catch (e) {}
      try { a.src = ''; a.load(); } catch (e) {}   // 强制释放解码资源
    }
    if (currentBlobUrl) { try { URL.revokeObjectURL(currentBlobUrl); } catch (e) {} currentBlobUrl = null; }
    try { speechSynthesis.cancel(); } catch (e) {}
    if (currentBtn) { currentBtn.classList.remove('playing'); currentBtn = null; }
  }

  function setAccent(a) {
    audioSource = a;
    try { localStorage.setItem('ogdenAccent', a); } catch (e) {}
    probeServerAsync();   // 口音变了重新探测（缓存键含口音）
  }
  function getAccent() { return audioSource; }

  // voices 列表是异步加载的，触发一次预热；同时后台探测服务器
  if ('speechSynthesis' in window) speechSynthesis.getVoices();
  probeServerAsync();

  return { speak, stop, setAccent, getAccent };
})();
