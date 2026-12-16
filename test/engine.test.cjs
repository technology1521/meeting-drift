'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { plan, resolve, local } = require('../engine.js');
const ny = 'America/New_York';
const london = 'Europe/London';
const shanghai = 'Asia/Shanghai';
const lordHowe = 'Australia/Lord_Howe';
const options = Object.freeze({
  date: '2027-03-08', time: '09:00', zones: Object.freeze([ny, london, shanghai]),
  weeks: 5, duration: 45, fold: 'earlier'
});
const minute = 60000;
const iso = ms => new Date(ms).toISOString();

test('the host stays at 09:00 through the two weeks when only New York has switched', () => {
  const meetings = plan(options);
  assert.deepEqual(meetings.map(m => m.date),
    ['2027-03-08', '2027-03-15', '2027-03-22', '2027-03-29', '2027-04-05']);
  assert.deepEqual(meetings.map(m => iso(m.start)), [
    '2027-03-08T14:00:00.000Z', '2027-03-15T13:00:00.000Z', '2027-03-22T13:00:00.000Z',
    '2027-03-29T13:00:00.000Z', '2027-04-05T13:00:00.000Z'
  ]);
  assert.deepEqual(meetings.map(m => m.locals.map(l => l.time)), [
    ['09:00', '14:00', '22:00'],
    ['09:00', '13:00', '21:00'],
    ['09:00', '13:00', '21:00'],
    ['09:00', '14:00', '21:00'],
    ['09:00', '14:00', '21:00']
  ]);
  for (const entry of meetings) {
    assert.equal(entry.kind, 'normal');
    assert.deepEqual(entry.locals.map(l => l.zone), options.zones);
    assert.equal(entry.end - entry.start, 45 * minute);
  }
  assert.deepEqual(meetings[3].locals[1], {
    zone: london, date: '2027-03-29', time: '14:00', offset: 60,
    endDate: '2027-03-29', endTime: '14:45', endOffset: 60
  });
});

test('a spring gap creates one empty week and leaves the next host appointment intact', () => {
  for (const fold of ['earlier', 'later']) {
    const meetings = plan({ ...options, date: '2024-03-03', time: '02:30', weeks: 3, fold });
    assert.deepEqual(meetings[1], { date: '2024-03-10', kind: 'gap', start: null, end: null, locals: [] });
    assert.equal(iso(meetings[0].start), '2024-03-03T07:30:00.000Z');
    assert.equal(iso(meetings[2].start), '2024-03-17T06:30:00.000Z');
  }
  assert.deepEqual(resolve('2024-03-10', '02:00', ny), []);
  assert.deepEqual(resolve('2024-03-10', '02:59', ny), []);
  assert.deepEqual(resolve('2024-03-10', '03:00', ny), [Date.UTC(2024, 2, 10, 7)]);
});

test('earlier and later select different instants on the same fall clock face', () => {
  const config = { ...options, date: '2024-11-03', time: '01:30', weeks: 1 };
  const choices = [Date.UTC(2024, 10, 3, 5, 30), Date.UTC(2024, 10, 3, 6, 30)];
  assert.deepEqual(resolve(config.date, config.time, ny), choices);
  const [first] = plan(config);
  const [second] = plan({ ...config, fold: 'later' });
  assert.deepEqual([first.kind, second.kind], ['fold', 'fold']);
  assert.deepEqual([first.start, second.start], choices);
  assert.deepEqual(first.locals[0], {
    zone: ny, date: '2024-11-03', time: '01:30', offset: -240,
    endDate: '2024-11-03', endTime: '01:15', endOffset: -300
  });
  assert.equal(second.locals[0].offset, -300);
  assert.equal(second.locals[0].endTime, '02:15');
  assert.equal(first.end - first.start, 45 * minute);
});

test('a guest crossing a spring transition keeps the full elapsed duration', () => {
  const [entry] = plan({ ...options, zones: ['UTC', ny], date: '2024-03-10', time: '06:45', weeks: 1 });
  assert.equal(entry.kind, 'normal');
  assert.deepEqual(entry.locals[1], {
    zone: ny, date: '2024-03-10', time: '01:45', offset: -300,
    endDate: '2024-03-10', endTime: '03:30', endOffset: -240
  });
  assert.equal(entry.end - entry.start, 45 * minute);
});

test('Lord Howe has a half-hour fold and a half-hour gap', () => {
  assert.deepEqual(resolve('2024-04-07', '01:45', lordHowe).map(iso),
    ['2024-04-06T14:45:00.000Z', '2024-04-06T15:15:00.000Z']);
  assert.deepEqual(resolve('2024-10-06', '02:29', lordHowe), []);
  assert.deepEqual(resolve('2024-10-06', '02:30', lordHowe).map(iso), ['2024-10-05T15:30:00.000Z']);
});

