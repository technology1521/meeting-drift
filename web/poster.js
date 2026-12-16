// Draw the checked schedule as a single local PNG source. No form or URL reads.
(function (root) {
  'use strict';

  const ink = '#172032', yellow = '#F6E36A', orange = '#FC693D';
  const blue = '#D3E6FF', paper = '#F9F8F2', grey = '#44526A';
  const day = date => Date.parse(date + 'T00:00:00Z') / 86400000;
  const pad = n => String(n).padStart(2, '0');

  function offset(n) {
    const abs = Math.abs(n);
    return 'UTC' + (n < 0 ? '-' : '+') + pad(Math.floor(abs / 60)) + ':' + pad(abs % 60);
  }

  function valid(ok) {
    if (!ok) throw new RangeError('Invalid weekly schedule.');
  }

  function validDate(date) {
    valid(typeof date === 'string' && /^\d{4}-\d\d-\d\d$/.test(date) &&
      Number.isInteger(day(date)) && new Date(day(date) * 86400000).toISOString().slice(0, 10) === date);
  }

  function checkClock(date, time, minutes, instant) {
    validDate(date);
    valid(typeof time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time));
    valid(Number.isInteger(minutes) && Math.abs(minutes) <= 1440 &&
      Date.parse(date + 'T' + time + ':00Z') - minutes * 60000 === instant);
  }

  // Keep the export independent of optional meeting titles, attendees and notes.
  function schedule(rows, zones) {
    valid(Array.isArray(rows) && rows.length >= 1 && rows.length <= 12);
    valid(Array.isArray(zones) && zones.length >= 1 && zones.length <= 8);
    for (const zone of zones) {
      valid(typeof zone === 'string' && /^[A-Za-z][A-Za-z0-9._+-]*(?:\/[A-Za-z0-9._+-]+)*$/.test(zone));
      new Intl.DateTimeFormat('en', { timeZone: zone });
    }
    let duration, previous;
    const weeks = [];
    for (const row of rows) {
      validDate(row.date);
      valid(Array.isArray(row.locals));
      if (row.kind === 'gap') {
        valid(row.start === null && row.end === null && row.locals.length === 0);
        weeks.push({ date: row.date, gap: true });
        continue;
      }
      valid((row.kind === 'normal' || row.kind === 'fold') && row.locals.length === zones.length);
      const minutes = (row.end - row.start) / 60000;
      valid(Number.isInteger(minutes) && minutes >= 1 && minutes <= 480 &&
        (duration === undefined || duration === minutes));
      duration = minutes;
      const cells = zones.map((zone, i) => {
        const here = row.locals[i];
        valid(here && here.zone === zone && (i || here.date === row.date));
        checkClock(here.date, here.time, here.offset, row.start);
        checkClock(here.endDate, here.endTime, here.endOffset, row.end);
        const delta = day(here.date) - day(row.date);
        const before = previous && previous[i];
        const shifted = !!before && (here.time !== before.time || delta !== before.delta);
        const offsetChanged = !!before && here.offset !== before.offset;
        const dates = here.endDate !== here.date ? here.date + ' → ' + here.endDate : delta ? here.date : '';
        const offsets = offset(here.offset) + (here.endOffset === here.offset ? '' : ' → ' + offset(here.endOffset));
        return { time: here.time, end: here.endTime, startDate: here.date, delta, offset: here.offset, shifted, offsetChanged, dates, offsets };
      });
      previous = cells;
      weeks.push({ date: row.date, fold: row.kind === 'fold', cells });
    }
    return { weeks, duration };
  }

  function draw(rows, zones, lang = 'en') {
    const { weeks, duration } = schedule(rows, zones);
    const zh = lang === 'zh';
    const tr = (english, chinese) => zh ? chinese : english;
    const sample = weeks.find(w => w.cells);
    const hasDates = weeks.some(w => w.cells && w.cells.some(c => c.dates));
    const columns = Math.ceil(zones.length / Math.ceil(zones.length / 4));
    const groups = Math.ceil(zones.length / columns);
    const width = Math.max(1120, 350 + columns * 385);
    const rowHeight = hasDates ? 137 : 111;
    const top = 210, heading = 117, between = 42, foot = 139;
    const tableH = heading + rowHeight * weeks.length;
    const height = top + groups * tableH + (groups - 1) * between + foot;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false });
    const sans = '"Segoe UI", "Microsoft YaHei", Arial, sans-serif';
    const mono = 'Consolas, "SFMono-Regular", monospace';

    function box(x, y, w, h, color) {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    }

    function dot(x, y, r, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fill();
    }

    function line(x, y, x2, y2, color, size = 2) {
      ctx.strokeStyle = color;
      ctx.lineWidth = size;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    function label(value, x, y, max, size, color = ink, weight = 700, face = sans, align = 'center') {
      do {
        ctx.font = weight + ' ' + size + 'px ' + face;
      } while (ctx.measureText(value).width > max && --size >= 13);
      ctx.fillStyle = color;
      ctx.textBaseline = 'middle';
      ctx.textAlign = align;
      ctx.fillText(value, x, y, max);
    }

    function clock(x, y, time) {
      dot(x, y, 61, ink);
      dot(x, y, 54, paper);
      ctx.lineCap = 'round';
      for (let i = 0; i < 12; i++) {
        const angle = i * Math.PI / 6;
        const sx = Math.sin(angle), sy = -Math.cos(angle);
        line(x + 43 * sx, y + 43 * sy, x + 47 * sx, y + 47 * sy, ink, i % 3 ? 2 : 4);
      }
      if (time) {
        const [h, m] = time.split(':').map(Number);
        for (const [angle, length] of [[(h + m / 60) * Math.PI / 6, 26], [m * Math.PI / 30, 36]]) {
          line(x, y, x + length * Math.sin(angle), y - length * Math.cos(angle), ink, 7);
        }
        dot(x, y, 6, orange);
      } else {
        line(x - 20, y, x + 20, y, ink, 7);
      }
      ctx.lineCap = 'butt';
    }

    box(0, 0, width, height, yellow);
    clock(111, 103, sample && sample.cells[0].time);
    label('Meeting Drift', 203, 72, width - 635, 69, ink, 900, sans, 'left');
    const host = tr('Host', '主持时区') + '   ' + zones[0] + (sample ? '   ' + sample.cells[0].time : '');
    label(host, 205, 148, width - 615, 36, ink, 700, sans, 'left');
    const count = weeks.length + tr(weeks.length === 1 ? ' week' : ' weeks', ' 周');
    const span = duration ? count + '   /   ' + duration + tr(' min', ' 分钟') : count;
    label(span, width - 50, 77, 350, 36, ink, 800, sans, 'right');
    label(tr('LOCAL TIMES', '各地时间'), width - 50, 147, 300, 29, ink, 700, zh ? sans : mono, 'right');

    const left = 44, dateWidth = 262;
    const fullWidth = width - left * 2;
    const days = zh ? ['周日','周一','周二','周三','周四','周五','周六'] :
      ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

    function drawCell(cell, x, y, w) {
      const cx = x + w / 2;
      const center = y + (hasDates ? 36 : rowHeight / 2 - 18);
      if (cell.shifted) box(cx - 166, center - 28, 332, 56, orange);
      const interval = cell.time + ' → ' + cell.end;
      label(interval, cx, center, 305, 42, ink, 800, mono);
      if (cell.offsetChanged) dot(cx - (cell.offsets.includes('→') ? 167 : 85), center + 43, 7, ink);
      label(cell.offsets, cx, center + 43, w - 50, 26, ink, 600, mono);
      if (hasDates) label(cell.dates || cell.startDate, cx, center + 77, w - 24, 25, grey, 600, mono);
    }

    function drawGroup(start, y) {
      const subset = zones.slice(start, start + columns);
      const w = (fullWidth - dateWidth) / subset.length;
      box(left + 6, y + 7, fullWidth, tableH, ink);
      box(left, y, fullWidth, tableH, paper);
      box(left, y, fullWidth, heading, ink);
      label(tr('Host date', '主持地日期'), left + dateWidth / 2, y + 44, dateWidth - 20, 34, paper);
      const section = groups > 1 ? pad(1 + start / columns) + ' / ' + pad(groups) : tr('WEEKLY', '每周');
      label(section, left + dateWidth / 2, y + 87, dateWidth - 20, 24, yellow, 700, zh ? sans : mono);

      subset.forEach((zone, i) => {
        const cx = left + dateWidth + (i + .5) * w;
        const name = zone.split('/').pop().replaceAll('_', ' ');
        label(name, cx, y + 43, w - 30, 39, start + i === 0 ? yellow : paper, 800);
        label(zone, cx, y + 90, w - 28, 24, blue, 500, mono);
      });

      weeks.forEach((week, r) => {
        const ry = y + heading + r * rowHeight;
        const center = ry + rowHeight / 2;
        if (r % 2 === 1) box(left, ry, fullWidth, rowHeight, blue);
        if (week.gap) {
          box(left, ry, fullWidth, rowHeight, ink);
          box(left + 2, ry + 3, dateWidth - 3, rowHeight - 6, yellow);
        }
        line(left, ry, left + fullWidth, ry, ink);
        const dateX = left + dateWidth / 2;
        label(week.date, dateX, center - 18, dateWidth - 20, 35, ink, 800, mono);
        const weekday = days[new Date(week.date + 'T00:00:00Z').getUTCDay()];
        if (week.fold) box(left + 13, center + 5, dateWidth - 26, 38, yellow);
        label(week.fold ? tr('Repeated time · fold', '重复时刻') : weekday,
          dateX, center + 25, dateWidth - 36, 24, ink);
        if (week.gap) {
          label(tr('No meeting · Host time skipped (gap)', '本周跳过 · 主持地不存在该时刻'),
            left + (fullWidth + dateWidth) / 2, center, fullWidth - dateWidth - 50, 35, paper);
        } else {
          subset.forEach((zone, i) => {
            const x = left + dateWidth + i * w;
            if (i) {
              ctx.setLineDash([7, 8]);
              line(x, ry + 8, x, ry + rowHeight - 8, grey, 1.5);
              ctx.setLineDash([]);
            }
            drawCell(week.cells[start + i], x, ry, w);
          });
        }
      });
      line(left + dateWidth, y + heading, left + dateWidth, y + tableH, ink, 3);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.strokeRect(left, y, fullWidth, tableH);
      dot(left, y + heading, 10, yellow);
      dot(left + fullWidth + 5, y + heading, 11, yellow);
    }

    for (let i = 0; i < groups; i++) drawGroup(i * columns, top + i * (tableH + between));
    const footer = height - foot + 56;
    if (!sample) {
      label(tr('No valid start time in the host zone. Choose another local time.',
        '主持时区没有这个开始时刻，请另选当地时间。'), left, footer + 22, fullWidth, 30, ink, 700, sans, 'left');
      return canvas;
    }
    box(left, footer - 13, 40, 26, orange);
    label(tr('Local start changed', '当地开始时间有变化'), left + 56, footer, 362, 25, ink, 700, sans, 'left');
    dot(left + 431, footer, 7, ink);
    label(tr('Start offset changed', '开始时的 UTC 偏移有变化'), left + 451, footer, width - 565, 25, ink, 700, sans, 'left');
    label(tr('Start → end. Dates follow each local clock. UTC offsets distinguish repeated times.',
      '开始 → 结束。日期以各地日历为准。重复时刻以 UTC 偏移区分。'),
      left, footer + 47, fullWidth, 25, ink, 500, sans, 'left');
    return canvas;
  }

  root.DriftPoster = Object.freeze({ draw });
})(globalThis);
