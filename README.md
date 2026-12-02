# Flow Reader

Flow Reader 是一款多格式电子书阅读器。你可以把 EPUB 和 PDF 放进同一个书架，在多个标签页中阅读，重新打开时接着上次的位置读。

## 安装 Windows、macOS 和 Android 版

安装包发布在 [GitHub Releases](https://github.com/VectorScience/Flow/releases)。Windows 支持 x64，macOS 同一个安装包支持 Apple 芯片和 Intel，Android 支持 Android 8.0 及以上版本。装好后可以离线导入和阅读。需要跨设备阅读时，可以在「设置 → 同步」用网页版同一个账号登录。

Windows 正式版和经 Apple 公证的 macOS 正式版会自动下载更新，可选择重启或退出应用时安装。桌面版也可以在「设置 → 应用更新」主动检查。未经公证的 macOS 安装包需要手动下载更新，首次打开可能需要在「系统设置 → 隐私与安全性」中放行。Android 交给系统确认安装，首次更新时可能需要在系统设置里允许 Flow Reader 安装更新。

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

## 构建和发布 App

在 GitHub Actions 运行 **Native apps** 可以下载三平台的测试安装包。公开仓库使用标准运行机器时，构建免费。测试包关闭自动更新。也可在本机先运行 `pnpm --filter @flow/reader build:native`，再在 `native/desktop` 中执行 `npm ci` 和 `npm run package -- --win --x64` 或 `npm run package -- --mac --universal`。Android 需要 JDK 17、Gradle 8.14.3、Android SDK 36 和 Build Tools 36.0.0，构建命令为 `gradle -p native/android :app:assembleDebug`。

正式版本号以 `native/desktop/package.json` 为准。首次发版配置以下 GitHub Actions secrets，再推送 `v1.0.0` 标签。只有三平台的安装包齐备后，发布才会对外可见。

在 GitHub Actions 的仓库变量中配置 `FLOW_SUPABASE_PROJECT_REF`、`NEXT_PUBLIC_SUPABASE_URL` 和 `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`。三个值应对应网页版使用的同一个 Supabase 项目。

| 用途                       | GitHub Actions secrets                                                                                                                      |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 桌面更新签名               | `FLOW_DESKTOP_UPDATE_SIGN_KEY`，Ed25519 私钥 PEM 的 Base64                                                                                  |
| macOS 签名                 | `FLOW_MAC_CSC_LINK`，Developer ID Application `.p12` 的 Base64，以及 `FLOW_MAC_CSC_KEY_PASSWORD`                                            |
| macOS 公证                 | `FLOW_MAC_NOTARY_KEY`，App Store Connect `.p8` 的 Base64，以及 `FLOW_MAC_NOTARY_KEY_ID`、`FLOW_MAC_NOTARY_ISSUER`                           |
| Android APK 签名           | `FLOW_ANDROID_KEYSTORE`，Android 密钥库的 Base64，以及 `FLOW_ANDROID_STORE_PASSWORD`、`FLOW_ANDROID_KEY_ALIAS`、`FLOW_ANDROID_KEY_PASSWORD` |
| Windows 安装包签名（可选） | `FLOW_WIN_CSC_LINK` 和 `FLOW_WIN_CSC_KEY_PASSWORD`。未签名安装包可能触发 Windows 的提示                                                     |

可用 `openssl genpkey -algorithm Ed25519 -out flow-update-key.pem` 创建桌面更新密钥。Android 密钥库可用 Android Studio 的 **Generate Signed Bundle / APK** 创建。请把两份密钥存到安全位置备份，以便以后继续给已安装的版本发布更新。macOS 的 Developer ID 需要 Apple Developer Program 会员资格。macOS 的签名和公证凭据全部留空时，发布供手动安装和更新的 Mac 安装包。

## 开启账号同步

运行自己的实例时，将 `apps/reader/.env.local.example` 复制为同目录下的 `.env.local`，填入你自己的 Supabase 项目 URL 和可发布密钥。在该项目中启用电子邮件登录，并将阅读器地址加入允许的身份验证重定向地址。

登录同一个账号后，EPUB 和 PDF 的书架记录、阅读进度和标注都可在设备间同步。书籍原件由你决定是否上传。在书架选择文件并点击「上传原件」后，另一台设备可以下载并打开同一份文件。

在 App 的「设置 → 同步」选择「创建账号」，填写邮箱和密码，再把收到的邮件验证码填回 App。已经用邮件链接注册的用户，可以在网页版「设置 → 同步」为原有账号设置密码，再用同一个邮箱和密码登录 App。登录后，可以选择「把这台设备的本地书库复制到我的账号」，合并登录前导入的书籍及阅读数据。

自托管实例需开启邮箱注册和邮箱验证，并运行 `pnpm supabase:configure-app-registration`。该命令为 App 注册邮件加入验证码，并保留现有的网页版确认邮件。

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
