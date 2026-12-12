# -*- coding: utf-8 -*-
# 生成 app/data.js —— Ogden 850 词库（数据合并脚本）
#
# 数据来源：
#   1. ketsu_words.json  : 850 词的官方分类 + IPA(英式) + 英文释义 + 中文释义（两个独立词表交叉核对过）
#   2. hanxu_examples.json : 417 个词的例句（英+中）
#   3. my_examples.py    : 剩余 538 词的例句由本仓库手写补充（见 tools/my_examples.py）
#
# 运行： python3 tools/build_data.py
# 输出： app/data.js  （供 index.html 通过 <script src="data.js"> 引入）
import json, sys, os

sys.path.insert(0, os.path.dirname(__file__))
from my_examples import MY_EXAMPLES  # 手写例句 {word: (en, zh)}

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

ketsu = json.load(open('/tmp/ketsu_words.json'))
hanxu = json.load(open('/tmp/hanxu_examples.json'))

CAT = {'operations': 'op', 'things_general': 'gt', 'things_picturable': 'pt',
       'qualities_general': 'qg', 'qualities_opposites': 'qo'}
CAT_ORDER = {'op': 0, 'gt': 1, 'pt': 2, 'qg': 3, 'qo': 4}

words = []
missing_ex = []

for w in ketsu:
    word = w['w'].lower()
    cat = CAT[w['cat']]
    en = w['en'].strip()
    zh = w['zh'].strip()
    ipa = w['ipa'].strip()
    if word in hanxu:
        ex, exz = hanxu[word]['ex'], hanxu[word]['exz']
    elif word in MY_EXAMPLES:
        ex, exz = MY_EXAMPLES[word]
    else:
        missing_ex.append(word)
        ex, exz = '', ''
    # 归一化中文释义分隔符
    zh = zh.replace('；', '；').replace(';', '；')
    words.append({
        'w': word, 'c': cat, 'ipa': ipa, 'en': en, 'zh': zh, 'ex': ex, 'exz': exz,
    })

# 排序：先按分类，再按字母
words.sort(key=lambda x: (CAT_ORDER[x['c']], x['w']))

if missing_ex:
    print('缺少例句的词:', missing_ex, file=sys.stderr)
    sys.exit(1)

# 输出为 JS 文件：const WORDS = [...]
js = 'const WORDS = ' + json.dumps(words, ensure_ascii=False, separators=(',', ':')) + ';\n'
out = os.path.join(ROOT, 'app', 'data.js')
open(out, 'w', encoding='utf-8').write(js)
print('OK ->', out, f'{len(words)} words, {len(js)/1024:.0f} KB')

# 校验：每类数量
from collections import Counter
print(Counter(w['c'] for w in words))
