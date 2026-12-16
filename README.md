# Meeting Drift

**New York keeps its 09:00 meeting. London moves to 13:00 for two Mondays.** See who needs to change their calendar before sending a recurring invite.

[Try five weeks](https://technology1521.github.io/meeting-drift/?lang=en) · [Download one offline HTML](https://github.com/technology1521/meeting-drift/releases/latest/download/meeting-drift.html) · [简体中文](README.zh-CN.md)

[![A 45-minute New York meeting starts at 14:00 in London on March 8, 13:00 on March 15 and 22, then 14:00 on March 29 and April 5, 2027. Shanghai moves from 22:00 to 21:00.](docs/march.png)](https://technology1521.github.io/meeting-drift/?lang=en)

### Try a scheduling puzzle

Can all three cities finish within **08:00–20:00** local time? In the example above, press **Compare times**. None of the half-hour starts fit every week. Change the window to **07:00–21:00** and try again. Only **07:00 in New York** works. Select it and check that the last meeting of the day in Shanghai ends by 21:00.

- Set a fixed weekly start in the host city. Add up to seven more time zones for 1–12 weeks. The arrow beside a city makes it the host using the same date and clock time.
- Orange marks show how many minutes a local start moved since the previous valid week. A day label compares the local date with the host date. Open **Show offsets** to see the UTC differences.
- **Copy link** preserves the timing, zones and comparison window in a URL fragment. Anyone with the link can read them. Your optional event title goes only in the calendar file.
- Save a PNG, copy a text schedule or export a CSV. Download the HTML once and open it locally for offline use. No account or network connection is needed for calculations.

### Check gaps and repeated times

Choose **A missing hour**. New York skips 02:30 on March 14, 2027. Calendar export stays disabled until you pick an existing time. The CSV retains a marked gap. In **Two 01:30s**, choose the first or second occurrence on November 7. The corresponding UTC starts are 05:30 and 06:30.

Durations count elapsed minutes, including through clock changes. Each calendar export creates independent UTC events with new IDs. Reimporting can duplicate meetings. Exporting does not send invitations.

The comparison checks 48 half-hour starts on each host date, skipping any start missing in any week. It counts the minutes outside the daily window for each city at each meeting. It minimizes the worst case first, then the sum, then the distance from the entered start. It displays up to three suggestions. A separate daily window for each city and holidays are outside its scope.

### Run the same schedule from a terminal

Use Node.js 22+ with time zone data. The CLI and the web build have no package dependencies.

```sh
node cli.cjs examples/march-2027.json
node cli.cjs --format csv examples/march-2027.json
node cli.cjs --format ics examples/fold.json > meeting.ics
node cli.cjs --format json examples/gap.json
```

The first zone hosts the meeting. Use a start date in 2000–2099, a 24-hour time and a duration of 1–480 whole minutes. The [example files](examples/README.md) also work on standard input. The CLI exits with 1 when a skipped time prevents calendar export and 2 for invalid input or I/O errors. Use byte-preserving output redirection for calendar files.

### Build and check

```sh
node build.cjs
node build.cjs --check
node --test test/*.test.cjs
```

Open [docs/index.html](docs/index.html) locally. With Playwright and a Chromium browser installed, run `node test/browser.cjs` and `node test/poster.cjs`. Set `BROWSER_CHANNEL` to `chrome` or `msedge` to use an installed browser.

The schedule uses the runtime’s `Intl` time zone data. Devices can disagree after rule changes. Recheck dates before importing. [Report a reproducible difference](CONTRIBUTING.md) or [explore other offline tools](https://technology1521.github.io/).

[MIT](LICENSE)
