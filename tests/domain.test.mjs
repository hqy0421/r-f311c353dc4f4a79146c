import assert from 'node:assert/strict';
import { test } from 'node:test';
import { settings, findSentence, defaultSentence } from '../edition/catalog.mjs';
import { Notes } from '../edition/notes.mjs';
import { collectCosts, classifyBuild } from '../experiments/resources.mjs';
import { checkDelivery, checkCapture, checkRead } from '../experiments/budgets.mjs';
import { compareRecords } from '../evidence/compare.mjs';
import { assessRecord, createRecord, parseRecord, buildCapture } from '../evidence/bundle.mjs';
import { proofHtml } from '../evidence/paper.mjs';
import { rulerTickValues, RULER_SCALE } from '../chunks/ruler.mjs';
import { ReaderStore } from '../recovery/storage.mjs';
import { makePlate, plateType } from '../server/specimens.mjs';

test('catalog changes the sentence instance without changing its reading identifier', () => {
  assert.deepEqual(settings({ edition: 'absent', measure: 'narrow' }), {
    edition: 'morning', measure: 'narrow', profile: 'quick',
  });
  const original = findSentence('morning', 'mark');
  const revision = findSentence('revised', 'mark');
  assert.equal(original.section, 'sounding');
  assert.equal(defaultSentence('revised', original.section).id, 'drift');
  assert.notEqual(original.text, revision.text);
});

test('annotation insertion and resolution preserve its source quotation', () => {
  let saved;
  const book = new Notes(null, notes => { saved = structuredClone(notes); });
  const result = book.add({
    edition: 'revised', sentence: 'mark', kind: 'line', text: ' 调全宽 ', time: 1000,
  });
  assert.equal(saved[0].text, '调全宽');
  assert.equal(result.item.quoted, findSentence('revised', 'mark').text);
  assert.equal(book.forEdition('morning').length, 0);
  assert.equal(book.resolve(result.item.id, true), true);
  assert.equal(saved[0].resolved, true);
  assert.equal(book.add({ edition: 'revised', sentence: 'mark', kind: 'line', text: ' ' }).error, '请填写一条不超过 240 字的批注。');
});

test('separates transfer of the optional module from image transfer and checks delivery limits', () => {
  const rows = [
    { path: '/chunks/plate.mjs', asset: 'module', end: 101, transfer: 500, ms: 40 },
    { path: '/plates/fog.svg', asset: 'plate', end: 1701, transfer: 700, ms: 1600 },
    { path: '/plates/tide.svg', asset: 'plate', end: 30, transfer: 800, ms: 10 },
  ];
  const cost = collectCosts(rows, 100);
  assert.deepEqual([cost.entries.length, cost.moduleBytes, cost.plateBytes], [2, 500, 700]);
  assert.equal(checkDelivery(cost).pass, false);
  assert.deepEqual(classifyBuild({
    'chunks/plate.mjs': { loading: 'on demand', bytes: 480, gzip: 195 },
    'chunks/ruler.mjs': { loading: 'on demand', bytes: 300, gzip: 140 },
  }, rows).map(item => item.requested), [true, false]);
});

function sampleRecord() {
  const run = {
    id: 'local-proof', name: '核样甲', startedAt: 3000, endedAt: 4000,
    condition: { edition: 'morning', measure: 'wide', profile: 'quick', viewport: [650, 500] },
    events: [{ kind: 'pageshow' }],
    capture: { area: 1, frames: 2, edition: 'morning', sentence: 'mark', section: 'sounding',
      text: '刻度 < 80', viewport: [650, 500], measure: 'wide', geometry: [0, 90, 500, 55], notes: [] },
  };
  return createRecord({ run, cost: collectCosts([], 0), options: { edition: 'morning' }, now: 4000 });
}

test('paper files preserve quotation text and review requires a usable sample', () => {
  const record = sampleRecord();
  assert.equal(assessRecord(record).pass, true);
  assert.match(proofHtml(record), /刻度 &lt; 80/);
  assert.equal(parseRecord(JSON.stringify(record)).record.id, 'local-proof');
  assert.equal(assessRecord({ ...record, proof: null }).pass, false);
  assert.equal(checkCapture({ area: 0.42, frames: 5 }).pass, false);
  assert.equal(checkRead({ startedAt: 0, events: [] }, 699).pass, false);
});

