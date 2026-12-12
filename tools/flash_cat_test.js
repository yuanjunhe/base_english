// 测试闪卡分类切换：点击 pill → setFlashCategory 生效
const fs = require('fs');
const vm = require('vm');

function mkEl(id) {
  const s = new Set();
  const e = {
    id, innerHTML: '', textContent: '', value: '', hidden: false,
    dataset: {}, style: {}, title: '',
    listeners: {},
    classList: {
      add: (...c) => c.forEach(x => s.add(x)),
      remove: (...c) => c.forEach(x => s.delete(x)),
      toggle: (c, f) => { if (f === undefined) { s.has(c) ? s.delete(c) : s.add(c); } else { f ? s.add(c) : s.delete(c); } },
      contains: c => s.has(c),
    },
    addEventListener(ev, fn) { (e.listeners[ev] = e.listeners[ev] || []).push(fn); },
    setAttribute() {}, getAttribute() { return null; },
    querySelectorAll() { return []; }, querySelector() { return null; },
    closest() { return null; }, appendChild() {}, focus() {}, blur() {}, load() {},
    play() { return { catch() {} }; }, click() {},
    firstElementChild: { textContent: '' },
  };
  e._classes = s;
  return e;
}

const els = {};
const pills = [];
// 构造 6 个分类 pill（all/op/gt/pt/qg/qo）
for (const cat of ['all', 'op', 'gt', 'pt', 'qg', 'qo']) {
  const p = mkEl('pill-' + cat);
  p.dataset.cat = cat;
  pills.push(p);
}
const catNav = mkEl('flash-cat-nav');
catNav.querySelectorAll = sel => (sel.includes('.pill') ? pills : []);

global.document = {
  getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelector() { return { dataset: { cat: 'all' } }; },
  querySelectorAll(sel) {
    if (sel === '#flash-cat-nav .pill') return pills;
    return [];
  },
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

// 打开闪卡（主页分类 all）
vm.runInContext('flashOpen()', ctx);
console.log('打开后词数:', vm.runInContext('flashWords.length', ctx));

// 模拟点击 GT pill
const gtPill = pills[2];
for (const fn of gtPill.listeners['click'] || []) fn({});
console.log('点击 GT pill 后:');
console.log('  flashCat =', vm.runInContext('flashCat', ctx));
console.log('  flashWords.length =', vm.runInContext('flashWords.length', ctx), '(应为 400)');
console.log('  gt pill active =', gtPill._classes.has('active'));
console.log('  all pill active =', pills[0]._classes.has('active'), '(应为 false)');

if (vm.runInContext('flashWords.length', ctx) !== 400) { console.error('FAIL'); process.exit(1); }
console.log('CATEGORY SWITCH TEST PASSED');
