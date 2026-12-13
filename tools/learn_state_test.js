// 学习状态功能测试：标记已学、主页三态筛选、分类计数联动、闪卡开关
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
    querySelector(sel) {
      if (sel === '.n') return { textContent: '' };
      return null;
    },
    querySelectorAll(sel) {
      if (sel.startsWith('#pills')) return pills;
      if (sel.startsWith('#learn-group')) return learnBtns;
      if (sel.startsWith('#flash-learn-group')) return flashLearnBtns;
      return [];
    },
    closest() { return null; }, appendChild() {}, focus() {}, blur() {}, load() {},
    play() { return { catch() {} }; }, click() {},
    firstElementChild: { textContent: '' },
  };
  e._classes = s;
  return e;
}

const els = {};
const pills = ['all', 'op', 'gt', 'pt', 'qg', 'qo'].map(cat => {
  const p = mkEl('pill-' + cat);
  p.dataset.cat = cat;
  const n = mkEl('n'); n.textContent = '';
  p.querySelector = sel => (sel === '.n' ? n : null);
  return p;
});
const learnBtns = ['all', 'unlearned', 'learned'].map(v => {
  const b = mkEl('learn-' + v);
  b.dataset.learn = v;
  return b;
});
const flashLearnBtns = ['unlearned', 'learned'].map(v => {
  const b = mkEl('fl-' + v);
  b.dataset.state = v;
  return b;
});
const footerDanger = mkEl('footer-danger');
footerDanger.hidden = false;
global.document = {
  getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelector(sel) {
    if (sel === '.footer-danger') return footerDanger;
    if (sel === '[data-learn-switch-back]') return null;   // stub 下背面开关不渲染
    return { dataset: { cat: 'all' }, querySelectorAll() { return []; } };
  },
  querySelectorAll(sel) {
    if (sel.startsWith('#pills')) return pills;
    if (sel.startsWith('#learn-group')) return learnBtns;
    if (sel.startsWith('#flash-learn-group')) return flashLearnBtns;
    if (sel === '.card') return [];
    if (sel === '.section') return [];
    return [];
  },
  addEventListener() {},
  createElement() { return mkEl('tmp'); },
  documentElement: { dataset: {} },
  body: { style: {} },
  activeElement: { tagName: 'BODY' },
};
global.window = { addEventListener() {}, location: { origin: 'http://x', protocol: 'http:' } };
const store = {};
global.localStorage = { getItem(k) { return store[k] ?? null; }, setItem(k, v) { store[k] = String(v); } };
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
  try { vm.runInContext(m[1], ctx); } catch (e) { console.log('warn:', e.message.slice(0, 80)); }
}

// 1) 初始：所有 850
console.log('初始 learnFilter =', vm.runInContext('learnFilter', ctx));
console.log('初始渲染卡片数 =', (els['main'].innerHTML.match(/class="card"/g) || []).length, '(应为 850)');

// 2) 切到"未学"：仍 850（全没学过）—— 容器监听器 + 模拟 target
function clickBtn(containerEl, btn) {
  btn.closest = sel => (sel.includes('button') ? btn : null);
  for (const fn of containerEl.listeners['click'] || []) {
    fn({ target: btn, closest: btn.closest });
  }
}
clickBtn(els['learn-group'], learnBtns[1]);
console.log('切未学后 learnFilter =', vm.runInContext('learnFilter', ctx));
console.log('未学卡片数 =', (els['main'].innerHTML.match(/class="card"/g) || []).length, '(应为 850)');
console.log('未学状态下页脚重置入口隐藏:', footerDanger.hidden === true, '(应为 true)');

// 3) 在闪卡里把当前词（come）标记已学
vm.runInContext('flashOpen()', ctx);
const cur = vm.runInContext('flashWords[flashIdx].w', ctx);
console.log('闪卡当前词:', cur);
// 点击"已学"
clickBtn(els['flash-learn-group'], flashLearnBtns[1]);
console.log('标记后 learnedSet:', vm.runInContext('JSON.stringify([...learnedSet])', ctx));
console.log('localStorage ogdenLearned:', store['ogdenLearned']);
console.log('已学按钮 active:', flashLearnBtns[1]._classes.has('active'));

// 4) 切主页"已学"筛选：应只有 1 张卡
clickBtn(els['learn-group'], learnBtns[2]);
console.log('切已学后 learnFilter =', vm.runInContext('learnFilter', ctx));
console.log('已学状态下页脚重置入口隐藏:', footerDanger.hidden === true, '(应为 true)');
const cnt = (els['main'].innerHTML.match(/class="card"/g) || []).length;
console.log('已学卡片数 =', cnt, '(应为 1)');
if (cnt !== 1) process.exit(1);

// 5) 切回"所有"：入口重新可见
clickBtn(els['learn-group'], learnBtns[0]);
console.log('所有状态下页脚重置入口可见:', footerDanger.hidden === false, '(应为 true)');
console.log('OK');
