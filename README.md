# DMU-XCPC-Contest-Board

大连海事大学 XCPC 校内比赛榜单存档。赛时榜单静态页面，样式与交互沿用 [Hydro Contest Better](https://github.com/Albert-Li-Sz/Hydro-Contest-Better) 的赛时榜单（XCPCIO 0.98 + 插件补丁 + `enhanced.css`），数据来自符合 OJ 获取的 CDP 数据包。

## 更新数据

页面左侧的侧边栏列出 `data/contests.json` 里的每场比赛，顺序即显示顺序；
选中哪场由地址参数 `?contest=<slug>` 决定，不带参数时显示第一场。

```sh
node sync.mjs path/to/cdp.zip --slug 新比赛名   # 加入/更新一场：生成 data/<slug>.json 与 .zip
node sync.mjs                                   # 按清单重建全部（用 data/ 里保存的 .zip）
node sync.mjs --remove 已有比赛名               # 从侧边栏移除
node build.mjs                                  # 由 templates/index.html 生成 board/scoreboard/index.html
git commit -am "update contest data" && git push
```

不加 `--slug` 时 slug 取自文件名（`Safewind-Cup.zip` → `safewind-cup`）。

支持两种 CDP 包：一种是分文件的（`contest.json`、`teams.json`…），一种是
ICPC Tools 导出的只含 `event-feed.ndjson` 的包。只有前者带 `awards.json`，
后者没有奖牌名单，页面就按数据如实不显示奖牌，而不是自己推算。

## 本地运行

```sh
python3 -m http.server 8765     # 或任意静态服务器
```

打开 <http://127.0.0.1:8765/>，它会跳转到 `board/scoreboard/`。

## 校徽

所有校徽在同一目录 [assets/logos/](assets/logos/)，文件名为学校名：

```
assets/logos/大连海事大学.webp
assets/logos/喵喵物理学职业技术学院.webp
assets/logos/icpc.webp          # 没填学校时的通用标志
```

要换某个学校的校徽，直接把同名 `.webp` 文件放进去覆盖即可。`index.json` 记录
学校名 → 文件名，`node sync.mjs` 只会在文件缺失时从包里补，不会覆盖已有文件。

## 许可

本项目采用 [MIT](https://github.com/MervinLuoLuo/DMU-XCPC-Contest-Board/blob/master/LICENSE) 许可证,感谢 [Hydro](https://github.com/hydro-dev/Hydro)、[XCPCIO](https://github.com/xcpcio/xcpcio) 和 [HCB](https://github.com/Albert-Li-Sz/HCB)。