test('closed sample comparison associates conditions and geometry from each record', () => {
  const left = sampleRecord();
  const right = structuredClone(left);
  right.id = 'second';
  right.condition.measure = 'narrow';
  right.proof.geometry[1] = 115;
  right.time[1] += 100;
  const result = compareRecords(left, right);
  assert.deepEqual(result.different, ['版宽']);
  assert.equal(result.delta, 100);
  assert.equal(result.drift.offset, 25);
});

test('record retention and dedicated reader settings occupy distinct stores', () => {
  const make = () => {
    const contents = new Map();
    return { getItem: key => contents.get(key) ?? null, setItem: (key, val) => contents.set(key, val) };
  };
  const local = make();
  const one = new ReaderStore(make(), local);
  const two = new ReaderStore(make(), local);
  one.saveSession('settings', { edition: 'revised' });
  assert.equal(two.readSession('settings'), null);
  assert.equal(one.commit(sampleRecord()), true);
  assert.equal(two.latest().id, 'local-proof');
});

test('plate endpoints select only the three local test specimens', () => {
  assert.equal(plateType('/plates/dusk.svg'), 'dusk');
  assert.equal(plateType('/plates/future.svg'), null);
  assert.match(makePlate('dusk'), /viewBox="0 0 920 420"/);
  assert.notEqual(makePlate('dusk'), makePlate('tide'));
});

test('paper proof renders an independent scale ruler matching the captured width and ticks', () => {
  const ruler = {
    scale: 'css-px', step: 40, major: 80, marginLeft: 16, marginRight: 12,
    width: 438, surfaceWidth: 340, edition: 'morning', measure: 'narrow', at: 1,
  };
  const html = proofHtml({
    id: 'ruler-calibrated', title: '窄版尺样', imprint: '晨刊初校',
    proof: {
      edition: 'morning', measure: 'narrow', section: 'sounding',
      text: '适合检查窄版样张在折行时的读序。', viewport: [849, 591], ruler, notes: [],
    },
  });
  assert.match(html, /data-ruler-status="calibrated"/);
  assert.match(html, /data-ruler-width="438" data-ruler-step="40"/);
  assert.match(html, /<svg class="paper-ruler"[^>]*viewBox="0 0 438 88"/);
  assert.match(html, /438 CSS px/);
  assert.match(html, /本次采样实际宽度 438 CSS px/);
  assert.match(html, /窄版 · 设定版宽 438 CSS px/);
  const values = rulerTickValues(438);
  assert.deepEqual(values, [0, 40, 80, 120, 160, 200, 240, 280, 320, 360, 400]);
  for (const value of values) {
    const x = RULER_SCALE.marginLeft + value;
    assert.ok(html.includes('x1="' + x + '"'), 'missing tick at x=' + x);
    if (value % RULER_SCALE.major === 0) assert.ok(html.includes('>' + value + '</text>'), 'missing label ' + value);
  }
  assert.equal((html.match(/class="ruler-tick(?: major)?"/g) || []).length, values.length);
});

test('paper proof leaves the ruler explicitly blank when calibration is unfinished', () => {
  for (const ruler of [undefined, null, { width: 'not-a-width' }, { step: 40 }]) {
    const html = proofHtml({
      id: 'ruler-blank', title: '未校准样本', imprint: '晨刊初校',
      proof: {
        edition: 'morning', measure: 'wide', section: 'entrance',
        text: '没有打开校准尺就取样。', viewport: [849, 591], ruler, notes: [],
      },
    });
    assert.match(html, /data-ruler-status="uncalibrated"/);
    assert.match(html, /class="paper-ruler-blank" data-ruler="blank"/);
    assert.match(html, /未完成校准/);
    assert.match(html, /标尺留空/);
    assert.doesNotMatch(html, /<svg class="paper-ruler"/);
    assert.doesNotMatch(html, /ruler-tick/);
  }
});

test('capture packs the live ruler calibration and defaults to blank', () => {
  const frame = { at: 1, frames: 3, area: 1, viewport: [849, 591], geometry: [0, 90, 438, 55] };
  const options = { edition: 'morning', measure: 'narrow', profile: 'quick' };
  const calibrated = buildCapture({
    frame, options, selection: 'mark', notes: [], bookmark: null, plate: null,
    ruler: { width: 438, step: 40, major: 80, marginLeft: 16, marginRight: 12, measure: 'narrow' },
  });
  assert.equal(calibrated.ruler.width, 438);
  assert.equal(calibrated.measure, 'narrow');
  const plain = buildCapture({ frame, options, selection: 'mark', notes: [], bookmark: null, plate: null });
  assert.equal(plain.ruler, null);
});


