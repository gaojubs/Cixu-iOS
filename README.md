# 词序 · Cixu for iOS

一款可以离线使用的英语词汇学习应用。每组五个词，先看单词和例句，判断后停留在释义页。点「继续」再翻页，也可以退回上一个词改判。

<p>
  <img src="docs/Cixu-tide-light.png" width="30%" alt="潮汐背景下的学习首页">
  <img src="docs/Cixu-iris-dark.png" width="30%" alt="流光背景下的深色首页">
  <img src="docs/Cixu-Wallpapers.png" width="30%" alt="设置中的五款背景">
</p>

以上是浏览器预览。iPhone 版使用 SwiftUI 系统控件，在支持的系统上启用 Liquid Glass。

## 从一组单词开始

- **学习与复习**分别记录进度。选「熟」可将长期掌握的词移出复习队列，之后仍能在词库里找到它们。
- **例句查词**支持点按陌生词、查看词性与释义、一键加入单词本。刚添加的词可以撤销。答题前会隐藏目标词的释义。
- **高考阅读**内置 3,039 个词条，参考北京及其他地区的真题和模拟卷。词条、双语例句、词典和预合成读音随项目提供。
- **个性化**提供冰蓝、潮汐、朝霞、雪岭和流光五款背景，可跟随系统切换明暗模式，支持调节触感。
- **桌面组件**包括今日进度、随身单词和七日足迹。小组件和备选桌面图标需要独立安装包。

## 本地运行

建议使用 Node.js 24 LTS（24.3 或更高的 24.x 版本）和 npm。在仓库根目录执行以下命令。

```sh
npm ci
npm start
```

在同一局域网中，用安装了兼容 Expo SDK 58 的 Expo Go 的 iPhone 扫描项目根目录生成的 `iPhone-QR.png`。启动脚本使用 8082 端口。Windows 也可以双击 `Start-iPhone.cmd` 启动。只想看浏览器预览时运行 `npm run web`。

### 导入自己的词库

在「设置 → 添加或导入单词 → 从文件导入」中选择文件。支持 CSV、TSV 和 JSON。以下 CSV 使用 UTF-8 编码，第一行是列名。

```csv
word,meaning
estuary,n. 河口
converge,v. 汇聚
```

学习记录保存在本机。换设备或换安装包之前可以用「导出备份」保存 JSON。「从备份恢复」会替换当前进度。

## 开发与验证

```sh
npm test
npm run check:ios
npm run export:ios
```

最后一条命令导出 iOS JavaScript 包和资源。要生成可以签名的 IPA，需使用配备 Xcode 的 macOS 构建环境。

| 目录 | 内容 |
| --- | --- |
| `src/` | 页面、手势、查词、朗读与学习流程 |
| `shared/` | 调度器、导入解析和存储逻辑 |
| `assets/` | 词条、字典、音频、背景及来源说明 |
| `modules/cixu-widgets/`、`widgets/` | 原生桥接、WidgetKit 扩展和 Expo 配置插件 |
| `tests/` | 学习状态、撤销、数据兼容与界面行为测试 |

### 独立构建

本仓库使用示例标识 `org.example.cixu`、独立链接协议 `cixu-community`，默认禁用远程更新。为自己的设备构建时，先将以下文件中的 `org.example.cixu` 统一替换成自己的 Bundle ID，同时保留相应的 `group.` 前缀和 `.widgets` 后缀。

- `app.json`
- `modules/cixu-widgets/ios/SharedWidgetFile.swift`
- `widgets/Widgets.entitlements`
- `scripts/altstore-ios.sh`

在 macOS 上安装依赖后运行 `npx expo prebuild --platform ios`，再执行 `bash scripts/altstore-ios.sh`。构建产物位于 `build/`，其中 `Cixu-Icons.ipa` 仅含主应用，`Cixu.ipa` 同时包含 WidgetKit 扩展。安装时仍需有效的个人签名。扩展与主应用需要共用同一个 App Group。

## 许可

词序原创程序采用 [MIT + NO CLAUDE（MITNC-1.0）](LICENSE)。协议第 2 条排除 Anthropic、关联方及条款明确列出的相关主体。其他使用者可按协议使用、修改和商用，分发时须保留许可声明与排除条款。完整条件以英文原文为准。

这是限制特定主体的源码可用许可。参见[许可模板及说明](https://github.com/the-shop/mitnc)和 [Open Source Definition 第 5 条](https://opensource.org/osd)。

上游代码及独立的数据、例句和语音资源各按其原有许可提供。请阅读[第三方许可与署名](THIRD_PARTY_NOTICES.md)。
