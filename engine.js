// A calendar date advances in the host's zone. Only duration uses elapsed time.
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DriftEngine = factory();
})(globalThis, function () {
  'use strict';

  const minute = 60000;
  const hour = 60 * minute;
  const week = 7 * 24 * hour;
  const formatters = new Map();

  function formatter(zone) {
    if (typeof zone !== 'string') throw new TypeError('The time zone must be a string.');
    if (!/^[A-Za-z][A-Za-z0-9._+-]*(?:\/[A-Za-z0-9._+-]+)*$/.test(zone)) {
      throw new RangeError('Use a named time zone, such as UTC or Europe/London.');
    }
    const key = zone.toLowerCase();
    if (!formatters.has(key)) {
      let format;
      try {
        format = new Intl.DateTimeFormat('en-GB', {
          timeZone: zone, calendar: 'iso8601', numberingSystem: 'latn', hourCycle: 'h23',
          year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
        });
      } catch (error) {
        if (error instanceof RangeError) throw new RangeError('Unsupported time zone.');
        throw error;
      }
      formatters.set(key, format);
    }
    return formatters.get(key);
  }

  // Treat a wall-clock reading as UTC to get a zone-independent calendar coordinate.
  function wall(date, time) {
    if (typeof date !== 'string' || typeof time !== 'string') {
      throw new TypeError('Date and time must be strings.');
    }
    if (!/^20\d\d-\d\d-\d\d$/.test(date)) {
      throw new RangeError('Use a YYYY-MM-DD date from 2000 through 2099.');
    }
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      throw new RangeError('Use a 24-hour HH:mm time.');
    }
    const ms = Date.parse(date + 'T' + time + ':00Z');
    if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== date) {
      throw new RangeError('The calendar date does not exist.');
    }
    return ms;
  }

  function reading(ms, format) {
    const parts = {};
    for (const { type, value } of format.formatToParts(ms)) {
      if (type !== 'literal') parts[type] = value;
    }
    const { year, month, day, hour, minute: min } = parts;
    const clock = Date.UTC(+year, month - 1, +day, +hour, +min);
    return {
      date: year + '-' + month + '-' + day,
      time: hour + ':' + min,
      offset: clock / minute - Math.floor(ms / minute)
    };
  }

  function local(ms, zone) {
    if (typeof ms !== 'number') throw new TypeError('Use a numeric timestamp in milliseconds.');
    if (!Number.isSafeInteger(ms) || !Number.isFinite(new Date(ms).getTime())) {
      throw new RangeError('Invalid timestamp in milliseconds.');
    }
    return reading(ms, formatter(zone));
  }

  function instants(target, format) {
    // Sample both sides of nearby transitions, including a full skipped day.
    // The offset size comes from Intl. A candidate must round-trip to the exact
    // requested minute, so skipped times stay empty and folds retain both choices.
    const offsets = new Set();
    for (let h = -36; h <= 36; h += 6) {
      offsets.add(reading(target + h * hour, format).offset);
    }
    const result = [];
    for (const offset of offsets) {
      const candidate = target - offset * minute;
      if (reading(candidate, format).offset === offset) result.push(candidate);
    }
    return result.sort((a, b) => a - b);
  }

  function resolve(date, time, zone) {
    return instants(wall(date, time), formatter(zone));
  }

  function integer(value, name, max) {
    if (typeof value !== 'number') throw new TypeError(name + ' must be a number.');
    if (!Number.isInteger(value) || value < 1 || value > max) {
      throw new RangeError(name + ' must be an integer between 1 and ' + max + '.');
    }
  }

  function plan(options) {
    if (!options || typeof options !== 'object' || Array.isArray(options)) {
      throw new TypeError('Pass a meeting configuration object.');
    }
    const { date, time, zones, weeks, duration, fold } = options;
    const first = wall(date, time);
    integer(weeks, 'Weeks', 12);
    integer(duration, 'Duration in minutes', 480);
    if (fold !== 'earlier' && fold !== 'later') {
      throw new RangeError('Choose earlier or later for repeated times.');
    }
    if (!Array.isArray(zones)) throw new TypeError('Pass an array of named time zones.');
    if (zones.length < 1 || zones.length > 8) throw new RangeError('Choose 1 to 8 time zones.');
    const formats = Array.from(zones, formatter);
    if (new Set(formats.map(f => f.resolvedOptions().timeZone)).size !== zones.length) {
      throw new RangeError('Choose distinct time zones.');
    }
    return Array.from({ length: weeks }, (_, index) => {
      const target = first + index * week;
      const date = new Date(target).toISOString().slice(0, 10);
      const choices = instants(target, formats[0]);
      if (!choices.length) return { date, kind: 'gap', start: null, end: null, locals: [] };
      const kind = choices.length > 1 ? 'fold' : 'normal';
      const start = fold === 'earlier' ? choices[0] : choices[choices.length - 1];
      const end = start + duration * minute;
      const locals = formats.map((format, i) => {
        const from = reading(start, format);
        const to = reading(end, format);
        return { zone: zones[i], ...from, endDate: to.date, endTime: to.time, endOffset: to.offset };
      });
      return { date, kind, start, end, locals };
    });
  }

  return Object.freeze({ plan, resolve, local });
});
