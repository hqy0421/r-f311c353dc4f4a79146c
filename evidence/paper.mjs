import { readEdition, measures } from '../edition/catalog.mjs';

function escape(value) {
  return String(value ?? '').replace(/[<>&"']/g, c => ({
    '<': '&lt;',
    '>': '&gt;',
    '&': '&amp;',
    '"': '&quot;',
    "'": '&#39;',
  })[c]);
}

function formatList(items, render) {
  return items.length ? '<ul>' + items.map(item => '<li>' + render(item) + '</li>').join('') + '</ul>' : '<p>无登记项目</p>';
}

function picture(plate) {
  if (!plate?.image || !/^data:image\/(?:png|webp);base64,[A-Za-z0-9+/=]+$/.test(plate.image)) {
    return '<p>此取样无图版。</p>';
  }
  return '<figure><img src="' + escape(plate.image) + '" alt="' + escape(plate.plate) + '">'
    + '<figcaption>' + escape(plate.plate) + ' · ' + escape(plate.dimensions.join(' × ')) + '</figcaption></figure>';
}

const PAPER_RULER = Object.freeze({ step: 40, major: 80, marginLeft: 16, marginRight: 12, height: 88, baseY: 56 });

function positiveNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

// 只有携带本次采样的有效校准读数时才生成标尺；缺省或损坏一律按未校准留空处理。
function rulerGeometry(ruler) {
  if (!ruler || typeof ruler !== 'object') return null;
  const width = Math.round(Number(ruler.width));
  if (!Number.isFinite(width) || width <= 0) return null;
  return {
    width,
    step: positiveNumber(ruler.step, PAPER_RULER.step),
    major: positiveNumber(ruler.major, PAPER_RULER.major),
    marginLeft: Number.isFinite(Number(ruler.marginLeft)) ? Number(ruler.marginLeft) : PAPER_RULER.marginLeft,
    marginRight: Number.isFinite(Number(ruler.marginRight)) ? Number(ruler.marginRight) : PAPER_RULER.marginRight,
    measure: typeof ruler.measure === 'string' && ruler.measure ? ruler.measure : null,
  };
}

function rulerTickList(geo) {
  const drawable = Math.max(0, geo.width - geo.marginLeft - geo.marginRight);
  const ticks = [];
  for (let value = 0; value <= drawable; value += geo.step) {
    const label = Math.round(value);
    ticks.push({ value: label, x: geo.marginLeft + label, major: label % geo.major === 0 });
  }
  return ticks;
}

function calibratedRuler(geo) {
  const { width, step, major } = geo;
  const { height: H, baseY } = PAPER_RULER;
  const ticks = rulerTickList(geo).map(tick => {
    const top = tick.major ? baseY - 13 : baseY - 8;
    let markup = '<line class="ruler-tick' + (tick.major ? ' major' : '')
      + '" x1="' + tick.x + '" y1="' + top + '" x2="' + tick.x + '" y2="' + baseY
      + '" stroke="#926e31" stroke-width="1"/>';
    if (tick.major) {
      markup += '<text class="ruler-number" x="' + (tick.x + 1) + '" y="' + (top - 3) + '">'
        + tick.value + '</text>';
    }
    return markup;
  }).join('');
  const nominal = geo.measure && measures[geo.measure]
    ? measures[geo.measure].label + ' · 设定版宽 ' + measures[geo.measure].width + ' CSS px'
    : '版宽设定未随本样本记录';
  return [
    '<div class="paper-ruler-scroll">',
    '<svg class="paper-ruler" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + width + ' ' + H
      + '" width="' + width + '" height="' + H + '" role="img"',
    ' aria-label="独立校准尺：本次采样实际宽度 ' + width + ' CSS 像素，刻度步长 ' + step
      + ' CSS 像素，主刻度每 ' + major + ' CSS 像素">',
    '<rect x="0" y="0" width="' + width + '" height="' + H + '" fill="#f4e8cc"/>',
    '<line class="ruler-base" x1="0" y1="' + baseY + '" x2="' + width + '" y2="' + baseY
      + '" stroke="#b28b4c" stroke-width="2"/>',
    ticks,
    '<text class="ruler-caption" x="' + (width - 8) + '" y="17" text-anchor="end">' + width + ' CSS px</text>',
    '<line x1="0" y1="68" x2="' + width + '" y2="68" stroke="#745527" stroke-width="1"/>',
    '<line x1="0" y1="64" x2="0" y2="72" stroke="#745527" stroke-width="1"/>',
    '<line x1="' + width + '" y1="64" x2="' + width + '" y2="72" stroke="#745527" stroke-width="1"/>',
    '<text x="' + (width / 2) + '" y="83" text-anchor="middle" font-size="11" fill="#745527"'
      + ' font-family="Georgia, serif">本次采样实际宽度 ' + width + ' CSS px</text>',
    '</svg></div>',
    '<p class="paper-ruler-facts">刻度步长 ' + step + ' CSS px · 主刻度每 ' + major
      + ' CSS px · ' + escape(nominal) + '</p>',
    '<p class="paper-ruler-note">这是纸面核样自带的独立标尺，刻度间距、零刻线偏移与读页校准尺一致；'
      + '复验时可把本尺与本次采样的屏幕校准尺按主刻度数字逐格对照。</p>',
  ].join('');
}

