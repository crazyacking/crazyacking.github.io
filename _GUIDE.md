# Dylan Jiang's blog：预览、修改和上线

这是 `crazyacking/crazyacking.github.io` 的维护指南。以下命令均在当前仓库根目录（`_GUIDE.md` 所在目录）执行。
Jekyll 根据 `_posts` 自动生成首页、归档、标签和搜索索引。简历在同一仓库中，路径是 `/cv/`。

## 先看效果

`_preview/` 是随 Git 仓库提供的静态快照。在 Finder 中打开 `_preview/index.html`（博客首页）或 `_preview/cv/index.html`（简历），无需启动服务。默认头像来自 GitHub，加载时需要网络。

快照不会随源文件自动更新。要查看本地修改，请按下方[实时预览](#可选修改后实时预览)的步骤启动 Jekyll。它默认生成 `_site/`，不要提交该目录，也不要直接用它覆盖 `_preview/`。更新快照后，请先验证本地打开时样式、导航和搜索正常，再提交 `_preview/`。

## 修改内容

- 简历：编辑 `cv/index.md` 中的 `display_name`、`description`、`links` 和下方的 Markdown。把工作、教育经历写在 `{% endcomment %}` 后面。这里的项目介绍是根据公开资料整理的草稿，请核对后发布。
- 头像：把照片放在 `assets/images/me.jpg`，改成 `portrait: /assets/images/me.jpg`；不想用照片就删除 `portrait` 那一行。
- 博客名、作者和站点描述：编辑 `_config.yml` 顶部的 `title`、`author` 和 `description`。样式在 `assets/zhihan.css`，导航在 `_layouts/journal.html`。
- 新文章：例如创建 `_posts/2026-12-30-first-note.md`，日期改为实际发布日期。现有文章的文件名和 `categories` 会影响网址，不要随意改动。

```markdown
---
title: 第一篇技术笔记
description: 一句话概括这篇文章。
tags: [Go, 数据库]
---

在这里用 Markdown 写正文。
```

仓库是公开的。注释、未合并的分支和文件历史也可能被看到，不要提交私人简历原件、住址、证件或不想公开的联系方式。

## 可选：修改后实时预览

本地实时预览需要 Ruby 3.3 和 Bundler。只发布到 GitHub Pages 则无需在本机安装它们。

```sh
bundle config set --local path vendor/bundle
bundle install
bundle exec jekyll serve
```

打开 `http://127.0.0.1:4000/` 和 `http://127.0.0.1:4000/cv/`。改过 `_config.yml` 后要重新启动服务。

## 可选：回归测试

完成上面的 `bundle install` 后，在仓库根目录用 Node.js 和 Playwright 运行浏览器测试。只需在首次运行时执行前两行。测试在临时目录构建，不会往博客里发布测试文章。

```sh
npm install --prefix _tests --no-save playwright@1.65.0
_tests/node_modules/.bin/playwright install chromium
bundle exec node --test _tests/blog.test.cjs
```

测试覆盖带符号的命令搜索、键盘操作、索引加载失败后重试、标签书签和禁用 JavaScript 时的导航。其他浏览器安装后可用 `TEST_BROWSER=webkit` 或 `TEST_BROWSER=firefox` 运行同一命令。

## 发布到原仓库

1. 先登录 GitHub，进入[仓库的 Pages 设置](https://github.com/crazyacking/crazyacking.github.io/settings/pages)，确认当前发布源。目标是从分支发布：`Deploy from a branch`、`master`、`/ (root)`。如果已如此设置，不用更改。如果另有自定义工作流，请先核实原用途。
2. 使用 GitHub Pages 默认地址 `https://crazyacking.github.io/`。保持 `Custom domain` 为空，仓库根目录不需要 `CNAME` 文件。
3. 在终端进入本地分支，检查变更。若 Git 尚不能向 GitHub 推送，先运行 `gh auth login`，选择 GitHub.com、HTTPS 和浏览器登录，确认用 `crazyacking` 账号授权 Git。

```sh
git status -sb
git add .gitignore Gemfile _config.yml _layouts _includes _posts _preview _tests assets about archives tag tags cv search.xml
git diff --cached --stat
```

确认分支是 `preview/blog-cv`，列出的内容都可以公开，再执行：

```sh
git commit -m "Refresh the blog and add a Markdown CV"
git push -u origin preview/blog-cv
```

4. 在 GitHub 上打开[分支对比页](https://github.com/crazyacking/crazyacking.github.io/compare/master...preview/blog-cv)，确认 `base: master`、`compare: preview/blog-cv`，点 `Create pull request`。核对内容后点 `Merge pull request`。仅推送预览分支不会替换从 `master` 发布的站点。
5. 到仓库 `Actions` 等 Pages 部署成功，再打开[博客首页](https://crazyacking.github.io/)，点[简历](https://crazyacking.github.io/cv/)。最后可在 GitHub 个人主页的 `Edit profile → Website` 更新入口。

以后可以直接在 GitHub 网页编辑 `cv/index.md`，或用 `Add file → Create new file` 新建 `_posts/年-月-日-短标题.md`。提交到发布分支后会重新构建。

参考：[GitHub Pages 发布源](https://docs.github.com/zh/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) · [域名管理](https://docs.github.com/zh/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site) · [Jekyll 发文](https://docs.github.com/zh/pages/setting-up-a-github-pages-site-with-jekyll/adding-content-to-your-github-pages-site-using-jekyll)
