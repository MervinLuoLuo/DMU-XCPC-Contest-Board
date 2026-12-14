# DMU-XCPC-Contest-Board

大连海事大学 XCPC 校内比赛榜单存档。赛时榜单静态页面，样式与交互沿用 [Hydro Contest Better](https://github.com/Albert-Li-Sz/Hydro-Contest-Better) 的赛时榜单（XCPCIO 0.98 + 插件补丁 + `enhanced.css`），数据来自符合 OJ 获取的 CDP 数据包。

## 更新数据

```sh
node sync.mjs path/to/cdp.zip   # 生成 data/contest.json，并保存一份 data/contest.zip
node build.mjs                  # 由 templates/index.html 生成 board/scoreboard/index.html
git commit -am "update contest data" && git push
```

## 本地运行

```sh
python3 -m http.server 8765     # 或任意静态服务器
```

打开 <http://127.0.0.1:8765/>，它会跳转到 `board/scoreboard/`。
