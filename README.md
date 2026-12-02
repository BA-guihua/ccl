# 碧蓝档案 · 学生出场率查询

日服总力战和大决战的学生出场率、开专分布与参考阵容查询。网页包含可离线使用的数据快照。

## 上传到 GitHub

1. 创建一个名为 `ba-usage` 的空仓库，默认分支使用 `main`。解压上传包，把解压后的**内容**上传到仓库根目录。确认 GitHub 上能看到 `index.html` 和 `.github/workflows/update.yml`。
2. 要发布网页，打开仓库 **Settings → Pages**，将 **Source** 选为 **GitHub Actions**。仓库的 Pages 可用性取决于可见性和账号方案。
3. 打开 **Actions → 发布网页与同步数据 → Run workflow**，选择 `main`。发布成功后，可在 **Settings → Pages** 找到网址。若仓库规则禁止 Actions 向 `main` 提交，数据同步步骤会报错。

推送到 `main` 会发布当前快照。定时任务每天约北京时间 11:17 检查上游，同步后由同一次任务发布网页。同步部分失败时，网页会显示待重试信息，Actions 也会标记失败。网页上的「刷新」会重新读取已发布的快照。实时联网检查使用下面的本地服务。

## 本地查看和更新

- 双击 `index.html` 离线查询。
- 安装 Python 后，运行 `启动.bat` 打开本地服务并联网刷新，或运行 `更新数据.bat` 仅更新数据。
- `usage.sqlite3` 可供其他软件只读查询，例如使用 `v1_student_usage`。详见 [同步和 SQLite 说明](预览说明.md)。
- 使用方法与统计口径见 [使用说明](使用说明.md)。

## 数据和素材

赛季统计来自 [Plana Stats](https://www.plana-stats.com/)，学生索引来自 [Yuzu Trends](https://yuzutrends.app/developers)，学生译名和头像素材源自 [SchaleDB](https://schaledb.com/) 及《碧蓝档案》。游戏素材权利归各权利人。公开上传前请确认所含数据和头像的再分发条件。
