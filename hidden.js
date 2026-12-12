// 숨은그림 찾기. 위치는 그림 위의 비율 좌표 [x, y, 반지름]이다.
// 작가가 저장한 것(Firestore 'hidden')이 있으면 그것이, 없으면 spots.js 의 후보가 쓰인다.
(() => {
  const $ = (sel) => document.querySelector(sel);
  const toggle = $('#hidden-toggle');
  const edit = $('#hidden-edit');
  const bar = $('#hidden-bar');
  const status = $('#hidden-status');
  const reveal = $('#hidden-reveal');
  const again = $('#hidden-again');
  const tools = $('#hidden-tools');
  const sizeSelect = $('#hidden-size');
  const clear = $('#hidden-clear');
  const save = $('#hidden-save');

  const SIZES = { small: 0.012, medium: 0.022, large: 0.04 };
  const MIN_HIT = 0.016; // 아주 작은 그림도 손가락으로 누를 수 있게 하는 최소 범위
  const notes = () => window.Notes ?? {};
  const store = {
    get(key, fallback) {
      try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 저장 공간이 없어도 동작한다 */ }
    },
  };

  const parse = (text) => {
    try {
      return JSON.parse(text).filter((s) => s.length === 3 && s.every(Number.isFinite))
        .map(([x, y, r]) => ({ x, y, r }));
    } catch { return null; }
  };

  let saved = store.get('namu-hidden', {}); // id → JSON 글자. 작가가 저장한 것.
  let found = store.get('namu-found', {}); // id → 찾은 번호들
  let viewer = null;
  let work = null;
  let mode = null; // 'seek' | 'edit' | null
  let revealed = false;
  let draft = []; // 작가가 고치는 중인 목록
  let dirty = false;

  // 이 작품에 숨은그림이 있다면 그 목록. 작가가 저장했다면 비어 있어도 그것이 우선한다.
  function spotsOf(id) {
    if (id in saved) return parse(saved[id]) ?? [];
    return (window.SPOTS?.[id] ?? []).map(([x, y, r]) => ({ x, y, r }));
  }
  const current = () => (mode === 'edit' ? draft : spotsOf(work.id));
  const foundSet = () => new Set(found[work.id] ?? []);

  function draw() {
    if (!viewer || !work) return;
    const list = current();
    const got = foundSet();
    const marks = [];
    list.forEach((s, i) => {
      if (mode === 'edit') marks.push({ ...s, kind: 'edit' });
      else if (mode === 'seek' && got.has(i)) marks.push({ ...s, r: Math.max(s.r, MIN_HIT), kind: 'found' });
      else if (mode === 'seek' && revealed) marks.push({ ...s, r: Math.max(s.r, MIN_HIT), kind: 'reveal' });
    });
    viewer.setMarks(marks);
  }

  function counter() {
    const total = current().length;
    if (mode === 'edit') {
      status.textContent = `표시한 숨은그림 ${total}개. 그림을 누르면 추가, 표시를 누르면 지워집니다.`;
      return;
    }
    const n = foundSet().size;
    status.textContent = n === total ? `모두 찾았어요! (${total}/${total})` : `숨은 그림 ${total}개 중 ${n}개 찾음`;
  }

  function update() {
    if (!work) return;
    const total = spotsOf(work.id).length;
    const isArtist = Boolean(notes().artist);
    toggle.hidden = total === 0 || mode === 'edit';
    toggle.setAttribute('aria-pressed', mode === 'seek');
    edit.hidden = !isArtist;
    edit.setAttribute('aria-pressed', mode === 'edit');
    bar.hidden = mode === null;
    tools.hidden = mode !== 'edit';
    reveal.hidden = mode !== 'seek';
    again.hidden = mode !== 'seek';
    if (mode) counter();
    draw();
  }

  function setMode(next) {
    if (mode === 'edit' && next !== 'edit' && dirty && !confirm('저장하지 않은 표시가 사라집니다. 계속할까요?')) return;
    mode = next;
    revealed = false;
    dirty = false;
    if (mode === 'edit') draft = spotsOf(work.id).map((s) => ({ ...s }));
    viewer.el.classList.toggle('seeking', mode !== null);
    update();
  }

  function onTap({ x, y }) {
    if (!mode || x < 0 || x > 1 || y < 0 || y > 1) return;
    const { width, height } = work;
    const side = Math.max(width, height);
    // 비율 좌표를 긴 변 기준 거리로 바꿔 비교한다.
    const hit = (s, min) => Math.hypot((s.x - x) * width, (s.y - y) * height) / side <= Math.max(s.r, min);

    if (mode === 'edit') {
      const i = draft.findIndex((s) => hit(s, 0));
      if (i >= 0) draft.splice(i, 1);
      else draft.push({ x: +x.toFixed(4), y: +y.toFixed(4), r: SIZES[sizeSelect.value] });
      dirty = true;
      counter();
      draw();
      return;
    }

    const list = current();
    const got = foundSet();
    const i = list.findIndex((s, k) => !got.has(k) && hit(s, MIN_HIT));
    if (i < 0) {
      status.textContent = '여기는 아니에요. 다시 찾아보세요.';
      setTimeout(() => { if (mode === 'seek') counter(); }, 1200);
      return;
    }
    got.add(i);
    found[work.id] = [...got];
    store.set('namu-found', found);
    counter();
    draw();
  }

  toggle.addEventListener('click', () => setMode(mode === 'seek' ? null : 'seek'));
  edit.addEventListener('click', () => setMode(mode === 'edit' ? null : 'edit'));
  reveal.addEventListener('click', () => {
    revealed = !revealed;
    reveal.textContent = revealed ? '정답 숨기기' : '정답 보기';
    draw();
  });
  again.addEventListener('click', () => {
    delete found[work.id];
    store.set('namu-found', found);
    revealed = false;
    reveal.textContent = '정답 보기';
    update();
  });
  clear.addEventListener('click', () => {
    draft = [];
    dirty = true;
    counter();
    draw();
  });

  save.addEventListener('click', async () => {
    const id = work.id;
    save.disabled = true;
    status.textContent = '저장 중…';
    try {
      const text = JSON.stringify(draft.map((s) => [s.x, s.y, s.r]));
      await notes().saveDoc('hidden', id, { spots: text });
      saved[id] = text;
      store.set('namu-hidden', saved);
      found[id] = [];
      store.set('namu-found', found);
      dirty = false;
      status.textContent = `저장했습니다. (${draft.length}개)`;
    } catch (error) {
      status.textContent = `저장하지 못했습니다. (${error.code ?? error.message})`;
    } finally {
      save.disabled = false;
    }
  });

  document.addEventListener('artist-changed', () => {
    if (!notes().artist && mode === 'edit') { dirty = false; setMode(null); }
    else update();
  });

  // 작가가 저장한 목록을 받아 온다. 받지 못해도 후보와 마지막으로 받은 것으로 동작한다.
  notes().fetchAll?.('hidden').then((all) => {
    if (!all) return;
    saved = Object.fromEntries(Object.entries(all).map(([id, doc]) => [id, doc.spots ?? '[]']));
    store.set('namu-hidden', saved);
    if (mode !== 'edit') update();
  }).catch(() => {});

  window.Hidden = {
    attach(v) {
      viewer = v;
      viewer.onTap = onTap;
    },
    show(next) {
      if (work !== next) {
        dirty = false;
        mode = null;
        revealed = false;
        reveal.textContent = '정답 보기';
        status.textContent = '';
        viewer.el.classList.remove('seeking');
      }
      work = next;
      update();
    },
  };
})();
