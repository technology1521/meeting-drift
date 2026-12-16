// Each UTC event represents the instant chosen for one host date.
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DriftExport = factory();
})(globalThis, function () {
  'use strict';

  const crlf = '\r\n';
  const pad = n => String(n).padStart(2, '0');

  function randomId() {
    const crypto = globalThis.crypto;
    if (crypto && crypto.randomUUID) return crypto.randomUUID();
    if (crypto && crypto.getRandomValues) {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    }
    if (typeof require === 'function') return require('node:crypto').randomUUID();
    throw new Error('Secure random IDs are unavailable.');
  }

  function utc(ms) {
    if (!Number.isSafeInteger(ms)) throw new RangeError('Invalid timestamp.');
    const iso = new Date(ms).toISOString();
    if (iso.length !== 24) throw new RangeError('Expected a four-digit year.');
    return iso.slice(0, 19).replace(/[-:]/g, '') + 'Z';
  }

  // RFC 5545 sections 3.3.11 and 3.1. Escape TEXT before folding. The space
  // starting each continuation line also counts towards its 75 octets.
  function summary(title) {
    if (typeof title !== 'string') throw new TypeError('Use a text title.');
    return title.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ud800-\udfff]/gu, '\ufffd')
      .replace(/[\\;,]/g, '\\$&').replace(/\r\n?|\n/g, '\\n');
  }

  function fold(line) {
    let result = '';
    let size = 0;
    for (const character of line) {
      const n = character.codePointAt(0);
      const bytes = n < 128 ? 1 : n < 2048 ? 2 : n < 65536 ? 3 : 4;
      if (size + bytes > 75) {
        result += crlf + ' ';
        size = 1;
      }
      result += character;
      size += bytes;
    }
    return result;
  }

  function ics(rows, { title = 'Weekly meeting', stamp = Date.now(), uidBase } = {}) {
    if (!Array.isArray(rows) || !rows.length || rows.some(row => row.kind === 'gap')) {
      throw new RangeError('Choose at least one meeting and resolve all skipped times.');
    }
    // RFC 7986 section 5.3 limits opaque IDs to short IANA tokens.
    if (uidBase !== undefined && (typeof uidBase !== 'string' || !/^[A-Za-z0-9-]{1,200}$/.test(uidBase))) {
      throw new RangeError('Use a short, nonempty identifier for uidBase.');
    }
    const created = utc(stamp);
    const label = summary(title);
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Meeting Drift//Calendar 1.0//EN'];
    for (const [index, row] of rows.entries()) {
      const start = utc(row.start);
      const end = utc(row.end);
      if ((row.kind !== 'normal' && row.kind !== 'fold') || end <= start) {
        throw new RangeError('Each meeting must have a valid start and a later end.');
      }
      const uid = uidBase === undefined ? randomId() : uidBase + '-' + (index + 1);
      lines.push('BEGIN:VEVENT', 'UID:' + uid, 'DTSTAMP:' + created, 'DTSTART:' + start,
        'DTEND:' + end, 'SUMMARY:' + label, 'END:VEVENT');
    }
    lines.push('END:VCALENDAR');
    return lines.map(fold).join(crlf) + crlf;
  }

  function offset(minutes) {
    if (!Number.isInteger(minutes) || Math.abs(minutes) >= 1440) throw new RangeError('Invalid UTC offset.');
    const absolute = Math.abs(minutes);
    return 'UTC' + (minutes < 0 ? '-' : '+') + pad(Math.floor(absolute / 60)) + ':' + pad(absolute % 60);
  }

  // Compare calendar dates only. Elapsed time through a clock change can
  // differ from the difference between the two wall-clock readings.
  function day(date) {
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new RangeError('Invalid calendar date.');
    }
    const time = Date.parse(date + 'T00:00:00Z');
    if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date) {
      throw new RangeError('Invalid calendar date.');
    }
    return time / 86400000;
  }

  function clock(date, time, minutes, hostDay) {
    if (typeof time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      throw new RangeError('Invalid local time.');
    }
    return { date, time, offset: offset(minutes), delta: day(date) - hostDay };
  }

  function visits(rows, zones, header, visit) {
    if (!Array.isArray(zones) || !zones.length) throw new RangeError('Choose a host time zone.');
    for (const zone of zones) {
      if (typeof zone !== 'string' || !/^[A-Za-z][A-Za-z0-9._+-]*(?:\/[A-Za-z0-9._+-]+)*$/.test(zone)) {
        throw new RangeError('Use named time zones.');
      }
    }
    for (const row of rows) {
      const hostDay = day(row.date);
      if (!['normal', 'gap', 'fold'].includes(row.kind)) throw new RangeError('Invalid meeting kind.');
      header(row);
      if (row.kind === 'gap') {
        for (const zone of zones) visit(row, zone, null, null);
        continue;
      }
      if (row.locals.length !== zones.length) throw new RangeError('Missing local times.');
      for (const [index, zone] of zones.entries()) {
        const item = row.locals[index];
        if (!item || item.zone !== zone) throw new RangeError('Local time zones are out of order.');
        visit(row, zone, clock(item.date, item.time, item.offset, hostDay),
          clock(item.endDate, item.endTime, item.endOffset, hostDay));
      }
    }
  }

  function csv(rows, zones) {
    const lines = ['host_date,kind,zone,start_date,start_time,start_utc_offset,start_day_delta,' +
      'end_date,end_time,end_utc_offset,end_day_delta'];
    const fields = part => part ? [part.date, part.time, part.offset, part.delta] : ['', '', '', ''];
    // Only controlled values and validated date, time and zone strings enter cells.
    visits(rows, zones, () => {}, (row, zone, start, end) => {
      lines.push([row.date, row.kind, zone, ...fields(start), ...fields(end)].join(','));
    });
    return lines.join(crlf) + crlf;
  }

  function text(rows, zones, lang = 'en') {
    const zh = /^zh(?:-|$)/i.test(lang);
    const lines = [];
    function format(part) {
      let change = '';
      if (part.delta) {
        const n = Math.abs(part.delta);
        if (zh) change = '（' + (part.delta > 0 ? '晚' : '早') + n + '天）';
        else change = ' (' + n + (n === 1 ? ' day' : ' days') + (part.delta > 0 ? ' later)' : ' earlier)');
      }
      return part.date + ' ' + part.time + ' ' + part.offset + change;
    }
    visits(rows, zones, row => {
      if (!lines.length) lines.push((zh ? '主持时区 ' : 'Host zone ') + zones[0]);
      lines.push('', row.date + (row.kind === 'fold' ? (zh ? ' · 重复时刻' : ' · Repeated time (fold)') :
        row.kind === 'gap' ? (zh ? ' · 跳时，主持时区不存在这个时刻' : ' · Skipped time (gap) in the host zone') : ''));
    }, (row, zone, start, end) => {
      if (row.kind === 'gap') return;
      const nextDay = start.date !== end.date ? (zh ? ' · 跨日' : ' · Crosses midnight') : '';
      lines.push('  ' + zone + '  ' + format(start) + ' → ' + format(end) + nextDay);
    });
    return lines.join('\n');
  }

  return Object.freeze({ ics, csv, text });
});
