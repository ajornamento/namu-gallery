// 그림 한 점의 확대·이동·거닐기. 감상 화면과 비교 화면에서 함께 쓴다.
//
// 좌표: pan 은 화면 중심에서 그림 중심까지의 거리(화면 px), zoom 은 '화면에 맞춤'을 1 로 한 배율.
// 회전·반전은 그림 중심을 기준으로 하므로 이동·확대 계산에는 가로세로 교환만 영향을 준다.
class Viewer {
  constructor(el, { minimap = false, onSwipe, onWalkChange } = {}) {
    this.el = el;
    this.onSwipe = onSwipe;
    this.onWalkChange = onWalkChange;
    this.work = null;
    this.view = { rot: 0, flip: false, gray: false, blur: false };
    this.zoom = 1;
    this.pan = { x: 0, y: 0 };
    this.pointers = new Map();
    this.lastTap = null;
    this.frame = 0;

    this.img = document.createElement('img');
    this.img.className = 'art';
    this.img.draggable = false;
    el.append(this.img);

    // 그림 위에 얹는 표시(숨은그림 등). 그림과 같은 변환을 받아 그림 좌표로 놓는다.
    this.layer = document.createElement('div');
    this.layer.className = 'marks';
    el.append(this.layer);

    if (minimap) {
      this.map = document.createElement('div');
      this.map.className = 'minimap';
      this.map.hidden = true;
      this.mapImg = document.createElement('img');
      this.mapImg.alt = '';
      this.mapRect = document.createElement('i');
      this.map.append(this.mapImg, this.mapRect);
      el.append(this.map);
    }

    el.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    el.addEventListener('pointerup', (e) => this.up(e));
    el.addEventListener('pointercancel', (e) => this.pointers.delete(e.pointerId));
    new ResizeObserver(() => this.render()).observe(el);
  }

  load(work) {
    this.stopWalk();
    this.work = work;
    this.layer.replaceChildren();
    this.zoom = 1;
    this.pan = { x: 0, y: 0 };
    this.pointers.clear();
    this.lastTap = null;

    const { id, width, height, title } = work;
    this.img.width = width;
    this.img.height = height;
    this.img.alt = title;
    // 작은 그림을 먼저 보여주고, 큰 그림이 준비되면 바꾼다.
    this.img.src = `images/thumb/${id}.webp`;
    const full = new Image();
    full.onload = () => {
      if (this.work === work) this.img.src = full.src;
    };
    full.src = `images/view/${id}.webp`;
    if (this.map) this.mapImg.src = `images/thumb/${id}.webp`;
    this.render();
  }

  // 화면 좌표(중심 기준)를 그림 위의 비율 좌표(0~1)로. 이동·확대·회전·반전을 되돌린다.
  toImage({ x, y }) {
    const { scale } = this.metrics();
    let vx = (x - this.pan.x) / scale;
    let vy = (y - this.pan.y) / scale;
    const a = (-this.view.rot * Math.PI) / 180;
    [vx, vy] = [vx * Math.cos(a) - vy * Math.sin(a), vx * Math.sin(a) + vy * Math.cos(a)];
    if (this.view.flip) vx = -vx;
    return { x: vx / this.work.width + 0.5, y: vy / this.work.height + 0.5 };
  }

  // marks: [{ x, y, r, kind }]  x, y 는 그림 비율, r 은 긴 변에 대한 반지름 비율.
  setMarks(marks) {
    const { width, height } = this.work;
    const side = Math.max(width, height);
    this.layer.replaceChildren(...marks.map(({ x, y, r, kind }) => {
      const dot = document.createElement('i');
      dot.className = kind;
      dot.style.left = `${x * width}px`;
      dot.style.top = `${y * height}px`;
      dot.style.width = dot.style.height = `${r * side * 2}px`;
      return dot;
    }));
  }

  setView(view) {
    this.stopWalk();
    const turned = view.rot !== this.view.rot;
    this.view = { ...view };
    if (turned) {
      this.zoom = 1;
      this.pan = { x: 0, y: 0 };
    }
    this.render();
  }

  // 현재 회전을 반영한 크기와 배율
  metrics(zoom = this.zoom) {
    const cw = this.el.clientWidth;
    const ch = this.el.clientHeight;
    const side = this.view.rot % 180 !== 0;
    const w = side ? this.work.height : this.work.width;
    const h = side ? this.work.width : this.work.height;
    const fit = Math.min(cw / w, ch / h) * 0.96;
    const scale = fit * zoom;
    return { cw, ch, w, h, fit, scale, dw: w * scale, dh: h * scale };
  }

  maxZoom() {
    return Math.max(4, 2 / this.metrics().fit);
  }

  clamp() {
    const { cw, ch, dw, dh } = this.metrics();
    const mx = Math.max(0, (dw - cw) / 2);
    const my = Math.max(0, (dh - ch) / 2);
    this.pan.x = Math.min(mx, Math.max(-mx, this.pan.x));
    this.pan.y = Math.min(my, Math.max(-my, this.pan.y));
  }

