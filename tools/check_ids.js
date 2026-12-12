// 校验 index.html：JS 引用的所有 id 在 HTML 中都存在
const fs = require('fs');
const html = fs.readFileSync('app/index.html', 'utf8');

const ids = new Set();
for (const m of html.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)) ids.add(m[1]);

const missing = [];
for (const id of ids) {
  if (!new RegExp('id="' + id + '"').test(html)) missing.push(id);
}
console.log('引用的 id 数:', ids.size);
console.log('缺失的 id:', missing.length ? missing : '无');

// 再校验 data.js 的词数
const data = fs.readFileSync('app/data.js', 'utf8');
const arr = JSON.parse(data.slice('const WORDS = '.length).trim().replace(/;$/, ''));
console.log('data.js 词数:', arr.length);
const cats = {};
for (const w of arr) cats[w.c] = (cats[w.c] || 0) + 1;
console.log('分类:', cats);
