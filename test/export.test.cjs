'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { ics, csv, text } = require('../export.js');

// Handwritten instants, independent of the planner and the machine's local zone.
const zones = ['America/New_York', 'Asia/Kathmandu'];
const gap = { date: '2026-03-08', kind: 'gap', start: null, end: null, locals: [] };
const repeated = {
  date: '2026-11-01', kind: 'fold',
  start: Date.parse('2026-11-01T05:30:00Z'), end: Date.parse('2026-11-01T06:30:00Z'),
  locals: [
    { zone: zones[0], date: '2026-11-01', time: '01:30', offset: -240,
      endDate: '2026-11-01', endTime: '01:30', endOffset: -300 },
    { zone: zones[1], date: '2026-11-01', time: '11:15', offset: 345,
      endDate: '2026-11-01', endTime: '12:15', endOffset: 345 }
  ]
};
const nextWeek = {
  date: '2026-11-08', kind: 'normal',
  start: Date.parse('2026-11-08T06:30:00Z'), end: Date.parse('2026-11-08T07:30:00Z'),
  locals: [
    { zone: zones[0], date: '2026-11-08', time: '01:30', offset: -300,
      endDate: '2026-11-08', endTime: '02:30', endOffset: -300 },
    { zone: zones[1], date: '2026-11-08', time: '12:15', offset: 345,
      endDate: '2026-11-08', endTime: '13:15', endOffset: 345 }
  ]
};
const midnight = {
  date: '2026-12-31', kind: 'normal',
  start: Date.parse('2027-01-01T04:30:00Z'), end: Date.parse('2027-01-01T05:30:00Z'),
  locals: [
    { zone: zones[0], date: '2026-12-31', time: '23:30', offset: -300,
      endDate: '2027-01-01', endTime: '00:30', endOffset: -300 },
    { zone: zones[1], date: '2027-01-01', time: '10:15', offset: 345,
      endDate: '2027-01-01', endTime: '11:15', endOffset: 345 }
  ]
};
const fixed = { stamp: Date.parse('2026-01-02T03:04:05.999Z'), uidBase: 'fixture' };

function physicalLines(value) {
  assert.ok(value.endsWith('\r\n'));
  const lines = value.slice(0, -2).split('\r\n');
  for (const line of lines) {
    assert.doesNotMatch(line, /[\r\n]/);
    assert.ok(Buffer.byteLength(line) <= 75, line);
    assert.equal(Buffer.from(line).toString('utf8'), line);
  }
  return lines;
}

function logicalLines(value) {
  physicalLines(value);
  return value.replace(/\r\n[ \t]/g, '').slice(0, -2).split('\r\n');
}

test('a clock change moves the second UTC meeting, with two standalone events and no invitations', () => {
  const result = ics([repeated, nextWeek], fixed);
  const lines = logicalLines(result);
  assert.deepEqual(lines.slice(0, 2), ['BEGIN:VCALENDAR', 'VERSION:2.0']);
  assert.match(lines[2], /^PRODID:.+/);
  assert.deepEqual(lines.slice(3), [
    'BEGIN:VEVENT', 'UID:fixture-1', 'DTSTAMP:20260102T030405Z',
    'DTSTART:20261101T053000Z', 'DTEND:20261101T063000Z', 'SUMMARY:Weekly meeting', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:fixture-2', 'DTSTAMP:20260102T030405Z',
    'DTSTART:20261108T063000Z', 'DTEND:20261108T073000Z', 'SUMMARY:Weekly meeting', 'END:VEVENT',
    'END:VCALENDAR'
  ]);
  assert.equal(ics([repeated, nextWeek], fixed), result);
});

test('unfolding a long UTF-8 title preserves punctuation and prevents injected properties', () => {
  const title = '周会: 🕐，' + '例会🌐'.repeat(65) + ',;\\\r\nATTENDEE:fiction\nEND:VEVENT\r后续';
  const lines = logicalLines(ics([nextWeek], { ...fixed, title }));
  assert.deepEqual(lines.filter(s => s.startsWith('SUMMARY:')), [
    'SUMMARY:周会: 🕐，' + '例会🌐'.repeat(65) + '\\,\\;\\\\\\nATTENDEE:fiction\\nEND:VEVENT\\n后续'
  ]);
  assert.equal(lines.filter(s => s === 'END:VEVENT').length, 1);
  assert.ok(!lines.some(s => s.startsWith('ATTENDEE:')));
});

test('the first line may use 75 octets, continuation spaces count, and controls are normalized', () => {
  const title = 'x'.repeat(67) + '🙂' + 'a'.repeat(70) + '界\u0000\udc00';
  const lines = physicalLines(ics([repeated], { ...fixed, title, uidBase: 'a'.repeat(160) }));
  const i = lines.findIndex(s => s.startsWith('SUMMARY:'));
  assert.equal(lines[i], 'SUMMARY:' + 'x'.repeat(67));
  assert.equal(lines[i + 1], ' 🙂' + 'a'.repeat(70));
  assert.equal(lines[i + 2], ' 界��');
});

