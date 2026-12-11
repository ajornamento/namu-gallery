// '홈 화면에 추가' 버튼. 인터넷 주소(https)로 열었을 때만 동작한다.
(() => {
  const button = document.querySelector('#install');
  const guide = document.querySelector('#install-guide');
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (!location.protocol.startsWith('http') || !window.isSecureContext) return;

  navigator.serviceWorker?.register('sw.js');
  if (installed) return;

  // 설치 창을 띄울 수 있는 브라우저(안드로이드·PC의 Chrome, Edge 등)는 창을 받아 둔다.
  let prompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    prompt = e;
  });
  window.addEventListener('appinstalled', () => {
    button.hidden = true;
    guide.close();
  });

  // 그 밖(아이폰 등)에는 직접 추가하는 방법을 알려준다.
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  guide.querySelector('p').textContent = ios
    ? '화면의 공유 버튼(네모에서 위로 향한 화살표)을 누른 뒤 "홈 화면에 추가"를 선택하세요.'
    : '브라우저 메뉴(⋮)를 열고 "홈 화면에 추가" 또는 "앱 설치"를 선택하세요.';

  button.hidden = false;
  button.addEventListener('click', async () => {
    if (!prompt) {
      guide.showModal();
      return;
    }
    prompt.prompt();
    await prompt.userChoice;
    prompt = null; // 한 번 쓴 창은 다시 띄울 수 없다.
  });
})();
