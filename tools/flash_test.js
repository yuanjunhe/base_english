// 闪卡行为测试：翻面按钮、翻面、背面内容结构
const fs = require('fs');
const vm = require('vm');

function el(id) {
  return {
    id, innerHTML: '', textContent: '', value: '', hidden: false,
    dataset: {}, style: {}, title: '',
    _cls: new Set(),
    classList: {
      add(...c) { c.forEach(x => this._s.add(x)); },
      remove(...c) { c.forEach(x => this._s.delete(x)); },
      toggle(c, f) { f === undefined ? (this._s.has(c) ? this._s.delete(c) : this._s.add(c)) : (f ? this._s.add(c) : this._s.delete(c)); },
      contains(c) { return this._s.has(c); },
      get _s() { return this._s2 || (this._s2 = new Set()); },
    },
    listeners: {},
    addEventListener(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); },
    setAttribute() {}, getAttribute() { return null; },
    querySelectorAll() { return []; }, querySelector() { return null; },
    closest() { return null; }, appendChild() {}, focus() {}, blur() {}, load() {},
    play() { return { catch() {} }; },
    click() {},
  };
}
// 修 classList 的 this 指向
function mkEl(id) {
  const e = el(id);
  const s = new Set();
  e.classList = {
    add: (...c) => c.forEach(x => s.add(x)),
    remove: (...c) => c.forEach(x => s.delete(x)),
    toggle: (c, f) => { if (f === undefined) { s.has(c) ? s.delete(c) : s.add(c); } else { f ? s.add(c) : s.delete(c); } },
    contains: c => s.has(c),
  };
  e._classes = s;
  return e;
}

const els = {};
global.document = {
  getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelector(sel) {
    if (sel === '[data-learn-switch-back]') return null;   // stub 下背面开关不渲染
    return { dataset: { cat: 'all' }, querySelectorAll() { return []; } };
  },
  querySelectorAll() { return []; },
  addEventListener() {},
  createElement() { return mkEl('tmp'); },
  documentElement: { dataset: {} },
  body: { style: {} },
  activeElement: { tagName: 'BODY' },
};
global.window = { addEventListener() {}, location: { origin: 'http://x', protocol: 'http:' } };
global.localStorage = { _s: {}, getItem(k) { return this._s[k] ?? null; }, setItem(k, v) { this._s[k] = String(v); } };
global.navigator = {};
global.Audio = function () { this.addEventListener = () => {}; this.load = () => {}; this.play = () => ({ catch() {} }); this.pause = () => {}; };
global.speechSynthesis = { getVoices() { return []; }, cancel() {}, speak() {} };
global.SpeechSynthesisUtterance = function () {};
global.fetch = () => Promise.reject(new Error('no fetch'));

const ctx = vm.createContext(global);
vm.runInContext(fs.readFileSync('app/data.js', 'utf8'), ctx);
vm.runInContext(fs.readFileSync('app/tts.js', 'utf8'), ctx);
const html = fs.readFileSync('app/index.html', 'utf8');
for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
  try { vm.runInContext(m[1], ctx); } catch (e) { console.log('script warn:', e.message.slice(0, 80)); }
}

// 打开闪卡
vm.runInContext('flashOpen()', ctx);
const wrap = els['flash-card-wrap'];
console.log('闪卡打开, flipped =', wrap._classes.has('flipped'));

// 模拟点击"查看释义"按钮
const flipBtn = mkEl('btn');
flipBtn.closest = sel => (sel.includes('flash-flip-btn') ? flipBtn : null);
const wrapListeners = wrap.listeners['click'] || [];
let flipped = false;
for (const fn of wrapListeners) {
  fn({ target: flipBtn, closest: sel => sel.includes('flash-flip-btn') ? flipBtn : null });
}
console.log('点击翻面按钮后 flipped =', wrap._classes.has('flipped'));
if (!wrap._classes.has('flipped')) { console.error('FAIL: 翻面按钮无效'); process.exit(1); }

// 再点一次翻回
for (const fn of wrapListeners) fn({ target: flipBtn, closest: sel => sel.includes('flash-flip-btn') ? flipBtn : null });
console.log('再点后 flipped =', wrap._classes.has('flipped'));

// 背面结构
const back = els['fc-back'].innerHTML;
const checks = ['flash-back-word', 'flash-back-zh', 'flash-back-core', 'flash-back-def', 'flash-back-ex', 'flash-back-flip', '近义词'];
const missing = checks.filter(c => !back.includes(c));
console.log('背面结构完整:', missing.length === 0 ? '是' : '缺 ' + missing);
if (missing.length) process.exit(1);

// 下一张
vm.runInContext("document.getElementById('flash-next').click()", ctx);
console.log('flash-progress:', els['flash-progress'].textContent);
console.log('ALL FLASHCARD CHECKS PASSED');
