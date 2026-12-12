// 작가의 말과 작품 정보. 읽기는 Firestore REST 로 가볍게, 로그인·저장은 작가에게만 Firebase SDK 를 불러서 한다.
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
  const infoToggle = $('#info-toggle');
  const infoPanel = $('#info');
  const infoList = $('#info-list');
  const infoEditor = $('#info-editor');
  const infoStatus = $('#info-status');
  const infoSave = $('#info-save');
  const FIELDS = ['title', 'date', 'size', 'medium'];
  const LABELS = { date: '제작 날짜', size: '크기', medium: '재료·기법' };
  const inputs = Object.fromEntries(FIELDS.map((key) => [key, $('#info-' + key)]));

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
  const infoDrafts = new Map();
  let work = null;
  let open = null; // 'note' | 'info' | null. 그림이 가려지지 않게 하나만 연다.
  let artist = false;
  let loading = null;
  let firebase = null;

  let info = store.get('namu-info', {});
  const { works } = window.GALLERY;
  for (const w of works) w.base = { title: w.title, date: w.date };

  function apply() {
    for (const w of works) {
      const own = info[w.id] ?? {};
      w.title = own.title || w.base.title;
      w.date = own.date ?? w.base.date; // 빈 글자는 '날짜를 지움'
    }
  }
  apply();

  function changed() {
    apply();
    document.dispatchEvent(new Event('works-changed'));
  }

  function renderInfo() {
    const own = info[work.id] ?? {};
    const values = { date: work.date, size: own.size, medium: own.medium };
    const rows = Object.entries(LABELS).filter(([key]) => values[key]);
    infoToggle.hidden = !rows.length && !artist;
    infoToggle.setAttribute('aria-pressed', open === 'info');
    infoPanel.hidden = infoToggle.hidden || open !== 'info';
    infoList.hidden = artist;
    infoList.replaceChildren(...rows.flatMap(([key, name]) => {
      const term = document.createElement('dt');
      term.textContent = name;
      const value = document.createElement('dd');
      value.textContent = values[key];
      return [term, value];
    }));
    infoEditor.hidden = !artist;
    const draft = infoDrafts.get(work.id) ?? { ...values, title: work.title };
    for (const key of FIELDS) inputs[key].value = draft[key] ?? '';
  }

  function render() {
    if (!work) return;
    renderInfo();
    const saved = notes[work.id] ?? '';
    // 방문객에게는 글이 있는 작품에서만 버튼이 보인다.
    toggle.hidden = !saved && !artist;
    toggle.setAttribute('aria-pressed', open === 'note');
    panel.hidden = toggle.hidden || open !== 'note';
    text.hidden = artist;
    text.textContent = saved;
    editor.hidden = !artist;
    input.value = drafts.get(work.id) ?? saved;
    remove.hidden = !saved;
  }

  window.Notes = {
    show(next) {
      if (work !== next) status.textContent = infoStatus.textContent = '';
      work = next;
      render();
    },
    // 숨은그림 같은 다른 기능이 같은 로그인·저장소를 쓰도록 내어 준다.
    get artist() { return artist; },
    get user() { return firebase?.session.currentUser ?? null; },
    // SDK 를 불러 { auth, db, session, data } 를 돌려준다. 저장된 로그인이 복원될 때까지 기다린다.
    async firebase() {
      await load();
      await firebase.session.authStateReady();
      return firebase;
    },
    store,
    fetchAll: (collection) => fetchAll(collection),
    async saveDoc(collection, id, fields) {
      if (!navigator.onLine) throw new Error('offline');
      const { db, data } = firebase;
      const target = db.doc(data, collection, id);
      if (fields) await db.setDoc(target, { ...fields, updatedAt: db.serverTimestamp() });
      else await db.deleteDoc(target);
    },
  };

  for (const [button, name] of [[toggle, 'note'], [infoToggle, 'info']]) {
    button.addEventListener('click', () => {
      open = open === name ? null : name;
      render();
    });
  }

  // 한 모음의 글자 필드를 모두 읽는다. 읽지 못하면 null.
  async function fetchAll(collection) {
    const url = `https://firestore.googleapis.com/v1/projects/${config.projectId}/databases/(default)/documents/${collection}`;
    const all = {};
    let page = '';
    do {
      const response = await fetch(`${url}?pageSize=300&key=${config.apiKey}${page}`);
      if (!response.ok) return null;
      const body = await response.json();
      for (const doc of body.documents ?? []) {
        all[doc.name.split('/').pop()] = Object.fromEntries(Object.entries(doc.fields ?? {})
          .filter(([, v]) => 'stringValue' in v)
          .map(([key, v]) => [key, v.stringValue]));
      }
      page = body.nextPageToken ? `&pageToken=${body.nextPageToken}` : '';
    } while (page);
    return all;
  }

  fetchAll('notes').then((all) => {
    if (!all) return;
    notes = Object.fromEntries(Object.entries(all).map(([id, doc]) => [id, doc.text ?? '']));
    store.set('namu-notes', notes);
    render();
  }).catch(() => {});

  fetchAll('info').then((all) => {
    if (!all) return;
    info = all;
    store.set('namu-info', info);
    changed();
    render();
  }).catch(() => {});

  // ---- 작가 로그인 ----
  function showAccount(note) {
    message.textContent = note ?? (artist
      ? '로그인했습니다. 작품을 열고 "작품 정보"나 "작가의 말"을 누르면 쓸 수 있습니다.'
      : '작품 정보와 작가의 말을 쓰려면 작가 계정으로 로그인하세요.');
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
        // 좋아요·댓글을 위한 익명 방문자는 작가 확인을 하지 않고, 로그아웃시키지도 않는다.
        if (user?.isAnonymous) {
          document.dispatchEvent(new Event('auth-changed'));
          if (store.get('namu-artist', false)) store.set('namu-artist', false);
          render();
          document.dispatchEvent(new Event('artist-changed'));
          return;
        }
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
        document.dispatchEvent(new Event('artist-changed'));
        document.dispatchEvent(new Event('auth-changed'));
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

  // fields 가 null 이면 지운다. 성공하면 done() 으로 화면 쪽 값을 맞춘다.
  async function write(collection, fields, { out, buttons, done, message }) {
    const id = work.id;
    if (!navigator.onLine) {
      out.textContent = '인터넷에 연결된 뒤 다시 시도해 주세요.';
      return;
    }
    buttons.forEach((b) => { b.disabled = true; });
    out.textContent = '저장 중…';
    try {
      const { db, data } = firebase;
      const target = db.doc(data, collection, id);
      if (fields) await db.setDoc(target, { ...fields, updatedAt: db.serverTimestamp() });
      else await db.deleteDoc(target);
      done(id);
      render();
      if (work.id === id) out.textContent = message;
    } catch (error) {
      if (work.id === id) out.textContent = '저장하지 못했습니다. (' + (error.code ?? error.message) + ')';
    } finally {
      buttons.forEach((b) => { b.disabled = false; });
    }
  }

  const writeNote = (value) => write('notes', value ? { text: value } : null, {
    out: status,
    buttons: [save, remove],
    message: value ? '저장했습니다.' : '지웠습니다.',
    done(id) {
      if (value) notes[id] = value;
      else delete notes[id];
      drafts.delete(id);
      store.set('namu-notes', notes);
    },
  });

  infoEditor.addEventListener('input', () => {
    infoDrafts.set(work.id, Object.fromEntries(FIELDS.map((key) => [key, inputs[key].value])));
    infoStatus.textContent = '';
  });

  infoEditor.addEventListener('submit', (e) => {
    e.preventDefault();
    const value = Object.fromEntries(FIELDS.map((key) => [key, inputs[key].value.trim()]));
    if (value.date && !/^\d{4}(\.\d{1,2}(\.\d{1,2})?)?$/.test(value.date)) {
      infoStatus.textContent = '날짜는 2025, 2025.7, 2025.7.8 처럼 적어 주세요.';
      return;
    }
    // 원래 값과 같은 제목·날짜는 저장하지 않는다. 제목을 비우면 원래 제목으로 돌아간다.
    const own = {};
    if (value.title && value.title !== work.base.title) own.title = value.title;
    if (value.date !== (work.base.date ?? '')) own.date = value.date;
    if (value.size) own.size = value.size;
    if (value.medium) own.medium = value.medium;
    const empty = !Object.keys(own).length;

    write('info', empty ? null : own, {
      out: infoStatus,
      buttons: [infoSave],
      message: '저장했습니다.',
      done(id) {
        if (empty) delete info[id];
        else info[id] = own;
        infoDrafts.delete(id);
        store.set('namu-info', info);
        changed();
      },
    });
  });

  save.addEventListener('click', () => {
    const value = input.value.trim();
    if (value) writeNote(value);
    else status.textContent = '내용을 입력해 주세요.';
  });
  remove.addEventListener('click', () => {
    if (confirm('이 작품의 작가의 말을 지울까요?')) writeNote('');
  });
})();
