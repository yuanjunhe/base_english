/* Service Worker：让本站安装到手机后可完全离线使用 */
const CACHE_NAME = 'ogden-pwa-v23';
const CORE_ASSETS = [
  './',
  './index.html',
  './data.js',
  './tts.js',
  './manifest.json',
  './icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);

  // 音频文件数量大，不做 SW 缓存（页面端已有 probe 逻辑，离线时自动降级到浏览器语音）
  if (url.pathname.includes('/audio/') || url.pathname.includes('/api/tts')) return;

  // 页面与核心数据：网络优先，失败才回退缓存（保证更新立即可见）
  if (request.mode === 'navigate' || url.pathname.includes('data.js') || url.pathname.includes('tts.js') || url.pathname.endsWith('index.html')) {
    event.respondWith(
      fetch(request)
        .then(response => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
          return response;
        })
        .catch(() => caches.match(request).then(c => c || caches.match('./index.html')))
    );
    return;
  }

  // 其他静态资源（字体等）：缓存优先
  event.respondWith(
    caches.match(request).then(cached => {
      if (cached) return cached;
      return fetch(request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
