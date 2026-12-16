# Meeting Drift · CLI examples / 命令行示例

Run from the project root with Node.js 22+. The first zone hosts the meeting. Duration is in elapsed minutes. Use a UTF-8 JSON file, or pipe the same object into stdin with `-` or no file argument.

在项目根目录用 Node.js 22+ 运行。第一个时区是主持时区，时长按实际经过的分钟计算。输入为 UTF-8 JSON 对象。文件名为 `-` 或省略文件名时，从标准输入读取。

```sh
node cli.cjs examples/default.json
node cli.cjs --lang zh examples/fold.json
node cli.cjs --format csv examples/default.json
node cli.cjs --format json examples/gap.json
node cli.cjs --format ics examples/fold.json
```

- [march-2027.json](march-2027.json) matches the five Mondays on the web page, March 8 through April 5, 2027. 与网页中的纽约五周示例一致，从 2027 年 3 月 8 日开始，4 月 5 日结束。
- [default.json](default.json) keeps New York at 09:00 for five Mondays. London starts at 14:00, shifts to 13:00 and returns to 14:00. 纽约连续五个周一保持 09:00，伦敦从 14:00 变为 13:00，最后回到 14:00。
- [gap.json](gap.json) includes March 8, 2026, when 02:30 does not exist in New York. Text, CSV and JSON mark the gap. ICS exits 1 with empty stdout. 纽约在 2026 年 3 月 8 日跳过了 02:30。文本、CSV 和 JSON 会标出跳时，ICS 返回 1，标准输出为空。
- [fold.json](fold.json) selects the first 01:30 on November 1, 2026. Change `fold` from `earlier` to `later` to move the start from 05:30 to 06:30 UTC. 纽约在 2026 年 11 月 1 日出现两次 01:30。选择较早的一次时，60 分钟后当地仍显示 01:30，洛杉矶在前一天。

`--lang` selects English or Chinese text. JSON returns an array of weeks with Unix milliseconds or null for skipped instants. Only ICS includes the optional title. Each export generates fresh event IDs. Import once to avoid duplicates.

`--lang` 控制纯文本语言。JSON 按周返回数组，起止时间为 Unix 毫秒，跳时则为 null。可选的 `title` 仅写入 ICS。每次导出会生成新事件标识，重复导入可能产生重复日程。
