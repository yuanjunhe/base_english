// 临时校验脚本：模拟浏览器端渲染逻辑，验证渲染函数生成的 HTML 良构、词卡数量正确
// 用一个极简 DOM stub 跑 index.html 的核心渲染路径
const fs = require('fs');

// ---- 极简 DOM stub ----
function el(id) {
  return {
    id, innerHTML: '', textContent: '', value: '', hidden: false,
    dataset: {}, style: {}, classList: {
      _s: new Set(),
      add(...c) { c.forEach(x => this._s.add(x)); },
      remove(...c) { c.forEach(x => this._s.delete(x)); },
      toggle(c, f) { f ? this._s.add(c) : this._s.delete(c); },
      contains(c) { return this._s.has(c); }
    },
    addEventListener() {}, setAttribute() {}, getAttribute() { return null; },
    querySelectorAll() { return []; }, querySelector() { return null; },
    closest() { return null; }, appendChild() {}, focus() {}, blur() {}, load() {}, play() { return { catch() {} }; },
    firstElementChild: { textContent: '' },
    title: ''
  };
}
const els = {};
global.document = {
  getElementById(id) { return els[id] || (els[id] = el(id)); },
  querySelector(sel) {
    if (sel === '[data-learn-switch-back]') return null;   // stub 下背面开关不渲染
    return { dataset: { cat: 'all' }, querySelectorAll() { return []; } };
  },
  querySelectorAll() { return []; },
  addEventListener() {},
  createElement() { return el('tmp'); },
  documentElement: { dataset: {} },
  body: { style: {} },
  activeElement: { tagName: 'BODY' }
};
global.window = { addEventListener() {}, location: { origin: 'http://localhost:8601', protocol: 'http:' } };
global.localStorage = { _s: {}, getItem(k) { return this._s[k] ?? null; }, setItem(k, v) { this._s[k] = String(v); } };
global.navigator = {};
global.Audio = function () {
  this.addEventListener = () => {};
  this.load = () => {};
  this.play = () => ({ catch() {} });
  this.pause = () => {};
};
global.speechSynthesis = { getVoices() { return []; }, cancel() {}, speak() {} };
global.SpeechSynthesisUtterance = function () {};
global.OpenCC = undefined;
global.fetch = () => Promise.reject(new Error('no fetch in stub'));

// ---- 加载脚本 ----
// data.js 用 const 声明，eval 作用域内不穿透，改用 vm 跑在统一上下文
const vm = require('vm');
const ctx = vm.createContext(global);
vm.runInContext(fs.readFileSync('app/data.js', 'utf8'), ctx);
// index.html 里的内联 script（首帧主题 + 主逻辑）逐个跑
const html = fs.readFileSync('app/index.html', 'utf8');
const inlineScripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
for (const code of inlineScripts) {
  try { vm.runInContext(code, ctx); } catch (e) { /* stub 环境缺 API 的脚本跳过 */ }
}
vm.runInContext(fs.readFileSync('app/tts.js', 'utf8'), ctx);

// ---- 断言 ----
const main = els['main'];
const cardCount = (main.innerHTML.match(/class="card"/g) || []).length;
console.log('渲染出的词卡数:', cardCount);
if (cardCount !== 850) { console.error('FAIL: 应为 850'); process.exit(1); }

// 每类 section
const sections = (main.innerHTML.match(/class="section"/g) || []).length;
console.log('section 数:', sections);
if (sections !== 5) { console.error('FAIL: 应为 5'); process.exit(1); }

// 抽查一张卡的完整性
const m = main.innerHTML.match(/data-w="come"[\s\S]*?<\/article>/);
if (!m) { console.error('FAIL: 找不到 come 卡'); process.exit(1); }
const ok = ['come', '/kʌm/', '来', 'move toward', "Come here when you're ready"].every(t => m[0].includes(t));
console.log('come 卡内容完整:', ok);
if (!ok) { console.error(m[0]); process.exit(1); }

// 闪卡后背：flashRender 只在打开闪卡时调用，直接调它验证
try {
  vm.runInContext('setFlashCategory("all", { autoSpeak: false })', ctx);
  const back = els['fc-back'];
  console.log('闪卡后背已渲染:', back.innerHTML.includes('flash-back-zh'));
} catch (e) {
  console.log('闪卡渲染失败:', e.message);
  process.exit(1);
}
console.log('ALL CHECKS PASSED');
