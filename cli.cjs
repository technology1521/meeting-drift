#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const { plan } = require('./engine.js');
const { csv, ics, text } = require('./export.js');

const help = [
  'Meeting Drift — plan weekly meetings in local time.',
  'Usage: node cli.cjs [--format text|csv|ics|json] [--lang en|zh] [file.json|-]',
  '       node cli.cjs --help',
  '',
  'Read one UTF-8 JSON object from a file or stdin (omit the path or use -).',
  'Required: date (YYYY-MM-DD), time (HH:mm), zones (host first),',
  '          weeks (1–12), duration (1–480 minutes), fold (earlier or later).',
  'Optional: title (text, used only in ICS).',
  'Default: English text. --lang selects the language for text output.',
  'JSON returns an array of weeks. UTC start and end use Unix milliseconds.',
  'Exit 0 for output, 1 if a skipped time blocks ICS, 2 for invalid input or I/O.',
  '',
  'Try: node cli.cjs --lang zh examples/default.json'
].join('\n');

function options(args) {
  let file, format, lang;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--format' && !format && ['text', 'csv', 'ics', 'json'].includes(args[i + 1])) {
      format = args[++i];
    } else if (arg === '--lang' && !lang && ['en', 'zh'].includes(args[i + 1])) {
      lang = args[++i];
    } else if (file === undefined && arg && (arg === '-' || !arg.startsWith('-'))) {
      file = arg;
    } else {
      return null;
    }
  }
  return { file: file ?? '-', format: format ?? 'text', lang: lang ?? 'en' };
}

function fail(message, code = 2) {
  process.exitCode = code;
  process.stderr.write('Meeting Drift: ' + message + '\n');
}

function main(args) {
  if (args.length === 1 && args[0] === '--help') {
    process.stdout.write(help + '\n');
    return;
  }
  const opts = options(args);
  if (!opts) return fail('Invalid arguments. Use --help for usage.');

  let bytes, input;
  try {
    bytes = fs.readFileSync(opts.file === '-' ? 0 : opts.file);
  } catch {
    return fail('Cannot read the input. Check the file or stdin.');
  }
  try {
    input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    // Parser diagnostics can contain private meeting titles.
    return fail('Expected one valid UTF-8 JSON object.');
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return fail('Expected a meeting configuration object.');
  }
  const fields = ['date', 'time', 'zones', 'weeks', 'duration', 'fold', 'title'];
  if (Object.keys(input).some(key => !fields.includes(key))) {
    return fail('Unknown configuration field. Use --help for supported fields.');
  }
  if (input.title !== undefined && typeof input.title !== 'string') {
    return fail('The optional title must be a string.');
  }

  let rows;
  try {
    rows = plan(input);
  } catch (error) {
    // The engine reports fixed validation messages without echoing input.
    if (error instanceof TypeError || error instanceof RangeError) return fail(error.message);
    throw error;
  }
  if (opts.format === 'ics' && rows.some(row => row.kind === 'gap')) {
    return fail('A skipped host time (gap) blocks calendar export. Check the plan in text or JSON.', 1);
  }

  let output;
  switch (opts.format) {
    case 'text': output = text(rows, input.zones, opts.lang) + '\n'; break;
    case 'csv': output = csv(rows, input.zones); break;
    case 'ics': output = ics(rows, { title: input.title }); break;
    case 'json': output = JSON.stringify(rows, null, 2) + '\n'; break;
  }
  process.stdout.write(output);
}

process.stderr.on('error', () => { process.exitCode = 2; });
process.stdout.on('error', () => fail('Cannot write the output.'));
try {
  main(process.argv.slice(2));
} catch {
  fail('Could not produce the meeting plan.');
}
