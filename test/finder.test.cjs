'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { find } = require('../finder.js');
const ny = 'America/New_York';
const base = Object.freeze({
  date: '2027-03-08', time: '09:00', zones: Object.freeze([ny, 'Europe/London', 'Asia/Shanghai']),
  weeks: 5, duration: 45, fold: 'earlier'
});
const one = { ...base, zones: ['UTC'], weeks: 1 };
const at = (rows, time) => rows.find(row => row.time === time);
const fit = time => ({ time, worst: 0, total: 0, affected: 0, matches: true });

test('a wider window makes the New York, London and Shanghai series possible', () => {
  const rows = find(base);
  assert.equal(rows.length, 48);
  assert.equal(new Set(rows.map(row => row.time)).size, 48);
  assert.equal(rows.some(row => row.matches), false);
  assert.deepEqual(rows[0], { time: '09:00', worst: 45, total: 225, affected: 5, matches: false });
  assert.deepEqual(rows, find({ ...base, open: 480, close: 1200 }));
  const wider = find({ ...base, open: 420, close: 1260 });
  assert.deepEqual(wider.filter(row => row.matches), [fit('07:00')]);
  // Only the first week ends after 21:00 in Shanghai.
  assert.deepEqual(wider[1], { time: '07:30', worst: 15, total: 15, affected: 1, matches: false });
  assert.deepEqual(wider[2], { time: '06:30', worst: 30, total: 150, affected: 5, matches: false });
});

test('minimize the worst individual meeting before the sum, then prefer the original time', () => {
  const rows = find({ ...one, date: '2024-01-15', zones: ['UTC', 'Europe/London', 'Asia/Shanghai'],
    time: '08:00', duration: 120, open: 480, close: 960 });
  // At 07:00 each attendee misses one hour. At 08:00 one person misses both.
  assert.deepEqual(rows[0], { time: '07:00', worst: 60, total: 180, affected: 3, matches: false });
  assert.deepEqual(at(rows, '08:00'), { time: '08:00', worst: 120, total: 120, affected: 1, matches: false });
  assert.deepEqual(rows.slice(1, 3).map(r => [r.time, r.worst, r.total]),
    [['07:30', 90, 150], ['06:30', 90, 210]]);
  assert.equal(rows[3].time, '08:00');
});

test('break equal distances by earlier host time without wrapping across the date boundary', () => {
  const rows = find({ ...one, time: '09:15', open: 0, close: 1440, duration: 480 });
  assert.deepEqual(rows.slice(0, 4), ['09:00', '09:30', '08:30', '10:00'].map(fit));
  assert.ok(rows.every(r => r.matches));
  assert.equal(rows.at(-1).time, '23:30');
  const late = find({ ...one, time: '23:59', open: 0, close: 1440 });
  assert.deepEqual(late.slice(0, 2), [fit('23:30'), fit('23:00')]);
  assert.equal(late.at(-1).time, '00:00');
});

test('closing exactly on time fits, and one extra minute counts once per meeting', () => {
  const rows = find({ ...one, weeks: 2, duration: 30 });
  assert.deepEqual(at(rows, '08:00'), fit('08:00'));
  assert.deepEqual(at(rows, '19:30'), fit('19:30'));
  assert.deepEqual(at(rows, '20:00'), { time: '20:00', worst: 30, total: 60, affected: 2, matches: false });
  const narrow = find({ ...one, weeks: 2, open: 481, close: 510, duration: 30 });
  assert.deepEqual(at(narrow, '08:00'), { time: '08:00', worst: 1, total: 2, affected: 2, matches: false });
});

test('one midnight crossing can overlap two daily windows', () => {
  const rows = find({ ...one, duration: 60, open: 10, close: 1430 });
  assert.deepEqual(at(rows, '23:30'), { time: '23:30', worst: 20, total: 20, affected: 1, matches: false });
  const nepal = find({ ...one, zones: ['UTC', 'Asia/Kathmandu'], duration: 30 });
  assert.deepEqual(at(nepal, '14:00'), { time: '14:00', worst: 15, total: 15, affected: 1, matches: false });
});

