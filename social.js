// 좋아요와 댓글. 읽기는 Firestore REST 로 가볍게, 쓰기는 익명 로그인 뒤 Firebase SDK 로 한다.
// 누가 썼는지는 익명 로그인의 uid 로 구분하며, 본인 것만(작가는 모두) 지울 수 있다. 권한은 Firestore 규칙이 막는다.
(() => {
  window.Social = { show() {} };
  const config = window.FIREBASE_CONFIG;
  if (!config) return;

  const $ = (sel) => document.querySelector(sel);
  const likeButton = $('#like-toggle');
  const commentButton = $('#comment-toggle');
  const panel = $('#comments');
  const list = $('#comment-list');
  const form = $('#comment-form');
  const nameInput = $('#comment-name');
  const textInput = $('#comment-text');
  const send = $('#comment-send');
  const status = $('#comment-status');

  const NAME_MAX = 20;
  const TEXT_MAX = 500;
  const base = `https://firestore.googleapis.com/v1/projects/${config.projectId}/databases/(default)/documents`;
  const notes = () => window.Notes ?? {};
  const store = notes().store ?? {
    get(key, fallback) {
      try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 저장 공간이 없어도 동작한다 */ }
    },
  };

  let work = null;
  let likes = 0;
  let comments = []; // { id, uid, name, text, time }
  let liked = store.get('namu-liked', {}); // id → true. 마지막으로 안 상태를 기억해 둔다.
  let nickname = store.get('namu-nickname', '');
  let open = false;

  // ---- 읽기 (REST) ----
  const post = async (path, body) => {
    const response = await fetch(`${base}${path}?key=${config.apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(response.status);
    return response.json();
  };
  const byWork = (collection, id) => ({
    from: [{ collectionId: collection }],
    where: { fieldFilter: { field: { fieldPath: 'workId' }, op: 'EQUAL', value: { stringValue: id } } },
  });

  async function fetchCounts(id) {
    const [count, found] = await Promise.all([
      post(':runAggregationQuery', {
        structuredAggregationQuery: { structuredQuery: byWork('likes', id), aggregations: [{ alias: 'n', count: {} }] },
      }),
      post(':runQuery', { structuredQuery: { ...byWork('comments', id), limit: 200 } }),
    ]);
    const n = Number(count[0]?.result?.aggregateFields?.n?.integerValue ?? 0);
    const rows = found.filter((r) => r.document).map(({ document: d }) => ({
      id: d.name.split('/').pop(),
      uid: d.fields.uid?.stringValue ?? '',
      name: d.fields.name?.stringValue ?? '',
      text: d.fields.text?.stringValue ?? '',
      time: d.fields.createdAt?.timestampValue ?? '',
    })).sort((a, b) => a.time.localeCompare(b.time));
    return { n, rows };
  }

  // ---- 화면 ----
  const myUid = () => notes().user?.uid ?? store.get('namu-uid', null);
  const canDelete = (c) => Boolean(notes().artist) || (myUid() !== null && c.uid === myUid());

  function renderLike() {
    const on = Boolean(liked[work?.id]);
    likeButton.setAttribute('aria-pressed', on);
    likeButton.textContent = `${on ? '♥' : '♡'} ${likes}`;
  }

  function renderComments() {
    commentButton.textContent = `댓글 ${comments.length}`;
    commentButton.setAttribute('aria-pressed', open);
    panel.hidden = !open;
    if (!open) return;
    list.replaceChildren(...comments.map((c) => {
      const li = document.createElement('li');
      const head = document.createElement('div');
      const name = document.createElement('b');
      name.textContent = c.name;
      const when = document.createElement('small');
      when.textContent = c.time ? new Date(c.time).toLocaleDateString('ko-KR') : '';
      head.append(name, when);
      if (canDelete(c)) {
        const del = document.createElement('button');
        del.type = 'button';
        del.textContent = '삭제';
        del.addEventListener('click', () => remove(c));
        head.append(del);
      }
      const body = document.createElement('p');
      body.textContent = c.text;
      li.append(head, body);
      return li;
    }));
    if (!comments.length) {
      const empty = document.createElement('li');
      empty.className = 'empty';
      empty.textContent = '아직 댓글이 없습니다.';
      list.append(empty);
    }
    // 작가는 닉네임을 묻지 않는다.
    nameInput.hidden = Boolean(notes().artist);
    nameInput.value = nickname;
  }

  // ---- 쓰기 (SDK) ----
  // 로그인한 사용자가 없으면 익명으로 로그인한다.
  async function session() {
    const fb = await notes().firebase();
    if (!fb.session.currentUser) await fb.auth.signInAnonymously(fb.session);
    store.set('namu-uid', fb.session.currentUser.uid);
    return fb;
  }

  const ready = () => {
    if (navigator.onLine) return true;
    status.textContent = '인터넷에 연결된 뒤 다시 시도해 주세요.';
    return false;
  };

  likeButton.addEventListener('click', async () => {
    if (!navigator.onLine) return;
    const id = work.id;
    likeButton.disabled = true;
    try {
      const { db, data, session: s } = await session();
      const ref = db.doc(data, 'likes', `${id}_${s.currentUser.uid}`);
      const was = Boolean(liked[id]);
      if (was) await db.deleteDoc(ref);
      else await db.setDoc(ref, { workId: id, uid: s.currentUser.uid });
      if (was) delete liked[id];
      else liked[id] = true;
      store.set('namu-liked', liked);
      if (work.id === id) {
        likes = Math.max(0, likes + (was ? -1 : 1));
        renderLike();
      }
    } catch (error) {
      status.textContent = `좋아요를 저장하지 못했습니다. (${error.code ?? error.message})`;
    } finally {
      likeButton.disabled = false;
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!ready()) return;
    const artist = Boolean(notes().artist);
    const text = textInput.value.trim();
    const name = artist ? '작가' : nameInput.value.trim();
    if (!name) { status.textContent = '닉네임을 입력해 주세요.'; return; }
    if (!text) { status.textContent = '댓글 내용을 입력해 주세요.'; return; }
    const id = work.id;
    send.disabled = true;
    status.textContent = '저장 중…';
    try {
      const { db, data, session: s } = await session();
      const uid = s.currentUser.uid;
      const ref = await db.addDoc(db.collection(data, 'comments'), {
        workId: id, uid, name, text, createdAt: db.serverTimestamp(),
      });
      if (!artist) {
        nickname = name;
        store.set('namu-nickname', nickname);
      }
      textInput.value = '';
      if (work.id === id) {
        comments.push({ id: ref.id, uid, name, text, time: new Date().toISOString() });
        renderComments();
      }
      status.textContent = '';
    } catch (error) {
      status.textContent = `저장하지 못했습니다. (${error.code ?? error.message})`;
    } finally {
      send.disabled = false;
    }
  });

  async function remove(c) {
    if (!confirm('이 댓글을 지울까요?') || !ready()) return;
    try {
      const { db, data } = await session();
      await db.deleteDoc(db.doc(data, 'comments', c.id));
      comments = comments.filter((x) => x.id !== c.id);
      renderComments();
      status.textContent = '';
    } catch (error) {
      status.textContent = `지우지 못했습니다. (${error.code ?? error.message})`;
    }
  }

  // ---- 패널 ----
  // 작가의 말·작품 정보·숨은그림 안내와 화면을 나눠 쓰므로, 하나가 열리면 다른 것은 닫는다.
  function setOpen(next) {
    open = next;
    if (open) {
      for (const sel of ['#note-toggle', '#info-toggle']) {
        const other = $(sel);
        if (other.getAttribute('aria-pressed') === 'true') other.click();
      }
    }
    status.textContent = '';
    renderComments();
  }
  commentButton.addEventListener('click', () => setOpen(!open));
  for (const sel of ['#note-toggle', '#info-toggle']) {
    $(sel).addEventListener('click', () => {
      if (open && $(sel).getAttribute('aria-pressed') === 'true') setOpen(false);
    });
  }

  document.addEventListener('artist-changed', () => { if (work) renderComments(); });

  // 이 기기가 지금 로그인 상태이면 내가 누른 좋아요를 실제 문서로 확인한다.
  document.addEventListener('auth-changed', async () => {
    const user = notes().user;
    if (!user) return;
    store.set('namu-uid', user.uid);
    if (work) renderComments();
    if (!work) return;
    const id = work.id;
    try {
      const { db, data } = await notes().firebase();
      const snap = await db.getDoc(db.doc(data, 'likes', `${id}_${user.uid}`));
      if (snap.exists()) liked[id] = true;
      else delete liked[id];
      store.set('namu-liked', liked);
      if (work.id === id) renderLike();
    } catch { /* 확인하지 못해도 기억해 둔 상태를 그대로 쓴다 */ }
  });

  window.Social = {
    show(next) {
      const changed = work !== next;
      work = next;
      if (changed) {
        likes = 0;
        comments = [];
        open = false;
        status.textContent = '';
        textInput.value = '';
      }
      renderLike();
      renderComments();
      const id = next.id;
      fetchCounts(id).then(({ n, rows }) => {
        if (work.id !== id) return;
        likes = n;
        comments = rows;
        renderLike();
        renderComments();
      }).catch(() => {});
    },
  };

  textInput.maxLength = TEXT_MAX;
  nameInput.maxLength = NAME_MAX;
})();
