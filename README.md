# 850 最基础单词 学习手册

一个**完全本地运行**的 Basic English 850 词学习网站 —— 零框架、零构建、零 API Key、零费用。

词表为公有领域的 C.K. Ogden《Basic English: A General Introduction with Rules and Grammar》(1930) 标准 850 词表，全部释义与例句为独立编写。

## 快速开始

### 方式零：双启停脚本（最简单）

**macOS**：双击项目根目录的 **`启停学习.command`**

**Windows**：双击项目根目录的 **`启停学习.bat`**

- 服务器未运行 → 启动并自动打开浏览器
- 已在运行 → 停止它
- 窗口里有状态提示

（macOS 首次双击如被拦截：右键 → 打开 → 打开，只需一次。Windows 需要 Python 已加入 PATH，Win10 1809+ 自带 curl 用于就绪检测，老版本会以端口监听作为兜底判断。）

### 方式一：直接双击 index.html

### 方式二：本地服务器（推荐，音质更好）

```bash
python3 app/tts_server.py --warm
```

然后访问 <http://localhost:8600>。

#### Azure 语音配置（可选，发音质量最佳）

原站的发音之所以自然，是因为用了云端**神经网络语音**。本项目支持接入同款：

1. 注册 [Azure 语音服务](https://azure.microsoft.com/free/)（免费 F0 层，每月 50 万字符，个人学习用不完）
2. 在 [语音服务页](https://portal.azure.com/#create/Microsoft.CognitiveServicesSpeechServices) 创建资源，区域选近的（如 `eastasia`）
3. 拿到密钥后：
   ```bash
   cp app/azure_config.example.json app/azure_config.json
   # 编辑 azure_config.json，填入 key 和 region
   ```
4. 重启 `python3 app/tts_server.py`，看到 `TTS 后端: Azure 神经语音（Sonia/Jenny）` 即生效
   - 英音 = en-GB-**Sonia**Neural，美音 = en-US-**Jenny**Neural（原站同款 Jenny）
   - 所有发音（单词/释义/例句/近义词）都走这一条链，缓存后秒开

未配置 Azure 时自动用 macOS 自带女声（Flo/Samantha），依然可用。

## 功能

- **850 词全览**：五类分栏（操作词 100 / 通用词 400 / 図示词 200 / 性质词 100 / 反义性质 50）
- **即时搜索**：单词、释义、例句全文匹配，按 `/` 聚焦
- **双口音发音**：英音 / 美音切换，单词、释义、例句、近义词都可读
- **卡片练习**：全屏闪卡，翻面、循环、洗牌、自动发音，`←` `→` 切换、`空格` 翻面、`Esc` 退出
- **深色模式**：浅色 / 深色 / 跟随系统
- **简繁切换**：懒加载 OpenCC，按需转换
- **PWA**：HTTP 访问时可安装到手机主屏幕，离线可用（Service Worker）

## 目录结构

```
base_english/
├── app/                    # 网站（纯静态，直接打开 index.html 即用）
│   ├── index.html          # 页面 + 全部样式与交互逻辑
│   ├── data.js             # 850 词词库（词/分类/IPA/中英释义/例句）
│   ├── tts.js              # 发音引擎（本地音频 → 浏览器语音 → Google 兜底）
│   ├── tts_server.py       # 本地服务器 + 音频预热（可选）
│   ├── manifest.json       # PWA 清单
│   ├── sw.js               # Service Worker（离线缓存）
│   ├── icon.png            # PWA 图标
│   ├── make_icon.py        # 图标生成脚本
│   └── audio/              # 预生成的单词发音（--warm 生成）
└── tools/                  # 词库构建脚本（维护词库时才需要）
    ├── build_data.py       # 数据合并：源数据 + 手写例句 → data.js
    └── my_examples.py      # 手写例句（538 条）
```

## 修改词库

词库改动流程（例：改某个词的例句）：

1. 例句在 `tools/my_examples.py`（手写部分）——直接改
2. 运行 `python3 tools/build_data.py` 重新生成 `app/data.js`
3. 刷新页面即可

> 注：`tools/build_data.py` 目前依赖 `/tmp` 下的中间数据文件，换机器需先重新生成源数据；日常只改例句时直接编辑 `app/data.js` 里对应词条也完全可以。

## 技术说明

- **零依赖**：无框架、无包管理器、无构建步骤，HTML/CSS/JS 各司其职
- **发音优先级**：本地服务器 `/api/tts`（Azure 神经语音 Sonia/Jenny，未配置时 macOS say 女声）→ 浏览器 `speechSynthesis`（file:// 直开时）
- **数据内嵌**：词库以 `data.js` 一份文件挂载，850 词约 150 KB
- **事件委托**：全局一个 click 监听处理全部发音按钮，850 张卡不挂多余监听器

## 常见问题

**需要部署和启动吗？**

三种用法任选：
- **双击 `app/index.html`**：直接可用，发音走浏览器内置语音（质量一般）
- **本地启动**（推荐）：`python3 app/tts_server.py`，访问 <http://localhost:8600>，发音走 Azure 神经语音
- **公网部署**：`app/` 扔到任意静态托管 + 任意能跑 Python 的后端；`azure_config.json` 的 key 只放服务器环境变量，不要提交到公开仓库

**发音需要联网吗？离线能用吗？**

- 缓存命中（绝大多数日常使用）→ 完全离线，零延迟
- 首次遇到没读过的文本 → 需要联网调 Azure 合成一次，之后永久缓存
- 想要 100% 离线：跑一次 `python3 app/tts_server.py --warm-offline`，把全部 850 词 + 释义 + 例句 + 近义词（约 4600 段音频）提前合成到本地缓存，之后断网也是 Azure 品质
- 完全没有缓存也没有网络时，自动回退到 macOS 内置女声（Flo/Samantha），依然能发音
