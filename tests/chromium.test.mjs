import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startServer } from '../server/http.mjs';
import { launch } from './cdp.mjs';
import { proofHtml } from '../evidence/paper.mjs';

test('run a sample, load distinct optional chunks, traverse a local entry and review its saved proof', { timeout: 35000 }, async () => {
  const server = await startServer({ port: 0 });
  let browser;
  try {
    browser = await launch();
    const session = await browser.context();
    const page = await session.page();
    await page.go(server.origin);
    await page.ready();
    assert.equal(await page.text('h1'), '排版往返实验台');
    assert.deepEqual(await page.js('performance.getEntriesByType("resource").filter(e=>e.name.includes("/chunks/")).map(e=>e.name)'), []);
    await page.click('#begin-run');
    await page.click('#toggle-ruler');
    await page.wait('document.querySelector(".ruler")?.dataset.measuredWidth', 'calibrated ruler');
    await page.click('#load-plate');
    await page.wait('document.querySelector("#plate-holder img")?.naturalWidth === 920', 'decoded plate');
    await page.wait('performance.getEntriesByType("resource").filter(e=>e.name.includes("/chunks/")).length === 2');
    await page.click('[data-jump="sounding"]');
    await page.click('#mark-place');
    await page.click('[data-jump="register"]');
    await page.click('#return-place');
    await page.wait('document.querySelector("#frame-status").textContent.includes("100%")', 'settled selected sentence');
    await page.click('#capture-frame');
    assert.match(await page.text('#desk-message'), /已保存取样/);
    await page.click('#finish-run');

    const original = await page.js('JSON.parse(localStorage.getItem("tlp:records")).at(-1)');
    assert.equal(original.proof.sentence, 'drift');
    assert.equal(original.proof.plate.plate, 'fog');

    await page.click('a[href="/archive"]');
    await page.wait('location.pathname === "/archive" && document.querySelector("#return-reader")', 'local detour');
    await page.click('#return-reader');
    await page.ready();
    await page.wait('document.querySelector("#return-banner").textContent.includes("资料室")', 'native pageshow captured return');
    const events = await page.js('Array.from(document.querySelectorAll("#timeline-list details pre"), pre => JSON.parse(pre.textContent))');
    assert.ok(events.some(event => event.kind === 'pageshow' && event.trusted && typeof event.detail.persisted === 'boolean'));

    const other = await session.page();
    await other.go(server.origin + '/review?record=' + original.id);
    await other.wait('document.querySelector("#review-output")?.dataset.recordId');
    assert.equal(await other.text('#review-verdict'), '可交接');
    assert.match(browser.version.product, /(Chrome|Edge)\//);
    await session.close();
  } finally {
    await browser?.close();
    await server.close();
  }
});

test('switch active Chromium tabs and collect the native hidden and visible states', { timeout: 35000 }, async () => {
  const server = await startServer({ port: 0 });
  let browser;
  try {
    browser = await launch();
    const session = await browser.context();
    const reader = await session.page();
    const other = await session.page();
    await reader.go(server.origin);
    await other.go(server.origin + '/reference');
    await reader.activate();
    await reader.ready();
    await reader.wait('document.visibilityState === "visible"');
    await reader.click('#begin-run');
    await other.activate();
    await reader.wait('document.visibilityState === "hidden"');
    await reader.activate();
    await reader.wait('document.visibilityState === "visible"');
    await reader.wait('document.querySelector("#visibility-count").textContent.includes("离开 1 次 · 回到 1 次")');
    const events = await reader.js('Array.from(document.querySelectorAll("#timeline-list details pre"), el=>JSON.parse(el.textContent))');
    assert.ok(events.some(row => row.kind === 'visibilitychange' && row.state === 'hidden' && row.trusted));
    assert.ok(events.some(row => row.kind === 'visibilitychange' && row.state === 'visible' && row.trusted));
    await session.close();
  } finally {
    await browser?.close();
    await server.close();
  }
});

test('enabled ruler restores after rebuilt stock round trips and the paper proof carries its scale', { timeout: 45000 }, async () => {
  const server = await startServer({ port: 0 });
  let browser;
  try {
    // 关闭往返缓存，确保返回读页是重建文档而不是 bfcache 恢复。
    browser = await launch({ bfcache: false });
    const session = await browser.context();
    const page = await session.page();
    await page.go(server.origin);
    await page.ready();
    assert.deepEqual(
      await page.js('performance.getEntriesByType("resource").filter(e=>e.name.includes("/chunks/ruler.mjs")).map(e=>e.name)'),
      []);

    await page.click('#toggle-ruler');
    await page.wait('document.querySelector(".ruler")?.dataset.measuredWidth === "660"', 'wide ruler drawn');
    assert.equal(await page.js('document.querySelectorAll(".ruler").length'), 1);
    await page.value('#measure-option', 'narrow');
    await page.wait('document.querySelector(".ruler")?.dataset.measuredWidth === "438"', 'narrow ruler drawn');

    await page.click('a[href="/stock"]');
    await page.wait('location.pathname === "/stock" && document.querySelector("#return-reader")', 'stock page');
    await page.click('#return-reader');
    await page.ready();
    await page.wait('document.querySelectorAll(".ruler").length === 1 && document.querySelector(".ruler")?.dataset.measuredWidth === "438"',
      'ruler restored on rebuilt reader at narrow width');
    assert.equal(await page.js('document.querySelector("#toggle-ruler").getAttribute("aria-pressed")'), 'true');

    // 再快速往返一次：重建后仍只有一把按当前窄版量出的尺。
    await page.click('a[href="/stock"]');
    await page.wait('location.pathname === "/stock"', 'stock page again');
    await page.click('#return-reader');
    await page.ready();
    await page.wait('document.querySelectorAll(".ruler").length === 1 && document.querySelector(".ruler")?.dataset.measuredWidth === "438"',
      'single current ruler after rapid round trip');

    await page.click('#begin-run');
    await page.click('[data-jump="sounding"]');
    await page.click('#mark-place');
    await page.click('[data-jump="register"]');
    await page.click('#return-place');
    await page.wait('document.querySelector("#frame-status").textContent.includes("100%")', 'settled selected sentence', 15000);
    await page.click('#capture-frame');
    assert.match(await page.text('#desk-message'), /已保存取样/);
    await page.click('#finish-run');

    const record = await page.js('JSON.parse(localStorage.getItem("tlp:records")).at(-1)');
    assert.equal(record.proof.sentence, 'drift');
    assert.equal(record.proof.ruler?.width, 438);
    assert.equal(record.proof.ruler?.step, 40);
    assert.equal(record.proof.ruler?.measure, 'narrow');
    const html = proofHtml(record);
    assert.match(html, /data-ruler-status="calibrated"/);
    assert.match(html, /data-ruler-width="438"/);
    assert.match(html, /<svg class="paper-ruler"/);
    assert.match(html, />400<\/text>/);
    await session.close();
  } finally {
    await browser?.close();
    await server.close();
  }
});

test('a capture without the ruler keeps the paper ruler section explicitly blank', { timeout: 35000 }, async () => {
  const server = await startServer({ port: 0 });
  let browser;
  try {
    browser = await launch();
    const session = await browser.context();
    const page = await session.page();
    await page.go(server.origin);
    await page.ready();
    await page.click('#begin-run');
    await page.click('[data-jump="sounding"]');
    await page.click('#mark-place');
    await page.click('[data-jump="register"]');
    await page.click('#return-place');
    await page.wait('document.querySelector("#frame-status").textContent.includes("100%")', 'settled frame', 15000);
    await page.click('#capture-frame');
    assert.match(await page.text('#desk-message'), /已保存取样/);
    await page.click('#finish-run');
    const record = await page.js('JSON.parse(localStorage.getItem("tlp:records")).at(-1)');
    assert.equal(record.proof.ruler, null);
    const html = proofHtml(record);
    assert.match(html, /data-ruler-status="uncalibrated"/);
    assert.match(html, /未完成校准/);
    assert.match(html, /标尺留空/);
    assert.doesNotMatch(html, /<svg class="paper-ruler"/);
    await session.close();
  } finally {
    await browser?.close();
    await server.close();
  }
});

