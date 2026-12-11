// 작가의 말. 읽기는 Firestore REST 로 가볍게, 로그인·저장은 작가에게만 Firebase SDK 를 불러서 한다.
(() => {
  window.Notes = { show() {} };
  const config = window.FIREBASE_CONFIG;
  if (!config) return;

  const SDK = 'https://www.gstatic.com/firebasejs/13.5.0';
  const $ = (sel) => document.querySelector(sel);
  const toggle = $('#note-toggle');
  const panel = $('#note');
  const text = $('#note-text');
  const editor = $('#note-editor');
  const input = $('#note-input');
  const status = $('#note-status');
  const save = $('#note-save');
  const remove = $('#note-delete');
  const opener = $('#artist-open');
  const dialog = $('#artist-dialog');
  const message = $('#artist-message');
  const login = $('#artist-login');
  const logout = $('#artist-logout');

  // 마지막으로 받은 글을 저장해 두어, 열자마자 그리고 오프라인에서도 보이게 한다.
  const store = {
    get(key, fallback) {
      try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 저장 공간을 못 써도 동작한다 */ }
    },
  };

  let notes = store.get('namu-notes', {});
  const drafts = new Map(); // 저장 전에 다른 작품으로 넘어가도 쓰던 글이 남는다.
  let work = null;
  let open = false;
  let artist = false;
  let loading = null;
  let firebase = null;

  function render() {
    if (!work) return;
    const saved = notes[work.id] ?? '';
    // 방문객에게는 글이 있는 작품에서만 버튼이 보인다.
    toggle.hidden = !saved && !artist;
    toggle.setAttribute('aria-pressed', open);
    panel.hidden = toggle.hidden || !open;
    text.hidden = artist;
    text.textContent = saved;
    editor.hidden = !artist;
    input.value = drafts.get(work.id) ?? saved;
    remove.hidden = !saved;
  }

  window.Notes = {
    show(next) {
      if (work !== next) status.textContent = '';
      work = next;
      render();
    },
  };

  toggle.addEventListener('click', () => {
    open = !open;
    render();
  });

  async function refresh() {
    const url = `https://firestore.googleapis.com/v1/projects/${config.projectId}/databases/(default)/documents/notes`;
    const next = {};
    let page = '';
    do {
      const response = await fetch(`${url}?pageSize=300&key=${config.apiKey}${page}`);
      if (!response.ok) return;
      const body = await response.json();
      for (const doc of body.documents ?? []) {
        next[doc.name.split('/').pop()] = doc.fields?.text?.stringValue ?? '';
      }
      page = body.nextPageToken ? `&pageToken=${body.nextPageToken}` : '';
    } while (page);
    notes = next;
    store.set('namu-notes', notes);
    render();
  }
  refresh().catch(() => {});

  // ---- 작가 로그인 ----
  function showAccount(note) {
    message.textContent = note ?? (artist
      ? '로그인했습니다. 작품을 열고 "작가의 말"을 누르면 쓸 수 있습니다.'
      : '작가의 말을 쓰려면 작가 계정으로 로그인하세요.');
    login.hidden = artist;
    logout.hidden = !artist;
    opener.textContent = artist ? '작가 계정' : '작가 로그인';
  }

  function load() {
    loading ??= (async () => {
      const [app, auth, db] = await Promise.all(
        ['app', 'auth', 'firestore'].map((name) => import(`${SDK}/firebase-${name}.js`)),
      );
      const instance = app.initializeApp(config);
      firebase = { auth, db, session: auth.getAuth(instance), data: db.getFirestore(instance) };

      let refusal = null;
      auth.onAuthStateChanged(firebase.session, async (user) => {
        artist = false;
        if (user) {
          try {
            // 규칙상 작가만 읽을 수 있는 자리를 읽어 보아 작가인지 확인한다.
            await db.getDoc(db.doc(firebase.data, 'artist', 'check'));
            artist = true;
            refusal = null;
          } catch (error) {
            refusal = error.code === 'permission-denied'
              ? `${user.email} 은(는) 작가 계정이 아닙니다.`
              : '확인하지 못했습니다. 인터넷 연결을 확인해 주세요.';
            await auth.signOut(firebase.session);
            return;
          }
        }
        store.set('namu-artist', artist);
        showAccount(artist ? null : refusal);
        render();
      });
    })().catch((error) => {
      loading = null;
      throw error;
    });
    return loading;
  }

  opener.hidden = !location.protocol.startsWith('http');
  opener.addEventListener('click', () => {
    dialog.showModal();
    showAccount();
    // 로그인 창은 버튼을 누른 즉시 떠야 막히지 않으므로, SDK 를 먼저 받아 둔다.
    login.disabled = !firebase;
    load().then(
      () => { login.disabled = false; },
      () => showAccount('불러오지 못했습니다. 인터넷 연결을 확인해 주세요.'),
    );
  });

  login.addEventListener('click', () => {
    const { auth, session } = firebase;
    auth.signInWithPopup(session, new auth.GoogleAuthProvider()).catch((error) => {
      if (error.code === 'auth/popup-closed-by-user' || error.code === 'auth/cancelled-popup-request') return;
      showAccount(error.code === 'auth/popup-blocked'
        ? '로그인 창이 차단되었습니다. 팝업을 허용하거나 Safari·Chrome에서 열어 주세요.'
        : `로그인하지 못했습니다. (${error.code})`);
    });
  });
  logout.addEventListener('click', () => firebase.auth.signOut(firebase.session));

  // 작가로 로그인한 적이 있는 기기에서는 바로 로그인 상태를 되살린다.
  if (store.get('namu-artist', false)) load().then(() => {}, () => {});

  // ---- 쓰기 ----
  input.addEventListener('input', () => {
    drafts.set(work.id, input.value);
    status.textContent = '';
  });

  async function write(value) {
    const id = work.id;
    if (!navigator.onLine) {
      status.textContent = '인터넷에 연결된 뒤 다시 시도해 주세요.';
      return;
    }
    save.disabled = remove.disabled = true;
    status.textContent = '저장 중…';
    try {
      const { db, data } = firebase;
      const target = db.doc(data, 'notes', id);
      if (value) await db.setDoc(target, { text: value, updatedAt: db.serverTimestamp() });
      else await db.deleteDoc(target);
      if (value) notes[id] = value;
      else delete notes[id];
      drafts.delete(id);
      store.set('namu-notes', notes);
      render();
      if (work.id === id) status.textContent = value ? '저장했습니다.' : '지웠습니다.';
    } catch (error) {
      status.textContent = `저장하지 못했습니다. (${error.code ?? error.message})`;
    } finally {
      save.disabled = remove.disabled = false;
    }
  }

  save.addEventListener('click', () => {
    const value = input.value.trim();
    if (value) write(value);
    else status.textContent = '내용을 입력해 주세요.';
  });
  remove.addEventListener('click', () => {
    if (confirm('이 작품의 작가의 말을 지울까요?')) write('');
  });
})();
