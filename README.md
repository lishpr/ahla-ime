# 沪语拼音 (ahla-ime)

**普通话拼音 → 上海话**跨语言输入法（含Web 交互原型与iOS 原生键盘 App）。

直接按你最习惯的普通话拼音输入（支持全拼、首字母简拼、`jintzhongw` 混拼、`in/ing` & `en/eng` 模糊音、以及「洗了个澡」这类离合词中插虚词），输出地道上海话用字，并在**每一个候选词（包括纯普通话词）上方标注无声调吴语协会式（`yahwe_zaonhe`）沪语拼音**。

## 界面预览

| 沪/普/异三色候选与入声贴士 | 简拼+全拼混打与 `gh` 贴士 | 下拉抽屉与左侧五笔画筛选 |
| --- | --- | --- |
| <img src="docs/screenshots/ios-buhao.jpg" alt="输入 bu hao 显示勿好、不好与推板，附入声贴士" width="280" /> | <img src="docs/screenshots/ios-mixed-pinyin.jpg" alt="输入 j t x wu chu qu wan 输出今朝下半天出去白相并提示 gh 浊音" width="280" /> | <img src="docs/screenshots/ios-drawer-strokes.jpg" alt="输入 w m yao la cha tou 展开候选抽屉与左侧五笔画筛选" width="280" /> |

## 核心特点

- **全候选吴语协会式注音（Ruby）**：不用 `q`/`x` 和数字声调，清浊分明，入声用 `-h`；遇到 `gh`、`-h`、浊音等特征音时才在候选下方轻提示。
- **普通话体验优先**：集成雾凇拼音（`rime-ice`）15.8 万词库 + MIT `Pinyin2Hanzi` 轻量 2-gram 语言模型，保证普通话长句切词顺手。
- **上海本地特色词库与规则**：
  - 虚词上下文保护与拆分：`我和你 → 我搭侬`、`给我 → 拨我`、`我在看球 → 我勒海看球`、`一点钟` 时间保护等。
  - 离合词重写：`洗了个澡 → 汏了个浴`、`睡了个觉 → 困了个觉`、`打了个车 → 拉了部差头` 等。
  - 上海地标、商业、学校词库（如 `华师大二附中`、`二号线`、`徐家汇`、`七宝中学`、`光明邨`）及上海申花词库。
  - 沪词直输混打（如 `yila → 伊拉`、`aosao → 豪𢶀 / 奥扫`）。
- **三种模式**：`转换沪语` / `提示沪语` / `纯普通话`。
- **iOS 原生键盘体验**（100% 离线，无需 App Groups，免费个人 Apple ID 即可真机运行）：
  - 微信输入法风格内联拼音（`setMarkedText`）+ 浅灰毛玻璃深色键帽 + 系统蓝功能键。
  - 候选下拉抽屉左侧五笔画筛选（`一 / 丨 / 丿 / 丶 / 乛`）。
  - 26 键上划输入数字/常用符号、符号页长按原生尺寸毛玻璃备选弹窗（支持滑选与松手点击）、长按连删退格键。

## 目录结构

```text
.
├── index.html, styles.css, serve.mjs   # 零依赖 Web 原型 Demo
├── src/                                # Web 输入法引擎、词库与 UI
├── tests/engine.test.mjs               # Web 单元测试
├── data/                               # 编译后的 TSV 词库与 ATTRIBUTION.md
├── scripts/                            # 词库导出与 SQLite 构建脚本
└── native/
    ├── data/shanghai_ime.sqlite        # 3.9 MB 只读沪语映射/注音/2-gram/首笔画库
    ├── rime-data/                      # Rime schema 与自建词表（申花/地标/沪词直输）
    ├── rime-prebuilt/build/            # 预编译 Rime 二进制词表（17 MB，真机零等待加载）
    ├── ShanghaiLayer/                  # 纯 Swift Package（映射、重写、注音、后处理）
    └── ShanghaiIMEApp/                 # iOS Host App + Custom Keyboard Extension（XcodeGen）
```

## 快速开始

### 1. 运行 Web 原型 & 测试

需要 Node.js（零第三方 npm 依赖）：

```bash
npm test          # 运行单元测试
npm start         # 启动本地 Demo 服务
```

### 2. 运行 Swift 沪语层测试

```bash
cd native/ShanghaiLayer
swift test
```

### 3. 构建 iOS 原生 App & 键盘（免费个人 Apple ID 可用）

需要完整 **Xcode** 与 **XcodeGen**（`brew install xcodegen`）：

```bash
cd native/ShanghaiIMEApp
xcodegen generate
open ShanghaiIMEApp.xcodeproj
```

1. 在 Xcode 中选中 `ShanghaiIMEApp` 和 `ShanghaiKeyboard` 两个 Target，在 **Signing & Capabilities** 选择你的 Personal Team（如需，顺便修改 Bundle Identifier）。
2. 连接 iPhone（支持无线配对），按 `⌘R` 运行安装。
3. 在 iPhone 上打开：**设置 → 通用 → 键盘 → 键盘 → 添加新键盘 → 沪语拼音**。

> **说明**：仓库已包含 `native/data/shanghai_ime.sqlite` 和 `native/rime-prebuilt/`，克隆后无需自行下载 `rime-ice` 或重新编译 Rime 表即可直接构建。`RequestsOpenAccess` 默认保持 `false`（纯离线隐私优先；如需开启第三方键盘按键音，需在 `project.yml` 设为 `true` 并在系统设置开启「允许完全访问」）。

## 重新构建词库（可选）

如果修改了 `src/data/` 或 `data/yahwe_*.tsv`：

```bash
node scripts/export_native_assets.mjs && python3 scripts/build_sqlite.py
```

## 开源协议与致谢

本项目采用 **GNU General Public License v3.0（GPL-3.0）** 开源，详见 [LICENSE](LICENSE)。

各开源词库、语言模型及框架来源详见 [data/ATTRIBUTION.md](data/ATTRIBUTION.md)（包含 `iDvel/rime-ice` GPL-3.0、`wugniu/rime-yahwe_zaonhe`、`NGLI/rime-wugniu_zaonhe` GPL-3.0、`BYVoid/OpenCC` Apache-2.0、`letiantian/Pinyin2Hanzi` MIT、`rime/rime-stroke` LGPL-3.0、`ghostflyby/librime-xcframework` BSD-3-Clause）。
