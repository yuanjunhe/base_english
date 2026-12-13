# -*- coding: utf-8 -*-
# app/tts_server.py —— 本地 TTS 服务器
#
# 发音后端（按优先级）：
#   1. 本地缓存（app/audio/tts/ 下的 mp3/m4a，命中即零延迟、完全离线）
#   2. Azure 神经语音（en-GB-SoniaNeural / en-US-JennyNeural，需联网+配置 azure_config.json）
#   3. macOS say 女声（Flo / Samantha）——无 Azure 配置或 Azure 出错时回退，完全离线
#
# 离线预热：--warm-offline 会把 850 词 + 全部例句 + 全部释义预合成到本地缓存，
# 之后即使断网/不配 Azure，发音也是 Azure 品质（提前用网络合成一次，永久缓存）。
#
# 接口： GET /api/tts?text=hello&accent=uk|us&rate=135
#
# 运行： python3 app/tts_server.py              # 托管 + TTS 接口
#       python3 app/tts_server.py --warm        # 预生成 850 个单词
#       python3 app/tts_server.py --warm-offline # 预生成全部文本（词+释义+例句，约 2600 段）
import http.server
import socketserver
import os
import sys
import subprocess
import concurrent.futures
import urllib.parse
import urllib.request
import hashlib
import json

HERE = os.path.dirname(os.path.abspath(__file__))
PORT = 8600
AUDIO_DIR = os.path.join(HERE, 'audio')

# ---- macOS say 回退配置 ----
SAY_VOICE = {'uk': 'Flo', 'us': 'Samantha'}

# ---- Azure 神经语音配置 ----
AZURE_VOICE = {
    'uk': 'en-GB-SoniaNeural',   # 英音女声，和原站的英音听感一致
    'us': 'en-US-JennyNeural',   # 美音女声，原站版本号里点的就是 Jenny
}

def load_azure_config():
    """读 Azure 配置：环境变量优先，其次 app/azure_config.json"""
    key = os.environ.get('AZURE_SPEECH_KEY', '')
    region = os.environ.get('AZURE_SPEECH_REGION', '')
    cfg_path = os.path.join(HERE, 'azure_config.json')
    if not key and os.path.exists(cfg_path):
        try:
            cfg = json.load(open(cfg_path))
            key = cfg.get('key', '').strip()
            region = cfg.get('region', '').strip()
        except Exception:
            pass
    return (key, region) if key and region else (None, None)

AZURE_KEY, AZURE_REGION = load_azure_config()

def slug(text):
    import re
    s = re.sub(r'[^a-z0-9]+', '_', text.lower()).strip('_')
    return s[:80]

def xml_escape(s):
    return (s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
             .replace("'", '&apos;').replace('"', '&quot;'))

def tts_azure(text, accent, rate_wpm):
    """调用 Azure 神经语音，返回 mp3 字节；失败抛异常。"""
    voice = AZURE_VOICE[accent]
    # 速率：页面发来的是 wpm（150 为正常）。150 → 不加 prosody；其他按百分比偏移
    prosody = ''
    if rate_wpm:
        pct = round((rate_wpm / 150.0 - 1) * 100)
        pct = max(-40, min(40, pct))
        if pct != 0:
            prosody = f'<prosody rate="{pct:+d}%">'
    lang = 'en-GB' if accent == 'uk' else 'en-US'
    inner = f'{prosody}{xml_escape(text)}{"</prosody>" if prosody else ""}'
    ssml = (f"<speak version='1.0' xml:lang='{lang}'>"
            f"<voice name='{voice}'>{inner}</voice></speak>")
    url = f'https://{AZURE_REGION}.tts.speech.microsoft.com/cognitiveservices/v1'
    req = urllib.request.Request(url, data=ssml.encode('utf-8'), method='POST')
    req.add_header('Ocp-Apim-Subscription-Key', AZURE_KEY)
    req.add_header('Content-Type', 'application/ssml+xml')
    req.add_header('X-Microsoft-OutputFormat', 'audio-24khz-48kbitrate-mono-mp3')
    req.add_header('User-Agent', 'ogden-local-study')
    with urllib.request.urlopen(req, timeout=15) as resp:
        return resp.read()

def tts_say(text, accent, rate_wpm):
    """macOS say 回退：合成并转 m4a，返回文件路径。"""
    out = os.path.join(AUDIO_DIR, 'tts', f'say_{hashlib.md5((text+accent+str(rate_wpm)).encode()).hexdigest()[:24]}.m4a')
    if os.path.exists(out) and os.path.getsize(out) > 500:
        return out
    os.makedirs(os.path.dirname(out), exist_ok=True)
    aiff = out.replace('.m4a', '.aiff')
    rate = str(rate_wpm) if rate_wpm else ('150' if accent == 'uk' else '165')
    subprocess.run(['say', '-v', SAY_VOICE[accent], '-r', rate, '-o', aiff, text],
                   check=True, capture_output=True)
    subprocess.run(['afconvert', aiff, out, '-f', 'm4af', '-d', 'aac'],
                   check=True, capture_output=True)
    os.remove(aiff)
    return out

