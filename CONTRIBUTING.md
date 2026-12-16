# Contributing · 参与贡献

Start with a [fictional example](examples/README.md). Mention your browser or Node.js version, the time zones in order, the host date and clock time, the duration, and which occurrence you selected if a time repeats. Give the expected and observed local and UTC times. For CLI issues include the exit code.

请用[虚构示例](examples/README.md)复现，提供浏览器或 Node.js 版本、按顺序排列的时区、主持日期、开始时间和时长。遇到回拨请注明选了第几次。列出预期和实际的当地时间与 UTC 时间。命令行问题请附退出码。

Use [GitHub Issues](https://github.com/technology1521/meeting-drift/issues) for reports. Keep personal calendars, event titles, invite links and real team schedules private. The URL fragment contains the meeting parameters.

可在 [GitHub Issues](https://github.com/technology1521/meeting-drift/issues) 反馈。请保护个人日历、会议标题、邀请链接和真实团队排期。分享网址的片段包含会议参数。

For a code change, add a focused regression test, run `node --test test/*.test.cjs` and rebuild the HTML with `node build.cjs`. If the UI changed, include a synthetic example and retest both languages.

修改逻辑时请加入能复现问题的回归测试，运行 `node --test test/*.test.cjs`，并用 `node build.cjs` 重新构建网页。修改界面时请提供虚构样例并复测两种语言。
