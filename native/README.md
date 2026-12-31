# Shanghai IME — Route A Native Architecture (iOS)

本目录是 **路线 A（Headless `librime` 底层解码 + 原生 SwiftUI/UIKit Ruby UI & 沪语映射层）** 的原生工程。

核心原则：
- **底层普通话解码**：交给预编译的 `librime`（`ghostflyby/librime-xcframework` `1.18.0-pack.0.0.0`）+ 轻量 `Pinyin2Hanzi` 2-gram 重排（已停用 196 MB `zh-hans-t-essay-bgw.gram`：23 句口语基准中 `essay-bgw` 仅 19/23，无 `.gram` 为 21/23，`Pinyin2Hanzi` 为 22/23）。
- **沪语特色与产品灵魂**：全部保留在 [`ShanghaiLayer`](./ShanghaiLayer) 模块里，确保**每一个候选词（包括纯普通话词）上方都能显示吴语协会式（`yahwe_zaonhe`）无声调沪语注音（Ruby）**。

## 目录结构

```text
native/
├── rime-data/                  # Rime schema（仅 in/ing、en/eng 模糊音 + 简拼/混拼）及自建词表
├── rime-prebuilt/build/        # 预编译 Rime 二进制词表（~17 MB，免真机首次部署编译）
├── data/
│   └── shanghai_ime.sqlite     # 3.9 MB 只读 SQLite（映射、吴协注音、地标、2-gram、首笔画）
├── ShanghaiLayer/              # 纯 Swift Package（映射、重写、注音、后处理、单元测试）
└── ShanghaiIMEApp/             # XcodeGen 配置、Host App 与 Custom Keyboard Extension
```

## 常用命令

```bash
# 重新导出词库与 SQLite（修改 src/data/ 或 data/yahwe_*.tsv 后）
node scripts/export_native_assets.mjs && python3 scripts/build_sqlite.py

# 运行 Swift 沪语层单元测试
cd native/ShanghaiLayer && swift test

# 生成 Xcode 工程
cd native/ShanghaiIMEApp && xcodegen generate
```

> 若未来打算闭源上架 App Store，请先将 GPL-3.0 上游词库替换为 MIT / Apache-2.0 / CC0 或自建合规词库（详见 [../data/ATTRIBUTION.md](../data/ATTRIBUTION.md)）。
