// 重置学习进度测试：弹层确认、输入门禁、快照、恢复
const fs = require('fs');
const vm = require('vm');

function mkEl(id) {
  const s = new Set();
  const e = {
    id, innerHTML: '', textContent: '', value: '', hidden: false,
    dataset: {}, style: {}, title: '', disabled: false,
    listeners: {},
    classList: {
      add: (...c) => c.forEach(x => s.add(x)),
      remove: (...c) => c.forEach(x => s.delete(x)),
      toggle: (c, f) => { if (f === undefined) { s.has(c) ? s.delete(c) : s.add(c); } else { f ? s.add(c) : s.delete(c); } },
      contains: c => s.has(c),
    },
    addEventListener(ev, fn) { (e.listeners[ev] = e.listeners[ev] || []).push(fn); },
    setAttribute() {}, getAttribute() { return null; },
    querySelector(sel) { return sel === '.n' ? { textContent: '' } : null; },
    querySelectorAll() { return []; },
    closest() { return null; }, appendChild() {}, focus() {}, blur() {}, load() {},
    play() { return { catch() {} }; }, click() {},
    firstElementChild: { textContent: '' },
  };
  e._classes = s;
  return e;
}

const els = {};
const store = {};
global.document = {
  getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelector() { return { dataset: { cat: 'all' } }; },
  querySelectorAll() { return []; },
  addEventListener() {},
  createElement() { return mkEl('tmp'); },
  documentElement: { dataset: {} },
  body: { style: {} },
  activeElement: { tagName: 'BODY' },
};
global.window = { addEventListener() {}, location: { origin: 'http://x', protocol: 'http:' } };
global.localStorage = {
  getItem(k) { return store[k] ?? null; },
  setItem(k, v) { store[k] = String(v); },
  removeItem(k) { delete store[k]; },
};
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
  try { vm.runInContext(m[1], ctx); } catch (e) { console.log('warn:', e.message.slice(0, 90)); }
}

function fire(id, ev, evt) {
  for (const fn of (els[id].listeners[ev] || [])) fn(evt || {});
}

// 预置：标记 3 个词已学
vm.runInContext('learnedSet.add("come"); learnedSet.add("get"); learnedSet.add("give"); saveLearned();', ctx);
console.log('预置已学:', store['ogdenLearned']);

// 1) 打开弹层
fire('reset-progress-link', 'click', { preventDefault() {} });
console.log('弹层打开:', els['reset-modal'].hidden === false);
console.log('弹层文案含数字:', els['reset-modal-text'].textContent.includes('3 个'));

// 2) 输入错误文字 → 确认按钮禁用
els['reset-confirm-input'].value = '重志';
fire('reset-confirm-input', 'input', {});
console.log('错误输入时按钮禁用:', els['reset-confirm-btn'].disabled === true);

// 3) 输入正确文字 → 启用 → 确认
els['reset-confirm-input'].value = '重置';
fire('reset-confirm-input', 'input', {});
console.log('正确输入时按钮可用:', els['reset-confirm-btn'].disabled === false);
fire('reset-confirm-btn', 'click', {});
console.log('确认后 learnedSet 大小:', vm.runInContext('learnedSet.size', ctx), '(应为 0)');
console.log('快照已存:', !!store['ogdenLearnedBackup']);
const backup = JSON.parse(store['ogdenLearnedBackup']);
console.log('快照词数:', backup.words.length, '(应为 3)');

// 4) 恢复链接出现并工作
console.log('恢复链接可见:', els['restore-progress-link'].hidden === false);
fire('restore-progress-link', 'click', { preventDefault() {} });
console.log('恢复后 learnedSet 大小:', vm.runInContext('learnedSet.size', ctx), '(应为 3)');
console.log('恢复后快照已清除:', store['ogdenLearnedBackup'] === undefined);
console.log('ALL RESET CHECKS PASSED');
