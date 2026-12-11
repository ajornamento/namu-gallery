// '홈 화면에 추가' 버튼. 인터넷 주소(https)로 열었을 때만 동작한다.
(() => {
  const button = document.querySelector('#install');
  const guide = document.querySelector('#install-guide');
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (!location.protocol.startsWith('http') || !window.isSecureContext) return;

  navigator.serviceWorker?.register('sw.js');
  if (installed) return;

  // 카카오톡 안의 브라우저는 홈 화면에 추가할 수 없으므로, 다른 브라우저로 옮겨 가게 한다.
  if (/KAKAOTALK/i.test(navigator.userAgent)) {
    const status = document.querySelector('#copy-status');
    const current = () => location.origin + location.pathname + location.hash;
    document.querySelector('#inapp').hidden = false;
    // 카카오톡 전용 주소. 열리지 않으면 '주소 복사'를 쓰면 된다.
    document.querySelector('#external').addEventListener('click', () => {
      location.href = `kakaotalk://web/openExternal?url=${encodeURIComponent(current())}`;
    });
    document.querySelector('#copy').addEventListener('click', async () => {
      const address = current();
      status.textContent = await copy(address)
        ? '복사했습니다. Safari나 Chrome의 주소창에 붙여 넣으세요.'
        : `아래 주소를 길게 눌러 복사하세요.\n${address}`;
    });
    return;
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // 클립보드 기능을 막아 둔 앱 안 브라우저를 위한 예전 방식
      const box = document.createElement('textarea');
      box.value = text;
      box.readOnly = true;
      document.body.append(box);
      box.select();
      box.setSelectionRange(0, text.length);
      const done = document.execCommand('copy');
      box.remove();
      return done;
    }
  }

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