test('a gap in any week removes that clock time even if the original plan lands in the gap', () => {
  const rows = find({ ...one, date: '2024-03-03', zones: [ny], weeks: 3, time: '02:15', open: 0, close: 1440 });
  assert.equal(rows.length, 46);
  assert.equal(at(rows, '02:00'), undefined);
  assert.equal(at(rows, '02:30'), undefined);
  assert.deepEqual(rows[0], fit('01:30'));
  const skipped = find({ ...one, date: '2011-12-23', zones: ['Pacific/Apia'], weeks: 2 });
  assert.deepEqual(skipped, []);
});

test('spring forward charges only elapsed minutes and a guest transition cannot remove a host slot', () => {
  const rows = find({ ...one, date: '2024-03-10', zones: [ny], duration: 60, open: 90, close: 180 });
  assert.deepEqual(at(rows, '01:30'), { time: '01:30', worst: 30, total: 30, affected: 1, matches: false });
  const guest = find({ ...one, date: '2024-03-10', zones: ['UTC', ny], duration: 60, open: 90, close: 180 });
  assert.equal(guest.length, 48);
  assert.deepEqual(at(guest, '06:30'), { time: '06:30', worst: 60, total: 90, affected: 2, matches: false });
});

test('the selected fold changes which repeated minutes fall outside the window', () => {
  const spec = { ...one, date: '2024-11-03', zones: [ny], duration: 60, open: 90, close: 150 };
  const early = find(spec);
  const late = find({ ...spec, fold: 'later' });
  assert.equal(early.length, 48);
  assert.equal(late.length, 48);
  assert.deepEqual(at(early, '01:30'), { time: '01:30', worst: 30, total: 30, affected: 1, matches: false });
  assert.deepEqual(at(late, '01:30'), fit('01:30'));
});

test('half-hour shifts and a full skipped local date are handled in elapsed minutes', () => {
  const rows = find({ ...one, date: '2024-10-06', zones: ['Australia/Lord_Howe'],
    duration: 60, open: 90, close: 150 });
  assert.equal(rows.length, 47);
  assert.equal(at(rows, '02:00'), undefined);
  assert.deepEqual(at(rows, '01:30'), { time: '01:30', worst: 30, total: 30, affected: 1, matches: false });
  const apia = find({ ...one, date: '2011-12-29', zones: ['Pacific/Apia'], duration: 60, open: 0, close: 30 });
  assert.deepEqual(at(apia, '23:30'), { time: '23:30', worst: 30, total: 30, affected: 1, matches: false });
});

test('reject invalid windows and invalid meeting inputs even if the time would be replaced', () => {
  for (const [open, close] of [[-1, 1440], [10, 10], [800, 700], [0, 1441], [0.5, 90], [0, 1.1], [NaN, 1], [1, Infinity]]) {
    assert.throws(() => find({ ...one, open, close }), RangeError);
  }
  for (const args of [{ open: '480' }, { close: null }, { open: true }]) {
    assert.throws(() => find({ ...one, ...args }), TypeError);
  }
  for (const args of [{ time: '24:00' }, { weeks: 13 }, { zones: ['UTC', 'UTC'] }, { fold: 'pick' }]) {
    assert.throws(() => find({ ...one, ...args }), RangeError);
  }
  assert.throws(() => find(null), TypeError);
});

test('plain browser scripts and CommonJS expose the same ranked results', () => {
  const context = vm.createContext({});
  for (const path of ['../engine.js', '../finder.js']) {
    vm.runInContext(fs.readFileSync(require.resolve(path), 'utf8'), context);
  }
  assert.deepEqual(Object.keys(context.DriftFinder), ['find']);
  assert.deepEqual(JSON.parse(JSON.stringify(context.DriftFinder.find(base))), find(base));
});
