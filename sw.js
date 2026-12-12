// 홈 화면에서 열었을 때와 인터넷이 끊겼을 때를 위한 저장소.
const CACHE = 'namu-gallery';
const SHELL = [
  './', 'index.html', 'style.css', 'works.js', 'viewer.js', 'app.js', 'install.js', 'notes.js', 'spots.js', 'hidden.js', 'social.js', 'firebase-config.js',
  'manifest.webmanifest', 'icons/icon-192.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;

  const fromNetwork = fetch(request).then(async (response) => {
    if (response.ok) await (await caches.open(CACHE)).put(request, response.clone());
    return response;
  });
  e.waitUntil(fromNetwork.catch(() => {}));

  const saved = () => caches.match(request);
  if (request.url.includes('/images/')) {
    // 그림은 저장해 둔 것을 바로 보여주고 뒤에서 새로 받아 둔다.
    e.respondWith(saved().then((hit) => hit ?? fromNetwork));
  } else {
    // 나머지는 최신 것을 우선하고, 연결이 안 될 때만 저장본을 쓴다.
    e.respondWith(fromNetwork.catch(async () => (await saved()) ?? Response.error()));
  }
});
