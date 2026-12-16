# Meeting Drift 跨时区周会排期

**纽约每周一 09:00 开会，伦敦有两个周一要提前一小时。** 发出重复邀请前，先看清哪几周、哪些城市需要调整。

[试试五周排期](https://technology1521.github.io/meeting-drift/?lang=zh) · [下载单文件离线版](https://github.com/technology1521/meeting-drift/releases/latest/download/meeting-drift.html) · [English](README.md)

[![2027 年纽约 09:00 的周会持续 45 分钟。伦敦 3 月 8 日 14:00，3 月 15 日和 22 日 13:00，3 月 29 日和 4 月 5 日恢复 14:00。上海从 22:00 提前到 21:00。](docs/march-zh.png)](https://technology1521.github.io/meeting-drift/?lang=zh)

### 试一道排期题

如果三个城市都要求在当地 **08:00 到 20:00** 之间开完会，该选几点？打开上图的示例，点「比较时间」。每半小时试一次，没有一个开始时间能满足全部五周。把时段放宽到 **07:00 到 21:00** 再试，只有**纽约 07:00** 符合条件。点「采用」，可以核对上海最晚一次是否在 21:00 前结束。

- 固定主持人当地的开始时间，再加最多七个时区，连续检查 1 至 12 周。点击城市旁的上箭头可更换主持时区，沿用原先填写的日期和当地时间。
- 橙色标出当地开始时间比上次有效会议提前或推迟了几分钟。跨日标记以主持日期为准。点「显示 UTC 偏移」可以对照时差。
- 「复制链接」会把排期、时区和比较时段放进网址的片段。拿到链接的人可以看到这些信息。会议标题只写入日历文件。
- 可保存 PNG 图片、复制文字排期或下载 CSV。把 HTML 保存到本地，断网也能使用。计算无需账号。

### 遇到跳时和回拨怎么办

选「消失的一小时」，纽约在 2027 年 3 月 14 日跳过 02:30。换成存在的时间后才能保存日历，CSV 仍会保留缺失标记。选「两个 01:30」，11 月 7 日可以在第一次和第二次之间选择，分别对应 05:30 和 06:30 UTC。

会议时长按实际经过的分钟计算。导出的日历每周生成一个独立的 UTC 事件，每次导出都会生成新编号，重复导入可能产生重复日程。保存文件不会发送邀请。

比较时间会检查主持日的 48 个整点和半点，排除任意一周不存在的开始时间。每座城市、每次会议分别计算超出时段的实际分钟数，先减少最严重的一次，再减少累计分钟数，最后选最接近原定时间的方案。页面最多显示三个建议。所有城市共用一套当地时段，未计入节假日。

### 在终端复现同一张表

使用带时区数据的 Node.js 22 或更新版本。命令行和网页构建都无需安装依赖包。

```sh
node cli.cjs --lang zh examples/march-2027.json
node cli.cjs --format csv examples/march-2027.json
node cli.cjs --format ics examples/fold.json > meeting.ics
node cli.cjs --format json examples/gap.json
```

第一个时区是主持时区。首次日期限定在 2000 至 2099 年，使用 24 小时制，时长为 1 至 480 整分钟。[示例文件](examples/README.md)也可以从标准输入读取。跳时阻止导出日历时返回 1，输入无效或读写异常时返回 2。将日历输出保存为文件时，请使用保留原始字节的重定向方式。

### 构建和验证

```sh
node build.cjs
node build.cjs --check
node --test test/*.test.cjs
```

本地打开 [docs/index.html](docs/index.html)。安装 Playwright 和 Chromium 浏览器后，可运行 `node test/browser.cjs` 与 `node test/poster.cjs`。将 `BROWSER_CHANNEL` 设为 `chrome` 或 `msedge` 可使用本机浏览器。

时区数据来自运行环境的 `Intl`。时区规则更新后，不同设备的结果可能有差异，导入前请再核对。[反馈可复现的差异](CONTRIBUTING.md) · [更多离线工具](https://technology1521.github.io/zh/)

[MIT 许可证](LICENSE)
