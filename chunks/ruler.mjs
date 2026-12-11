export const RULER_SCALE = Object.freeze({
  step: 40,
  major: 80,
  marginLeft: 16,
  marginRight: 12,
});

function label(value) {
  const el = document.createElement('span');
  el.textContent = String(value);
  el.className = 'ruler-number';
  return el;
}

function tick(value) {
  const marker = document.createElement('i');
  const major = value % RULER_SCALE.major === 0;
  marker.className = major ? 'ruler-tick major' : 'ruler-tick';
  marker.style.left = RULER_SCALE.marginLeft + value + 'px';
  if (major) marker.append(label(value));
  return marker;
}

// 与读页校准尺完全一致的刻度序列：原点偏移 marginLeft，可用长度扣除左右边距。
export function rulerTickValues(width) {
  const drawable = Math.max(0, width - RULER_SCALE.marginLeft - RULER_SCALE.marginRight);
  const values = [];
  for (let value = 0; value <= drawable; value += RULER_SCALE.step) values.push(value);
  return values;
}

export class Ruler {
  #surface;
  #observer;
  #input;
  #last = null;
  #context;
  constructor(sheet, context = {}) {
    this.#surface = document.createElement('aside');
    this.#surface.className = 'ruler';
    this.#surface.setAttribute('aria-label', '校准尺');
    this.#observer = new ResizeObserver(() => this.#draw());
    this.#context = { edition: null, measure: null, ...context };
    this.attach(sheet);
  }

  attach(sheet, context) {
    this.#observer.disconnect();
    this.#input = sheet;
    if (context) this.#context = { ...this.#context, ...context };
    this.#input.prepend(this.#surface);
    this.#observer.observe(this.#input);
    this.#draw();
  }

  #draw() {
    const width = Math.round(this.#input.getBoundingClientRect().width);
    if (width === this.#last) return;
    this.#last = width;
    const caption = document.createElement('b');
    caption.className = 'ruler-caption';
    caption.textContent = width + ' CSS px';
    const content = document.createDocumentFragment();
    for (const value of rulerTickValues(width)) content.append(tick(value));
    this.#surface.replaceChildren(content, caption);
    this.#surface.dataset.measuredWidth = String(width);
  }

  // 取样时固化本次校准读数；纸面核样据此生成同刻度的独立标尺。
  calibration() {
    const width = this.#last;
    if (!Number.isFinite(width) || width <= 0) return null;
    return {
      scale: 'css-px',
      step: RULER_SCALE.step,
      major: RULER_SCALE.major,
      marginLeft: RULER_SCALE.marginLeft,
      marginRight: RULER_SCALE.marginRight,
      width,
      surfaceWidth: Math.round(this.#surface.getBoundingClientRect().width),
      edition: this.#context.edition,
      measure: this.#context.measure,
      at: Date.now(),
    };
  }

  remove() {
    this.#observer.disconnect();
    this.#surface.remove();
  }
}
