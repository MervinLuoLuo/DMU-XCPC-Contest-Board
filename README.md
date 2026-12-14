# DMU-XCPC-Contest-Board

大连海事大学 XCPC 比赛榜单存档。赛时榜单静态页面，样式与交互沿用
[Hydro Contest Better](https://github.com/Albert-Li-Sz/Hydro-Contest-Better) 的赛时榜单
（XCPCIO 0.98 + 插件补丁 + `enhanced.css`），数据来自符合
[ICPC Contest Data Pack](https://ccs-specs.icpc.io/) 的 `cdp.zip`，可直接部署到 GitHub Pages。

> `data/` 内的数据来自含封榜后真实判定的 CDP 包：比赛尚未解封时请勿上传或公开仓库。

## 更新数据

```sh
node sync.mjs path/to/cdp.zip   # 生成 data/contest.json，并保存一份 data/contest.zip
node build.mjs                  # 由 templates/index.html 生成 board/scoreboard/index.html
git commit -am "update contest data" && git push
```

推送后 GitHub Actions（`.github/workflows/pages.yml`）会把整个目录发布到 Pages。
也可以在仓库 Settings → Pages 中选 “Deploy from a branch”，根目录发布，效果相同。

## 本地运行

```sh
python3 -m http.server 8765     # 或任意静态服务器
```

打开 <http://127.0.0.1:8765/>，它会跳转到 `board/scoreboard/`。
不要直接双击 `index.html`：ES 模块和 `fetch` 在 `file://` 下会被浏览器拦截。

### 为什么榜单在 `/board/scoreboard/`

XCPCIO 把 `/` 这条路由写死成它自己的比赛列表页（会请求 `index/contest_list.json`），
只有非 `/` 的路径才会渲染榜单组件。所以榜单放在 `board/scoreboard/`，
与插件自身 `contest/<id>/scoreboard/xcpcio-plus` 的形态一致；`/` 只做跳转。

## 结构

| 路径 | 说明 |
| --- | --- |
| `index.html` | 入口，跳转到 `board/scoreboard/` |
| `board/scoreboard/index.html` | 生成物，页面外壳与 `templates/xcpcio_plus_board.html` 一致 |
| `templates/index.html` | 页面模板（改动这里，再跑 `node build.mjs`） |
| `page.css` | Hydro 外壳样式（榜单本体样式在 `assets/enhanced.css`） |
| `cdp/data-source.js` | CDP 文件 → 榜单数据（排名仍由上游引擎在浏览器里算） |
| `cdp/zip.js` | 浏览器端解压 ZIP（`DecompressionStream`，无依赖） |
| `data/contest.json` | 构建时生成、页面直接读取的数据 |
| `assets/` | 上游构建产物（XCPCIO + 插件补丁 + 校徽），未改动 |

## 许可

`assets/` 内的 XCPCIO 代码保留其 MIT 许可（见 `assets/XCPCIO-LICENSE.txt`）。