def synth(text, accent, rate_wpm):
    """统一合成入口：Azure 优先，回退 say。返回 (mp3_bytes, backend)"""
    if AZURE_KEY:
        try:
            return tts_azure(text, accent, rate_wpm), 'azure'
        except Exception as e:
            print(f'[tts] Azure 失败，回退 say: {e}')
    path = tts_say(text, accent, rate_wpm)
    with open(path, 'rb') as f:
        return f.read(), 'say'

def cache_path(text, accent, rate_wpm):
    key = hashlib.md5(f'{text}|{accent}|{rate_wpm}'.encode('utf-8')).hexdigest()[:24]
    return os.path.join(AUDIO_DIR, 'tts', f'{key}.m4a')

# 提取 data.js 里的全部词条（预热用）
def all_entries():
    s = open(os.path.join(HERE, 'data.js'), encoding='utf-8').read()
    arr = json.loads(s[len('const WORDS = '):].rstrip().rstrip(';'))
    return arr

def all_words():
    return [w['w'] for w in all_entries()]

def _warm_batch(jobs, label):
    """jobs: [(text, accent, rate)] —— 通用预热执行器"""
    total = len(jobs)
    backend = 'Azure 神经语音' if AZURE_KEY else 'macOS say'
    print(f'{label}: 共 {total} 段，后端 {backend} …')
    done = 0
    def one(job):
        text, accent, rate = job
        p = cache_path(text, accent, rate)
        if os.path.exists(p) and os.path.getsize(p) > 500:
            return
        try:
            data, _ = synth(text, accent, rate)
            with open(p, 'wb') as f:
                f.write(data)
        except Exception as e:
            print(f'  [跳过] {text[:20]}: {e}')
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
        futs = [ex.submit(one, j) for j in jobs]
        for f in concurrent.futures.as_completed(futs):
            done += 1
            if done % 100 == 0:
                print(f'  {done}/{total}')
    print(f'{label} 完成。缓存目录:', os.path.join(AUDIO_DIR, 'tts'))

def warm():
    """只预热 850 个单词（速率与页面一致：0.85 → 128）"""
    jobs = []
    for w in all_words():
        jobs.append((w, 'uk', 128))
        jobs.append((w, 'us', 128))
    _warm_batch(jobs, '单词预热')

def warm_offline():
    """离线全量预热：850 词 + 英文释义 + 例句 + 近义词，速率与页面实际请求完全一致
    （页面：单词 0.85→128，释义 0.9→135，例句 1.0→不发 rate 参数即默认 150）"""
    jobs = []
    for w in all_entries():
        word = w['w']
        en, ex = w['en'], w['ex']
        # 单词：页面 data-rate 0.85 → 128，两口音
        jobs.append((word, 'uk', 128))
        jobs.append((word, 'us', 128))
        # 英文释义：0.9 → 135
        if en:
            jobs.append((en, 'uk', 135))
            jobs.append((en, 'us', 135))
        # 例句：1.0 → 页面不发 rate 参数，服务端 rate_wpm=0（内部按 150 处理）
        if ex:
            jobs.append((ex, 'uk', 0))
            jobs.append((ex, 'us', 0))
        # 近义词：0.85 → 128
        for s in (w.get('s') or []):
            jobs.append((s, 'uk', 128))
            jobs.append((s, 'us', 128))
    _warm_batch(jobs, '离线全量预热')

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=HERE, **kwargs)

    def log_message(self, format, *args):
        pass  # 静默

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == '/api/tts':
            self.handle_tts(parsed)
            return
        super().do_GET()

    def handle_tts(self, parsed):
        q = urllib.parse.parse_qs(parsed.query)
        # 探针请求：直接 200，不合成（页面用它探测服务器是否可用）
        if q.get('probe', [''])[0] == '1':
            self.send_response(200)
            self.send_header('Content-Length', '0')
            self.end_headers()
            return
        text = (q.get('text') or [''])[0].strip()
        accent = (q.get('accent') or ['uk'])[0]
        if accent not in SAY_VOICE:
            accent = 'uk'
        rate_raw = (q.get('rate') or [''])[0]
        try:
            rate_wpm = int(rate_raw) if rate_raw else 0
        except ValueError:
            rate_wpm = 0
        if not text or len(text) > 300:
            self.send_error(400, 'bad text')
            return
        out = cache_path(text, accent, rate_wpm)
        try:
            if not (os.path.exists(out) and os.path.getsize(out) > 500):
                os.makedirs(os.path.dirname(out), exist_ok=True)
                data, backend = synth(text, accent, rate_wpm)
                with open(out, 'wb') as f:
                    f.write(data)
        except Exception as e:
            self.send_error(500, f'tts failed: {e}')
            return
        with open(out, 'rb') as f:
            data = f.read()
        self.send_response(200)
        self.send_header('Content-Type', 'audio/mp4')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'public, max-age=31536000, immutable')
        self.end_headers()
        self.wfile.write(data)

if __name__ == '__main__':
    if '--warm' in sys.argv:
        warm()
    if '--warm-offline' in sys.argv:
        warm_offline()
    backend = 'Azure 神经语音（Sonia/Jenny）' if AZURE_KEY else 'macOS say（Flo/Samantha）—— 配置 azure_config.json 可升级'
    print(f'TTS 后端: {backend}')
    with socketserver.TCPServer(('', PORT), Handler) as httpd:
        print(f'服务已启动: http://localhost:{PORT}/  (Ctrl+C 停止)')
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print('再见')