test('default UIDs are distinct within and across exports and carry no local identity', () => {
  const ids = [];
  for (let i = 0; i < 2; i++) {
    const result = ics([repeated, nextWeek]);
    for (const line of logicalLines(result)) if (line.startsWith('UID:')) ids.push(line.slice(4));
  }
  assert.equal(new Set(ids).size, 4);
  for (const id of ids) assert.match(id, /^[0-9a-f-]{32,36}$/);
});

test('empty and skipped meetings block a calendar, even among otherwise valid weeks', () => {
  for (const rows of [[], [gap], [nextWeek, gap, midnight]]) assert.throws(() => ics(rows), RangeError);
  for (const end of [NaN, null, repeated.start, repeated.start - 60000, repeated.start + 5]) {
    assert.throws(() => ics([{ ...repeated, end }], fixed), RangeError);
  }
  assert.throws(() => ics([repeated], { ...fixed, stamp: Infinity }), RangeError);
  for (const uidBase of ['id\r\nBEGIN:VALARM', 'name@example.test', 'user_id', 'x'.repeat(255), '']) {
    assert.throws(() => ics([repeated], { uidBase }), RangeError);
  }
});

test('CSV retains each zone in a gap, both offsets in a fold, and signed date differences', () => {
  const data = csv([gap, repeated, midnight], zones);
  const rows = data.split('\r\n');
  assert.equal(rows.pop(), '');
  assert.equal(rows.length, 7);
  for (const row of rows) assert.equal(row.split(',').length, 11);
  assert.equal(rows[1], '2026-03-08,gap,America/New_York,,,,,,,,');
  assert.equal(rows[2], '2026-03-08,gap,Asia/Kathmandu,,,,,,,,');
  assert.equal(rows[3], '2026-11-01,fold,America/New_York,2026-11-01,01:30,UTC-04:00,0,2026-11-01,01:30,UTC-05:00,0');
  assert.equal(rows[6], '2026-12-31,normal,Asia/Kathmandu,2027-01-01,10:15,UTC+05:45,1,2027-01-01,11:15,UTC+05:45,1');
  const reversed = { ...midnight, date: '2027-01-01', locals: [...midnight.locals].reverse() };
  assert.match(csv([reversed], [...zones].reverse()), /UTC-05:00,-1,2027-01-01,00:30,UTC-05:00,0/);
});

test('readable English and Chinese show skipped and repeated times and calendar boundaries', () => {
  const rows = [gap, repeated, midnight];
  const en = text(rows, zones);
  const zh = text(rows, zones, 'zh');
  assert.match(en, /Skipped time \(gap\)/);
  assert.match(en, /Repeated time \(fold\)/);
  assert.match(en, /Crosses midnight/);
  assert.match(en, /UTC\+05:45 \(1 day later\)/);
  assert.match(zh, /跳时/);
  assert.match(zh, /重复时刻/);
  assert.match(zh, /跨日/);
  assert.match(zh, /晚1天/);
  for (const result of [en, zh]) {
    assert.match(result, /01:30 UTC-04:00 → 2026-11-01 01:30 UTC-05:00/);
    assert.doesNotMatch(result, /null|undefined|NaN/);
  }
});

test('bad zone order, malformed cells and nonexistent dates fail before returning CSV', () => {
  assert.throws(() => csv([repeated], [...zones].reverse()), RangeError);
  assert.throws(() => csv([gap], ['=1+2']), RangeError);
  assert.throws(() => csv([{ ...gap, date: '2026-02-29' }], zones), RangeError);
  for (const invalid of [{ time: '=1' }, { endTime: '24:00' }, { offset: NaN }]) {
    const locals = [{ ...repeated.locals[0], ...invalid }, repeated.locals[1]];
    assert.throws(() => csv([{ ...repeated, locals }], zones), RangeError);
  }
});

test('browser global works in isolation, including the getRandomValues fallback', () => {
  const context = { crypto: { getRandomValues: a => a.fill(23) } };
  vm.runInNewContext(fs.readFileSync(require.resolve('../export.js'), 'utf8'), context);
  const browser = context.DriftExport;
  assert.equal(browser.csv([gap], zones), csv([gap], zones));
  assert.equal(browser.text([midnight], zones, 'zh'), text([midnight], zones, 'zh'));
  assert.equal(browser.ics([repeated], fixed), ics([repeated], fixed));
  assert.ok(browser.ics([nextWeek]).includes('UID:' + '17'.repeat(16) + '\r\n'));
});
