'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const normal = require('../examples/default.json');
const repeated = require('../examples/fold.json');

function run(args, input = '', code = 0) {
  const result = spawnSync(process.execPath, ['cli.cjs', ...args], {
    cwd: root, input, encoding: 'utf8', timeout: 10000
  });
  assert.ifError(result.error);
  assert.equal(result.status, code, result.stderr);
  if (code === 0) {
    assert.equal(result.stderr, '');
    assert.ok(result.stdout);
    return result.stdout;
  }
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /^Meeting Drift: [^\r\n]+\n$/);
  return result.stderr;
}

test('help requires no input and lists all supported formats', () => {
  const usage = run(['--help']);
  assert.match(usage, /--format text\|csv\|ics\|json/);
  assert.match(usage, /--lang en\|zh/);
  assert.match(usage, /stdin/);
});

test('file, stdin and an explicit dash yield the same host schedule', () => {
  const data = JSON.stringify(normal);
  const output = run(['examples/default.json']);
  assert.equal(run([], data), output);
  assert.equal(run(['-', '--format', 'text', '--lang', 'en'], '\ufeff' + data), output);
  assert.match(output, /Host zone America\/New_York/);
  assert.match(output, /Europe\/London  2026-03-09 13:00 UTC\+00:00/);
  assert.ok(!output.includes(normal.title));
});

test('JSON preserves the five instants and different daylight saving weeks', () => {
  const json = run(['--format', 'json', 'examples/default.json']);
  const rows = JSON.parse(json);
  assert.deepEqual(rows.map(row => row.locals[1].time), ['14:00', '13:00', '13:00', '13:00', '14:00']);
  assert.deepEqual(rows.map(row => row.locals[0].time), Array(5).fill('09:00'));
  assert.equal(rows[0].start, Date.parse('2026-03-02T14:00:00Z'));
  assert.equal(rows[1].end, Date.parse('2026-03-09T13:45:00Z'));
  assert.ok(!json.includes(normal.title));
});

test('fold choice changes the first UTC hour and preserves the previous Los Angeles day', () => {
  const early = run(['--lang', 'zh', 'examples/fold.json']);
  assert.match(early, /重复时刻/);
  assert.match(early, /01:30 UTC-04:00 → 2026-11-01 01:30 UTC-05:00/);
  assert.match(early, /America\/Los_Angeles  2026-10-31 22:30 UTC-07:00/);
  const later = JSON.stringify({ ...repeated, fold: 'later' });
  const calendar = run(['--format', 'ics', '-'], later);
  assert.match(calendar, /DTSTART:20261101T063000Z\r\nDTEND:20261101T073000Z/);
  assert.match(calendar, /DTSTART:20261108T063000Z/);
  assert.equal(calendar.match(/BEGIN:VEVENT/g).length, 2);
  assert.ok(calendar.endsWith('END:VCALENDAR\r\n'));
  assert.doesNotMatch(calendar, /RRULE:|ATTENDEE:|VALARM/);
});

test('CSV contains both sides of midnight and UTF-8 calendar titles are private to ICS', () => {
  const title = '会面,交流;\nATTENDEE:demo';
  const data = JSON.stringify({
    ...normal, date: '2026-12-31', time: '23:30', weeks: 1, duration: 60, title
  });
  const csv = run(['--format', 'csv'], data);
  assert.equal(csv.split('\r\n').length, 5);
  assert.match(csv, /2026-12-31,23:30,UTC-05:00,0,2027-01-01,00:30,UTC-05:00,1/);
  assert.doesNotMatch(csv, /会面|ATTENDEE/);
  const ical = run(['--format', 'ics'], data);
  assert.ok(ical.includes('SUMMARY:会面\\,交流\\;\\nATTENDEE:demo\r\n'));
  assert.equal(ical.split('\r\n').filter(line => line.startsWith('ATTENDEE:')).length, 0);
});

test('gap stays in reports and prevents any partial calendar', () => {
  const file = 'examples/gap.json';
  assert.match(run([file]), /Skipped time/);
  assert.match(run([file, '--format', 'csv']), /2026-03-08,gap,America\/New_York,,,,,,,,\r\n/);
  const rows = JSON.parse(run(['--format', 'json', file]));
  assert.deepEqual(rows.map(r => r.kind), ['normal', 'gap', 'normal']);
  assert.deepEqual(rows[1], { date: '2026-03-08', kind: 'gap', start: null, end: null, locals: [] });
  assert.match(run(['--format', 'ics', file], '', 1), /gap/);
});

test('rejects invalid options, missing values, duplicate switches and multiple files', () => {
  for (const args of [
    ['--json'], ['--format'], ['--format', 'tsv'], ['--lang', 'fr'], ['--lang'],
    ['--lang', 'zh', '--lang', 'en'], ['--format', 'ics', '--format', 'text'],
    ['-', 'examples/default.json'], ['--help', '-']
  ]) {
    assert.match(run(args, JSON.stringify(normal), 2), /Invalid arguments/);
  }
});

test('malformed input and file errors never echo private input or file names', () => {
  for (const input of ['', '{"title":"private"', Buffer.from([0xff, 0xfe]), 'null', '[]', '{}']) {
    assert.doesNotMatch(run([], input, 2), /private|SyntaxError|at Object/);
  }
  assert.doesNotMatch(run(['private-missing-file.json'], '', 2), /private/);
});

test('invalid dates, ambiguous choices, unknown fields and bad titles fail cleanly', () => {
  for (const override of [
    { date: '2026-02-29' }, { time: '24:01' }, { fold: 'first' },
    { duration: 0 }, { zones: ['Bad/Private'] }, { weeks: 13 }, { title: 1 }, { extra: true }
  ]) {
    const msg = run([], JSON.stringify({ ...normal, ...override }), 2);
    assert.doesNotMatch(msg, /Bad\/Private|Weekly design review/);
  }
});
