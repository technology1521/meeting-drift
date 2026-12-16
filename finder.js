// Rank weekly host times by actual meeting minutes outside each local window.
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else root.DriftFinder = factory(root.DriftEngine);
})(globalThis, function (engine) {
  'use strict';

  const minute = 60000;
  const minutesOfDay = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const clock = n => String(Math.floor(n / 60)).padStart(2, '0') + (n % 60 ? ':30' : ':00');

  function outside(meeting, city, duration, open, close, cache) {
    if (city.offset === city.endOffset) {
      // The meeting is at most eight hours long. A midnight crossing may use
      // parts of two successive daily windows, even with a constant offset.
      const start = minutesOfDay(city.time);
      const end = start + duration;
      const overlap = day => Math.max(0, Math.min(end, day + close) - Math.max(start, day + open));
      return duration - overlap(0) - overlap(1440);
    }
    // Charge only actual minutes in [start, end). A repeated minute counts
    // twice if attended twice. A skipped local minute never occurred.
    let missed = 0;
    for (let ms = meeting.start; ms < meeting.end; ms += minute) {
      if (!cache.has(ms)) {
        const at = minutesOfDay(engine.local(ms, city.zone).time);
        cache.set(ms, at < open || at >= close);
      }
      if (cache.get(ms)) missed++;
    }
    return missed;
  }

  function find(options) {
    // Validate the original time, including an off-grid start such as 09:15.
    // A gap in that original plan does not invalidate other candidate times.
    const original = engine.plan(options);
    const { open = 480, close = 1200, duration, zones, time } = options;
    if (typeof open !== 'number' || typeof close !== 'number') {
      throw new TypeError('Open and close must be numbers of minutes from midnight.');
    }
    if (!Number.isInteger(open) || !Number.isInteger(close) || open < 0 || close > 1440 || open >= close) {
      throw new RangeError('Use whole minutes with 0 <= open < close <= 1440.');
    }
    const target = minutesOfDay(time);
    const caches = zones.map(() => new Map());
    const candidates = [];
    for (let n = 0; n < 1440; n += 30) {
      const time = clock(n);
      const meetings = n === target ? original : engine.plan({ ...options, time });
      if (meetings.some(meeting => meeting.kind === 'gap')) continue;
      let worst = 0, total = 0, affected = 0;
      for (const meeting of meetings) {
        for (const [i, city] of meeting.locals.entries()) {
          const missed = outside(meeting, city, duration, open, close, caches[i]);
          worst = Math.max(worst, missed);
          total += missed;
          if (missed) affected++;
        }
      }
      candidates.push({ time, worst, total, affected, matches: total === 0 });
    }
    // Distance is measured on the same host date. Prefer the earlier time on a tie.
    const distance = row => Math.abs(minutesOfDay(row.time) - target);
    return candidates.sort((a, b) => a.worst - b.worst || a.total - b.total ||
      distance(a) - distance(b) || minutesOfDay(a.time) - minutesOfDay(b.time));
  }

  return Object.freeze({ find });
});