function blankRuler() {
  return [
    '<div class="paper-ruler-blank" data-ruler="blank" role="img"',
    ' aria-label="未完成校准，标尺留空"><span>标尺留空</span></div>',
    '<p class="paper-ruler-note">本次取样未完成校准：取样时读页的校准尺没有打开，或尚未量出当前版宽。'
      + '纸面不生成刻度标尺，此处明确留空；请在打开校准尺并见到实测宽度后重新取样。</p>',
  ].join('');
}

function rulerSection(proof) {
  const geo = rulerGeometry(proof?.ruler);
  if (geo) {
    return '<section class="paper-ruler-section" data-ruler-status="calibrated"'
      + ' data-ruler-width="' + geo.width + '" data-ruler-step="' + geo.step + '">'
      + '<h2>校准尺对照</h2>' + calibratedRuler(geo) + '</section>';
  }
  return '<section class="paper-ruler-section" data-ruler-status="uncalibrated">'
    + '<h2>校准尺对照</h2>' + blankRuler() + '</section>';
}

function proofContents(proof) {
  if (!proof) return '<p>没有可打印的画面样本。</p>';
  const edition = readEdition(proof.edition);
  const target = edition.sections.find(section => section.key === proof.section);
  const notes = Array.isArray(proof.notes) ? proof.notes : [];
  const mark = proof.bookmark;
  return [
    '<section><h2>取样正文</h2><p>' + escape(target?.title) + ' · ' + escape(edition.label) + '</p>',
    '<blockquote>' + escape(proof.text) + '</blockquote>',
    '<p>样张宽度 ' + escape(proof.viewport[0]) + ' CSS px · ' + escape(proof.measure) + '</p></section>',
    rulerSection(proof),
    '<section><h2>位置与批注</h2>',
    mark ? '<p>位置记号的引用句：' + escape(mark.quote) + '</p>' : '<p>未附位置记号。</p>',
    formatList(notes, note => escape(note.text) + ' <small>（' + escape(note.quoted) + '）</small>'),
    '</section><section><h2>图版</h2>' + picture(proof.plate) + '</section>',
  ].join('');
}

export function proofHtml(record) {
  return [
    '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>纸面核样 · ' + escape(record.title) + '</title>',
    '<style>body{max-width:730px;margin:40px auto;padding:18px;color:#283b33;font:16px/1.6 Georgia,serif}h1{font-size:34px}',
    'section{border-top:1px solid #afbdad;margin:20px 0;padding:10px 0}img{display:block;max-width:100%;height:auto}',
    'blockquote{background:#edf2e9;padding:18px;margin:12px 0}small{color:#515e56}',
    '.paper-ruler-scroll{overflow-x:auto;padding:2px 0 6px}',
    '.paper-ruler{display:block;max-width:100%;height:auto;border-radius:3px}',
    '.paper-ruler .ruler-number{font:10px Georgia,serif;fill:#745527}',
    '.paper-ruler .ruler-caption{font:11px Georgia,serif;fill:#745527}',
    '.paper-ruler-facts{margin:8px 0 4px;font-size:13px;color:#515e56}',
    '.paper-ruler-note{margin:4px 0 0;font-size:12px;line-height:1.6;color:#515e56}',
    '.paper-ruler-blank{height:56px;border:1px dashed #9aa79a;border-radius:4px;background:#f3f5ef;display:flex;align-items:center;justify-content:center}',
    '.paper-ruler-blank span{color:#7a877c;font:13px Georgia,"Microsoft YaHei",serif;letter-spacing:.35em;text-indent:.35em}',
    '@media print{section{break-inside:avoid}.paper-ruler-scroll{overflow:visible}.paper-ruler{max-width:none}}',
    '</style>',
    '<body><h1>纸面核样</h1><p>' + escape(record.title) + ' · ' + escape(record.imprint) + '</p>',
    proofContents(record.proof),
    '<footer>交接编号 ' + escape(record.id) + '</footer></body></html>',
  ].join('\n');
}

export function download(name, mime, body) {
  const blob = new Blob([body], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadPaper(record) {
  return download('proof-' + record.id.slice(0, 8) + '.html', 'text/html;charset=utf-8', proofHtml(record));
}

export function downloadBundle(record) {
  return download('journey-' + record.id.slice(0, 8) + '.json', 'application/json;charset=utf-8', JSON.stringify(record, null, 2));
}