  render() {
    if (!this.work || !this.el.clientWidth) return;
    this.clamp();
    const { cw, ch, w, h, scale, dw, dh } = this.metrics();
    const { rot, flip, gray, blur } = this.view;
    const { width, height } = this.work;

    const transform =
      `translate(${cw / 2 + this.pan.x}px, ${ch / 2 + this.pan.y}px) scale(${scale}) ` +
      `rotate(${rot}deg) scaleX(${flip ? -1 : 1}) translate(${-width / 2}px, ${-height / 2}px)`;
    this.img.style.transform = transform;
    this.layer.style.width = `${width}px`;
    this.layer.style.height = `${height}px`;
    this.layer.style.transform = transform;
    this.layer.style.setProperty('--s', scale);

    const filters = [];
    if (gray) filters.push('grayscale(1)', 'contrast(1.1)');
    if (blur) filters.push(`blur(${Math.round(Math.max(width, height) * 0.012)}px)`);
    this.img.style.filter = filters.join(' ');

    if (!this.map) return;
    this.map.hidden = this.zoom <= 1.02;
    if (this.map.hidden) return;
    const k = 120 / Math.max(w, h);
    this.map.style.width = `${w * k}px`;
    this.map.style.height = `${h * k}px`;
    this.mapImg.style.width = `${width * k}px`;
    this.mapImg.style.height = `${height * k}px`;
    this.mapImg.style.transform = `translate(-50%, -50%) rotate(${rot}deg) scaleX(${flip ? -1 : 1})`;
    this.mapImg.style.filter = gray ? 'grayscale(1)' : '';
    const rw = Math.min(1, cw / dw);
    const rh = Math.min(1, ch / dh);
    this.mapRect.style.width = `${rw * 100}%`;
    this.mapRect.style.height = `${rh * 100}%`;
    this.mapRect.style.left = `${Math.max(0, 0.5 - (cw / 2 + this.pan.x) / dw) * 100}%`;
    this.mapRect.style.top = `${Math.max(0, 0.5 - (ch / 2 + this.pan.y) / dh) * 100}%`;
  }

  // (x, y): 화면 중심 기준 좌표. 그 지점의 그림이 제자리에 남도록 확대한다.
  zoomAt(zoom, x = 0, y = 0) {
    const next = Math.min(this.maxZoom(), Math.max(1, zoom));
    const k = next / this.zoom;
    this.pan = { x: x - (x - this.pan.x) * k, y: y - (y - this.pan.y) * k };
    this.zoom = next;
    this.render();
  }

  zoomBy(factor) {
    this.stopWalk();
    this.zoomAt(this.zoom * factor);
  }

  reset() {
    this.stopWalk();
    this.zoom = 1;
    this.pan = { x: 0, y: 0 };
    this.render();
  }

  point(e) {
    const r = this.el.getBoundingClientRect();
    return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 };
  }

  wheel(e) {
    e.preventDefault();
    this.stopWalk();
    const { x, y } = this.point(e);
    const delta = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
    this.zoomAt(this.zoom * Math.exp(-delta * 0.0018), x, y);
  }

  down(e) {
    if (e.button !== 0) return;
    this.stopWalk();
    this.el.setPointerCapture(e.pointerId);
    const p = this.point(e);
    this.pointers.set(e.pointerId, { ...p, start: p, time: e.timeStamp });
    if (this.pointers.size > 1) {
      for (const q of this.pointers.values()) q.pinched = true;
    }
  }

  move(e) {
    const prev = this.pointers.get(e.pointerId);
    if (!prev) return;
    const p = this.point(e);

    if (this.pointers.size === 1) {
      this.pan.x += p.x - prev.x;
      this.pan.y += p.y - prev.y;
      this.render();
      Object.assign(prev, p);
      return;
    }

    const [a, b] = [...this.pointers.values()];
    const before = { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    Object.assign(prev, p);
    const after = { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    this.pan.x += after.x - before.x;
    this.pan.y += after.y - before.y;
    if (before.d > 0) this.zoomAt(this.zoom * (after.d / before.d), after.x, after.y);
  }

  up(e) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    this.pointers.delete(e.pointerId);
    if (p.pinched) return;

    const end = this.point(e);
    const dx = end.x - p.start.x;
    const dy = end.y - p.start.y;

    if (Math.hypot(dx, dy) < 8) {
      if (this.onTap && this.work) this.onTap(this.toImage(end));
      const last = this.lastTap;
      if (last && e.timeStamp - last.time < 350 && Math.hypot(end.x - last.x, end.y - last.y) < 30) {
        this.zoomAt(this.zoom > 1.02 ? 1 : 2.5, end.x, end.y);
        this.lastTap = null;
      } else {
        this.lastTap = { ...end, time: e.timeStamp };
      }
    } else if (
      this.onSwipe && e.pointerType !== 'mouse' && this.zoom <= 1.02 &&
      Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && e.timeStamp - p.time < 600
    ) {
      this.onSwipe(dx < 0 ? 1 : -1);
    }
  }

  get walking() {
    return this.frame !== 0;
  }

  toggleWalk() {
    if (this.walking) this.stopWalk();
    else this.startWalk();
  }

  startWalk() {
    // [가로, 세로, 배율]. 위치는 그림 크기에 대한 비율.
    const stops = [
      [0.22, 0.22, 2.8], [0.78, 0.28, 2.8], [0.5, 0.5, 3.4],
      [0.22, 0.76, 2.8], [0.78, 0.76, 2.8], [0.5, 0.5, 1],
    ];
    const travel = 6000;
    const rest = 1800;
    let index = 0;
    let from = null;
    let began = 0;

    const target = ([u, v, zoom]) => {
      const { dw, dh } = this.metrics(zoom);
      return { zoom, x: (0.5 - u) * dw, y: (0.5 - v) * dh };
    };

    const step = (now) => {
      if (!from) {
        from = { zoom: this.zoom, ...this.pan };
        began = now;
      }
      const t = Math.min(1, (now - began) / travel);
      const k = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
      const to = target(stops[index]);
      this.zoom = from.zoom + (to.zoom - from.zoom) * k;
      this.pan = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
      this.render();
      if (now - began > travel + rest) {
        index = (index + 1) % stops.length;
        from = null;
      }
      this.frame = requestAnimationFrame(step);
    };

    this.frame = requestAnimationFrame(step);
    this.onWalkChange?.(true);
  }

  stopWalk() {
    if (!this.frame) return;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.onWalkChange?.(false);
  }
}
