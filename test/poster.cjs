'use strict';

// Run with Playwright and an installed Chromium browser. An optional directory
// argument saves full-size PNGs for visual inspection without running the UI.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');

const ny = 'America/New_York';
const sample = { zones: [ny, 'Europe/London', 'Asia/Shanghai'], date: '2027-03-08',
  time: '09:00', duration: 45, weeks: 5, fold: 'earlier' };
const repeated = { date: '2024-11-03', time: '01:30', weeks: 1, duration: 60 };
const across = ['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Asia/Kathmandu', 'UTC'];
const many = [...across, 'America/Argentina/ComodRivadavia', 'Australia/Lord_Howe', 'Pacific/Chatham', ny];
const examples = [
  ['march', {}, ['14:00 → 14:45', '13:00 → 13:45', '21:00 → 21:45', 'UTC+01:00']],
  ['skipped', { date: '2024-03-03', time: '02:30', weeks: 3 }, ['2024-03-10', /gap|跳过/]],
  ['only-gap', { zones: [ny], date: '2024-03-10', time: '02:30', weeks: 1 }, [/gap|跳过/]],
  ['first-fold', repeated, [/fold|重复/, '01:30 → 01:30', 'UTC-04:00 → UTC-05:00']],
  ['second-fold', { ...repeated, fold: 'later' }, [/fold|重复/, '01:30 → 02:30', 'UTC-05:00']],
  ['spring', { zones: ['UTC', ny], date: '2024-03-10', time: '06:45', weeks: 1 },
    ['01:45 → 03:30', 'UTC-05:00 → UTC-04:00']],
  ['midnight', { zones: across, date: '2024-01-01', time: '00:15', duration: 60, weeks: 1 },
    ['2023-12-30 → 2023-12-31', 'UTC+05:45', '23:15 → 00:15']],
  ['solo', { zones: ['Australia/Lord_Howe'], date: '2024-04-07', time: '01:45', weeks: 1 },
    ['UTC+11:00 → UTC+10:30', '01:45 → 02:00']],
  ['large', { zones: many, date: '2099-12-31', weeks: 12, duration: 480, time: '23:59' },
    ['2099-12-31 → 2100-01-01', '2100-03-18', '23:59 → 07:59']],
  ['missing-day', { zones: ['Pacific/Apia', 'UTC'], date: '2011-12-23', weeks: 3 },
    ['2011-12-30', /gap|跳过/, 'UTC-10:00', 'UTC+14:00']],
  ['short', { zones: ['America/Argentina/ComodRivadavia'], date: '2000-02-29', weeks: 1, duration: 1 },
    ['09:00 → 09:01']],
  ...[5, 6, 7].map(n => ['group-' + n, { zones: many.slice(0, n), weeks: 2 }, ['UTC+05:45']])
];

async function run() {
  const out = process.argv[2];
  if (out) fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL, headless: true });
  try {
    const context = await browser.newContext({ offline: true, locale: 'en-US', timezoneId: 'Pacific/Honolulu' });
    const page = await context.newPage();
    const failures = [];
    page.on('request', r => failures.push(r.url()));
    page.on('pageerror', e => failures.push(e.message));
    await page.setContent('<!doctype html><title>Private marker</title><input value="Private marker">');
    for (const file of ['engine.js', 'web/poster.js']) {
      await page.addScriptTag({ path: path.resolve(__dirname, '..', file) });
    }
    const counts = [];
    for (const [name, config, expected] of examples) {
      for (const lang of ['en', 'zh']) {
        const result = await page.evaluate(async ({ options, lang, save }) => {
          const rows = DriftEngine.plan(options);
          rows[0].title = 'Private marker';
          rows[0].attendees = ['Private marker'];
          const input = JSON.stringify(rows);
          const labels = [], boxes = [], problems = [];
          const proto = CanvasRenderingContext2D.prototype;
          const draw = proto.fillText;
          proto.fillText = function (value, x, y, max) {
            labels.push(value);
            const m = this.measureText(value);
            const l = x - m.actualBoundingBoxLeft, r = x + m.actualBoundingBoxRight;
            const t = y - m.actualBoundingBoxAscent, b = y + m.actualBoundingBoxDescent;
            if (m.width > max + 1 || l < 0 || r > this.canvas.width || t < 0 || b > this.canvas.height) {
              problems.push(['clipped', value, m.width, max]);
            }
            for (const box of boxes) {
              if (l < box.r && r > box.l && t < box.b && b > box.t) problems.push(['overlap', value, box.value]);
            }
            boxes.push({ value, l, r, t, b });
            return draw.call(this, value, x, y, max);
          };
          let canvas;
          try {
            canvas = DriftPoster.draw(rows, options.zones, lang);
          } finally {
            proto.fillText = draw;
          }
          if (!(canvas instanceof HTMLCanvasElement) || JSON.stringify(rows) !== input) throw Error('Invalid draw contract');
          if (labels.join(' ').includes('Private marker')) throw Error('Unexpected personal field');
          for (const row of rows) {
            if (!labels.includes(row.date)) throw Error('Host date omitted');
            for (const local of row.locals) {
              if (!labels.includes(local.time + ' → ' + local.endTime)) throw Error('Missing local interval');
            }
          }
          const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
          if (!(png instanceof Blob) || png.type !== 'image/png') throw Error('PNG encoding failed');
          const image = await createImageBitmap(png);
          if (image.width !== canvas.width || image.height !== canvas.height) throw Error('Incorrect dimensions');
          image.close();
          const data = save ? await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result.split(',')[1]);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(png);
          }) : null;
          return { labels, problems, width: canvas.width, height: canvas.height, bytes: png.size, data };
        }, { options: { ...sample, ...config }, lang, save: Boolean(out) });
        const { labels, problems, width, height, bytes, data } = result;
        const id = name + '-' + lang;
        assert.deepEqual(problems, [], id + ' label positions ' + JSON.stringify(problems));
        for (const check of [...expected, ...(config.zones || sample.zones)]) {
          assert.ok(labels.some(t => typeof check === 'string' ? t === check : check.test(t)), id + ' missing ' + check);
        }
        if (name === 'only-gap') assert.ok(!labels.some(t => /min|分钟|NaN|null|undefined|\d\d:\d\d/.test(t)));
        else assert.ok(labels.some(t => t.includes((config.duration || sample.duration) + (lang === 'zh' ? ' 分钟' : ' min'))));
        assert.ok(bytes > 10000 && width >= 1000 && width * height < 16000000);
        if (out) {
          const file = Buffer.from(data, 'base64');
          assert.equal(file.length, bytes);
          fs.writeFileSync(path.join(out, id + '.png'), file);
        }
        counts.push({ id, width, height, bytes });
      }
    }
    const invalid = await page.evaluate(options => {
      const rows = DriftEngine.plan(options);
      const bad = [() => DriftPoster.draw([], options.zones),
        () => DriftPoster.draw(rows, options.zones.slice().reverse()),
        () => DriftPoster.draw(rows, ['not a zone']),
        () => DriftPoster.draw([{ ...rows[0], end: rows[0].start }], options.zones)];
      return bad.map(call => {
        try { call(); } catch (e) { return e instanceof RangeError; }
        return false;
      });
    }, sample);
    assert.deepEqual(invalid, [true, true, true, true]);
    assert.deepEqual(failures, []);
    if (out) fs.writeFileSync(path.join(out, 'posters.json'), JSON.stringify(counts, null, 2) + '\n');
    console.log(counts.length, 'offline PNGs from 1–8 zones, 1–12 weeks, no text overlap or external requests.');
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
