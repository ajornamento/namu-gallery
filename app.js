// 화면 전환: '' 목록, #w=<id> 감상, #c 또는 #c=<id>,<id> 비교
(() => {
  const { works, series, categories = [] } = window.GALLERY;
  const byId = new Map(works.map((w) => [w.id, w]));
  const $ = (sel) => document.querySelector(sel);

  const gallery = $('#gallery');
  const room = $('#room');
  const compare = $('#compare');
  const original = () => ({ rot: 0, flip: false, gray: false, blur: false });

  // 제작 날짜를 아는 작품에만 붙인다.
  function dateTag(date) {
    const tag = document.createElement('small');
    tag.className = 'date';
    tag.textContent = date;
    return tag;
  }
  const label = (work) => (work.date ? `${work.title} (${work.date})` : work.title);

  // ---- 목록 ----
  const cards = new Map(); // id → { li, name }
  function setName(element, work) {
    element.textContent = work.title;
    if (work.date) element.append(dateTag(work.date));
  }

  for (const work of works) {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = `#w=${work.id}`;
    const frame = document.createElement('div');
    frame.className = 'frame';
    const img = document.createElement('img');
    img.src = `images/thumb/${work.id}.webp`;
    img.alt = '';
    img.loading = 'lazy';
    img.width = work.width;
    img.height = work.height;
    img.style.height = 'auto';
    img.style.width = work.width >= work.height ? '100%' : `${(work.width / work.height) * 100}%`;
    const name = document.createElement('span');
    setName(name, work);
    cards.set(work.id, { li, name });
    frame.append(img);
    a.append(frame, name);
    li.append(a);
    $('#grid').append(li);
  }

  // ---- 분류: 갈래마다 하나씩 고르고, 갈래끼리는 모두 만족하는 작품만 보여준다. ----
  const picked = categories.map(() => null);
  let shown = works; // 감상 화면의 이전·다음도 이 목록을 따라간다.
  const chips = [];
  const matches = (work, skip) => picked.every((item, i) => i === skip || !item || item.ids.includes(work.id));

  function filter() {
    shown = works.filter((w) => matches(w));
    const visible = new Set(shown.map((w) => w.id));
    for (const [id, { li }] of cards) li.hidden = !visible.has(id);
    for (const { button, item, axis, count } of chips) {
      // 이 칩을 눌렀을 때 남는 점수. 하나도 없으면 누를 수 없다.
      const n = works.filter((w) => item.ids.includes(w.id) && matches(w, axis)).length;
      count.textContent = n;
      button.disabled = n === 0 && picked[axis] !== item;
      button.setAttribute('aria-pressed', picked[axis] === item);
    }
    $('#result span').textContent = `${shown.length}점`;
    $('#result button').hidden = picked.every((item) => !item);
  }

  // 연도 갈래는 작가가 날짜를 고칠 수 있으므로 지금 날짜로 다시 만든다.
  function updateYears() {
    const axis = categories.findIndex((c) => c.name === '연도');
    if (axis < 0) return;
    const year = (w) => w.date?.split('.')[0] ?? '';
    const years = [...new Set(works.map(year).filter(Boolean))].sort().reverse();
    if (works.some((w) => !year(w))) years.push('');
    categories[axis].items = years.map((y) => ({
      label: y || '연도 모름',
      ids: works.filter((w) => year(w) === y).map((w) => w.id),
    }));
    if (picked[axis]) picked[axis] = categories[axis].items.find((i) => i.label === picked[axis].label) ?? null;
  }

  function buildFilters() {
    chips.length = 0;
    $('#filters').replaceChildren();
    categories.forEach(({ name, items }, axis) => {
      const row = document.createElement('div');
      row.setAttribute('role', 'group');
      row.setAttribute('aria-label', name);
      const title = document.createElement('b');
      title.textContent = name;
      const list = document.createElement('div');
      for (const item of items) {
        const button = document.createElement('button');
        button.type = 'button';
        const count = document.createElement('small');
        button.append(item.label, count);
        button.addEventListener('click', () => {
          picked[axis] = picked[axis] === item ? null : item;
          filter();
        });
        chips.push({ button, item, axis, count });
        list.append(button);
      }
      row.append(title, list);
      $('#filters').append(row);
    });
  }
  updateYears();
  buildFilters();
  $('#result button').addEventListener('click', () => {
    picked.fill(null);
    filter();
  });
  filter();

  // ---- 시선 바꾸기 (감상·비교 공통) ----
  function bindViews(section, viewers) {
    let view = original();
    const buttons = section.querySelectorAll('[data-view]');
    const apply = (next) => {
      view = next;
      viewers.forEach((v) => v.setView(view));
      const pressed = { gray: view.gray, blur: view.blur, flip: view.flip, upside: view.rot === 180 };
      buttons.forEach((b) => {
        if (b.dataset.view in pressed) b.setAttribute('aria-pressed', pressed[b.dataset.view]);
      });
    };
    buttons.forEach((b) => b.addEventListener('click', () => {
      const name = b.dataset.view;
      if (name === 'original') apply(original());
      else if (name === 'upside') apply({ ...view, rot: view.rot === 180 ? 0 : 180 });
      else if (name === 'turn') apply({ ...view, rot: (view.rot + 90) % 360 });
      else apply({ ...view, [name]: !view[name] });
    }));
    return () => apply(original());
  }

  // ---- 감상 ----
  let current = null;
  // 고른 분류 밖의 작품을 링크로 열었으면 전체에서 넘긴다.
  const sequence = () => (shown.includes(current) ? shown : works);
  const walkButton = $('#walk');
  const viewer = new Viewer($('#canvas'), {
    minimap: true,
    onSwipe: (dir) => go(dir),
    onWalkChange: (on) => walkButton.setAttribute('aria-pressed', on),
  });
  const resetRoomView = bindViews(room, [viewer]);
  Hidden.attach(viewer);

  function go(dir) {
    const list = sequence();
    const next = list[(list.indexOf(current) + dir + list.length) % list.length];
    // 작품을 넘길 때는 방문 기록을 쌓지 않는다.
    location.replace(`#w=${next.id}`);
  }

  $('#prev').addEventListener('click', () => go(-1));
  $('#next').addEventListener('click', () => go(1));
  walkButton.addEventListener('click', () => viewer.toggleWalk());
  room.querySelectorAll('[data-zoom]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.zoom === 'fit') viewer.reset();
    else viewer.zoomBy(b.dataset.zoom === 'in' ? 1.5 : 1 / 1.5);
  }));

  // ---- 슬라이드쇼: 일정 간격으로 다음 작품으로 넘어간다. ----
  const slideButton = $('#slideshow');
  const slideInterval = $('#slide-interval');
  let slideTimer = null;
  function scheduleSlide() {
    clearTimeout(slideTimer);
    slideTimer = null;
    if (slideButton.getAttribute('aria-pressed') === 'true') {
      slideTimer = setTimeout(() => go(1), Number(slideInterval.value) * 1000);
    }
  }
  function setSlideshow(on) {
    slideButton.setAttribute('aria-pressed', on);
    slideButton.textContent = on ? '슬라이드쇼 멈춤' : '슬라이드쇼';
    scheduleSlide();
  }
  slideButton.addEventListener('click', () => {
    const on = slideButton.getAttribute('aria-pressed') !== 'true';
    setSlideshow(on);
    if (on && document.fullscreenEnabled && !document.fullscreenElement) room.requestFullscreen().catch(() => {});
  });
  slideInterval.addEventListener('change', scheduleSlide);

  const paletteBox = $('#palette');
  const paletteButton = $('#palette-toggle');
  paletteButton.addEventListener('click', () => {
    paletteBox.hidden = !paletteBox.hidden;
    paletteButton.setAttribute('aria-pressed', !paletteBox.hidden);
  });

  const fullscreen = $('#fullscreen');
  fullscreen.hidden = !document.fullscreenEnabled;
  fullscreen.addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else room.requestFullscreen();
  });
  document.addEventListener('fullscreenchange', () => {
    fullscreen.textContent = document.fullscreenElement ? '전체화면 끝내기' : '전체화면';
  });

  function showWork(work) {
    current = work;
    setName($('#title'), work);
    $('#count').textContent = `${sequence().indexOf(work) + 1} / ${sequence().length}`;
    $('#compare-link').href = `#c=${work.id},${partnerOf(work.id)}`;
    paletteBox.replaceChildren(...work.palette.map(({ color, ratio }) => {
      const cell = document.createElement('div');
      cell.style.flex = `${ratio} 1 0`;
      cell.title = `${color} · ${Math.round(ratio * 100)}%`;
      const swatch = document.createElement('b');
      swatch.style.background = color;
      const label = document.createElement('small');
      label.textContent = `${Math.round(ratio * 100)}%`;
      cell.append(swatch, label);
      return cell;
    }));
    resetRoomView();
    scheduleSlide();
    Notes.show(work);
    viewer.load(work);
    Hidden.show(work);
    Social.show(work);
  }

  // ---- 비교 ----
  const selects = [...compare.querySelectorAll('select')];
  const pair = [...compare.querySelectorAll('.canvas')].map((el) => new Viewer(el));
  const resetCompareView = bindViews(compare, pair);

  function partnerOf(id) {
    const group = series.find((g) => g.includes(id));
    if (group) return group[(group.indexOf(id) + 1) % group.length];
    return works[(works.findIndex((w) => w.id === id) + 1) % works.length].id;
  }

  function fillSelects() {
    for (const select of selects) {
      const { value } = select;
      select.replaceChildren(...works.map((w) => new Option(label(w), w.id)));
      if (value) select.value = value;
    }
  }
  fillSelects();

  for (const select of selects) {
    select.addEventListener('change', () => {
      location.replace(`#c=${selects[0].value},${selects[1].value}`);
    });
  }

  const seriesLinks = [];
  const pairName = (a, b) => `${byId.get(a).title} ↔ ${byId.get(b).title}`;
  for (const group of series) {
    // 연작이 셋 이상이면 이웃한 두 점씩 추천한다.
    for (let i = 0; i + 1 < group.length; i++) {
      const [a, b] = [group[i], group[i + 1]];
      const link = document.createElement('button');
      link.type = 'button';
      link.textContent = pairName(a, b);
      seriesLinks.push({ link, a, b });
      link.addEventListener('click', () => location.replace(`#c=${a},${b}`));
      $('#series').append(link);
    }
  }

  function showCompare(ids) {
    const first = byId.get(ids[0]) ?? byId.get(series[0]?.[0]) ?? works[0];
    const second = byId.get(ids[1]) ?? byId.get(partnerOf(first.id));
    [first, second].forEach((work, i) => {
      selects[i].value = work.id;
      if (pair[i].work !== work) pair[i].load(work);
    });
  }

  // ---- 작가가 제목·날짜를 고쳤을 때 ----
  document.addEventListener('works-changed', () => {
    works.sort((a, b) => a.title.localeCompare(b.title, 'ko'));
    for (const work of works) {
      const { li, name } = cards.get(work.id);
      setName(name, work);
      $('#grid').append(li);
    }
    updateYears();
    buildFilters();
    filter();
    fillSelects();
    for (const { link, a, b } of seriesLinks) link.textContent = pairName(a, b);
    if (!room.hidden) {
      setName($('#title'), current);
      $('#count').textContent = `${sequence().indexOf(current) + 1} / ${sequence().length}`;
      document.title = `${current.title} · Namu 갤러리`;
    }
  });

  // ---- 전환 ----
  let lastSeen = null;

  function route() {
    const hash = location.hash.slice(1);
    const work = hash.startsWith('w=') ? byId.get(hash.slice(2)) : null;
    const comparing = hash === 'c' || hash.startsWith('c=');
    const wasComparing = !compare.hidden;
    viewer.stopWalk();
    if (!work) setSlideshow(false);
    if (!work && document.fullscreenElement) document.exitFullscreen();

    gallery.hidden = Boolean(work) || comparing;
    room.hidden = !work;
    compare.hidden = !comparing;
    document.title = work ? `${work.title} · Namu 갤러리` : 'Namu 갤러리';

    if (work) {
      showWork(work);
      if (!room.contains(document.activeElement)) $('#title').focus();
      lastSeen = work.id;
    } else if (comparing) {
      if (!wasComparing) resetCompareView();
      showCompare(hash.slice(2).split(','));
    } else if (lastSeen) {
      // 목록으로 돌아오면 보던 작품 자리로.
      const link = $(`#grid a[href="#w=${lastSeen}"]`);
      link.scrollIntoView({ block: 'center' });
      link.focus({ preventScroll: true });
    }
  }

  document.addEventListener('keydown', (e) => {
    // 글을 쓰거나 목록을 고르는 중에는 화살표 키 등을 가로채지 않는다.
    if (e.ctrlKey || e.metaKey || e.altKey || ['SELECT', 'TEXTAREA', 'INPUT'].includes(e.target.tagName)) return;
    if (e.key === 'Escape' && !gallery.hidden) return;
    if (e.key === 'Escape') location.hash = '';
    else if (room.hidden) return;
    else if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); slideButton.click(); }
    else if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === 'ArrowRight') go(1);
    else if (e.key === '+' || e.key === '=') viewer.zoomBy(1.5);
    else if (e.key === '-') viewer.zoomBy(1 / 1.5);
    else if (e.key === '0') viewer.reset();
  });

  window.addEventListener('hashchange', route);
  route();
})();
