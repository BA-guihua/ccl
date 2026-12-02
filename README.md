# 蔚蓝档案｜日服出场率查询与 Excel 生成器

首页可查询学生出场率。点「生成 Excel」进入就业统计页，按日服实装顺序选择首尾学生，设置特殊场次规则，然后下载含「正表」和「排名」的工作簿。访客用浏览器即可查询和导出。Excel 在浏览器生成，特殊规则保存在当前浏览器。

## 发布到 GitHub Pages

1. 解压，将包内文件上传到一个公开 GitHub 仓库的 `main` 分支根目录。随包文件总数少于 100，可用网页一次上传。确认能在仓库中打开 `.github/workflows/pages.yml`，并看到 `pipeline/` 和 `site/`。
2. 在仓库的 **Settings → Pages → Build and deployment** 中，将 **Source** 设为 **GitHub Actions**。
3. 在 **Actions → 同步数据并发布 GitHub Pages** 点击 **Run workflow**，选择 `main` 并运行。完成后，通过部署任务里的地址打开网站，通常是 `https://用户名.github.io/仓库名/`。

如使用 GitHub Desktop，把解压后的文件复制到新仓库目录后提交并发布，可一次带上工作流和所有数据文件。仓库需允许工作流推送快照到 `main`。访客可直接打开生成器子页 `/仓库名/excel/`。配置参考 [GitHub Pages 自定义工作流](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)。

## 数据更新

- GitHub Actions 每两小时检查一次上游。网页的刷新按钮读取站点已发布的快照。发布者也可在 Actions 手动检查，或在 `recompute` 输入赛季文件名，例如 `JP/20260930.db`，重算该期。
- 新版先在临时目录计算。两份 SQLite、已结算季数和大决战护甲覆盖通过检查后才发布。赛季榜单不齐或同步失败时，网站沿用上次完整快照并显示失败信息。
- 查询和 Excel 共用 `site/data.js`。特殊规则遇到查询页未收录的低使用率记录时，生成器从 `site/snapshot/full/` 读取对应年份，再查该期数据。该期明细暂缺或学生实际没有出场记录时，界面会说明原因。
- 包内附 93 期出场率和完整例外明细。同步时间代表上次成功检查，最新赛季代表可统计覆盖。赛季进行中时，这两项可以不同。
- 数据来自 [Yuzu Trends 公共数据接口](https://yuzutrends.app/developers) 与 [Plana Stats](https://www.plana-stats.com/)。学生游戏资料及头像来自 [Schale DB](https://schaledb.com/)，权利归游戏权利方。另见 [Yuzu Trends 数据来源](https://yuzutrends.app/source)。JSZip 的许可证随库分发。

## Excel 规则

- 首尾学生均计入，统计覆盖已发布的全部日服总力战和大决战。默认使用率严格大于 20% 才计入。
- 特殊规则以学生、赛季护甲、分段为单位，可分别选择正表打勾、计入次数、计入平均。同一期大决战多种护甲的次数合计为一次。
- 同一分段只出场一期时，平均值及其名次留空。各指标单独排名，空值不参与。正表回填前四名专属字体色，使用率超过 100% 的数据条显示为红色。
- 活动赠送学生的历史实装日采用 [Yuzu Trends 活动首开时间](https://yuzutrends.app/developers#events)。原表的主观角色定位和个人备注由作者填写，公开版保留相应位置。

## 本地预览与 SQLite

如需本地预览，可在解压后的目录启动静态文件服务。

```sh
python -m http.server 8769 --directory site
```

打开 [本地预览](http://127.0.0.1:8769/) 即可使用随包数据。网页导出通过浏览器读取模板文件，需要通过 HTTP 或 HTTPS 打开。

`pipeline/seed/usage.sqlite3` 可由其他软件通过 SQLite 只读打开。查询入口为 `v1_student_usage`，以 `student_id`、`battle_id`、`bracket` 标识记录，`total_pct`、`own_pct`、`own_share_pct` 均按百分数保存。赛季和数据版本分别在 `battle` 与 `snapshot`。这里的统计与查询页口径一致，低使用率的完整补充明细在 `site/snapshot/full/`。

开发者可以通过 `python pipeline/build.py` 用现有 SQLite 重建静态页面数据。若需联网更新，先安装 `pipeline/requirements.txt`，再执行 `python pipeline/build.py --sync --full`。