test('Samoa skips a whole Friday, including midnight and the last minute', () => {
  const zones = ['Pacific/Apia', 'UTC'];
  const weeks = plan({ ...options, zones, date: '2011-12-23', weeks: 3 });
  assert.deepEqual(weeks.map(m => m.kind), ['normal', 'gap', 'normal']);
  assert.equal(weeks[1].date, '2011-12-30');
  assert.equal(weeks[0].locals[0].offset, -600);
  assert.equal(weeks[2].locals[0].offset, 840);
  assert.equal(weeks[2].start - weeks[0].start, 13 * 24 * 60 * minute);
  for (const time of ['00:00', '23:59']) assert.deepEqual(resolve('2011-12-30', time, zones[0]), []);
});

test('different calendar dates, fractional-hour zones and midnight are explicit', () => {
  const zones = ['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Asia/Kathmandu', 'UTC'];
  const [entry] = plan({ ...options, zones, date: '2024-01-01', time: '00:15', duration: 60, weeks: 1 });
  assert.equal(iso(entry.start), '2023-12-31T10:15:00.000Z');
  assert.deepEqual(entry.locals[1], {
    zone: zones[1], date: '2023-12-30', time: '23:15', offset: -660,
    endDate: '2023-12-31', endTime: '00:15', endOffset: -660
  });
  assert.deepEqual(local(entry.start + 59999, zones[2]), { date: '2023-12-31', time: '16:00', offset: 345 });
  assert.deepEqual(local(Date.UTC(2024, 0, 1), 'UTC'), { date: '2024-01-01', time: '00:00', offset: 0 });
});

test('the start year is bounded but meetings can run into the following year', () => {
  const zones = ['UTC', ny, london, shanghai, 'Asia/Kathmandu', 'Pacific/Apia', lordHowe, 'Asia/Tokyo'];
  const entries = plan({ ...options, date: '2099-12-31', time: '23:59', zones, weeks: 12, duration: 480 });
  assert.equal(entries.length, 12);
  assert.equal(entries[0].locals.length, 8);
  assert.equal(entries[0].locals[0].endDate, '2100-01-01');
  assert.equal(entries[0].locals[0].endTime, '07:59');
  assert.equal(entries[11].date, '2100-03-18');
  const [leap] = plan({ ...options, zones: ['UTC'], date: '2000-02-29', weeks: 1, duration: 1 });
  assert.equal(leap.end - leap.start, minute);
});

test('reject invalid dates and times before Date can normalize them', () => {
  for (const date of ['1999-12-31', '2100-01-01', '2024-2-01', '2023-02-29', '2024-02-31',
    '2024-04-31', '2024-00-15', '2024-13-15', '2024-11-00', '2027-03-08Z']) {
    assert.throws(() => plan({ ...options, date }), RangeError);
  }
  for (const time of ['24:00', '9:00', '09:60', '12:12:12', '09:00Z', ' 09:00']) {
    assert.throws(() => resolve('2024-01-01', time, ny), RangeError);
  }
  for (const ms of [NaN, Infinity, 0.5, Number.MAX_SAFE_INTEGER]) assert.throws(() => local(ms, ny), RangeError);
  assert.throws(() => local(null, ny), TypeError);
  assert.throws(() => resolve(null, '09:00', 'UTC'), TypeError);
});

test('meeting options reject duplicates, malformed zones and out-of-range values', () => {
  for (const zones of [[], [ny, ny], ['UTC', 'utc'], ['Mars/Olympus'], ['-05:00'], [''], [' UTC '],
    new Array(2), ['UTC', ny, london, shanghai, 'Asia/Tokyo', 'Europe/Paris', lordHowe, 'Asia/Kathmandu', 'Pacific/Apia']]) {
    assert.throws(() => plan({ ...options, zones }), { name: /^(Type|Range)Error$/ });
  }
  for (const bad of [{ weeks: 0 }, { weeks: 13 }, { weeks: 1.5 }, { duration: 0 }, { duration: 481 },
    { duration: NaN }, { duration: Infinity }, { fold: 'skip' }]) {
    assert.throws(() => plan({ ...options, ...bad }), RangeError);
  }
  for (const bad of [null, [], {}, { ...options, zones: 'UTC' }, { ...options, weeks: '2' }]) {
    assert.throws(() => plan(bad), TypeError);
  }
});

test('the browser script works offline with only platform globals', () => {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(require.resolve('../engine.js'), 'utf8'), context);
  assert.deepEqual(Object.keys(context), ['DriftEngine']);
  const api = context.DriftEngine;
  assert.deepEqual(JSON.parse(JSON.stringify(api.plan(options))), plan(options));
  assert.deepEqual([...api.resolve('2024-01-01', '00:00', 'UTC')], [Date.UTC(2024, 0, 1)]);
  assert.equal(api.local(Date.UTC(2024, 0, 1), 'UTC').offset, 0);
});
