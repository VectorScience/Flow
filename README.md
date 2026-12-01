# Flow Reader

Flow Reader 是一款在浏览器中使用的多格式电子书阅读器。你可以把 EPUB 和 PDF 放进同一个书架，在多个标签页中阅读，重新打开时接着上次的位置读。

## 支持的格式

**EPUB** 支持书内搜索、高亮和笔记，也可以调整字体、字号和主题。

**PDF** 保留原始版式，可以翻页和缩放。有可选文字的 PDF 支持书内搜索、高亮和笔记。纯图片扫描版可以逐页阅读。

后续可考虑加入 MOBI、AZW3、FB2 和 CBZ。

## 在本机运行

准备 Node.js 22.12 或更高版本，以及根目录 `package.json` 中指定版本的 pnpm。在仓库根目录安装依赖，然后启动阅读器。

```sh
pnpm install
pnpm --filter @flow/reader dev
```

打开 [本机阅读器](http://localhost:7127)，从书架导入 EPUB 或 PDF，也可以把文件拖进窗口。书架的「导出」可以保存备份，随后可通过「导入」恢复。日常阅读和本机备份无需注册。

要同时运行阅读器和介绍网站，在仓库根目录执行 `pnpm dev`。介绍网站使用端口 7117。

## 开启账号同步

运行自己的实例时，将 `apps/reader/.env.local.example` 复制为同目录下的 `.env.local`，填入你自己的 Supabase 项目 URL 和可发布密钥。在该项目中启用电子邮件登录，并将阅读器地址加入允许的身份验证重定向地址。

登录同一个账号后，EPUB 和 PDF 的书架记录、阅读进度和标注都可在设备间同步。书籍原件由你决定是否上传。在书架选择文件并点击「上传原件」后，另一台设备可以下载并打开同一份文件。

在托管平台或 Docker 构建环境中，将真实项目引用放在部署平台的 `FLOW_SUPABASE_PROJECT_REF` 中，并配置同一项目的 `NEXT_PUBLIC_SUPABASE_URL` 和 `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`。这些值由构建环境提供。数据库管理命令仍使用本地配置。

### 配置数据库

将 `supabase/binding.json` 复制为 `supabase/.local/binding.json`，填入你的项目引用和名称。将用于管理项目的 `SUPABASE_ACCESS_TOKEN` 和 `SUPABASE_DB_PASSWORD` 存在仓库根目录的 `.env.supabase.local`。这两份本地配置用于核对部署目标与身份。

先确认绑定和访问权限，再关联项目并预览需要应用的迁移。

```sh
pnpm supabase:check
pnpm supabase:verify
pnpm supabase:link
pnpm supabase:push-preview
```

确认预览对应你的项目后，执行 `pnpm supabase:push` 应用迁移。

## 错误上报

浏览器端可通过 `NEXT_PUBLIC_SENTRY_DSN` 配置 Sentry。服务器端可通过 `SENTRY_DSN` 使用自己的地址。这两项均留空时，错误上报关闭。

## 致谢

感谢 [pacexy](https://github.com/pacexy) 创建的 [Flow](https://github.com/pacexy/flow)，以及参与开发的贡献者。也感谢原项目使用的以下开源工具和服务。

- [Epub.js](https://github.com/futurepress/epub.js/)
- [PDF.js](https://mozilla.github.io/pdf.js/)
- [React](https://github.com/facebook/react)
- [Next.js](https://nextjs.org/)
- [TypeScript](https://www.typescriptlang.org)
- [Vercel](https://vercel.com)
- [Turborepo](https://turbo.build/repo)

## 许可证

本项目基于 Flow 的源码。2026 年 12 月 1 日更新了阅读体验与导航，并加入了可单独选择是否上传书籍原件的账号同步。本项目沿用 [AGPL-3.0](LICENSE)。内置的 epub.js 保留其 [BSD-2-Clause 许可证](packages/epubjs/license)。
