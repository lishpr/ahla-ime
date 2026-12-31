# 词库来源与开源协议说明

本 Demo 的 `raw_dicts/` 与编译产物 `data/` 使用了以下开源词库：

1. **雾凇拼音（`iDvel/rime-ice`）**
   - 文件：`cn_dicts/8105.dict.yaml`、`cn_dicts/base.dict.yaml`
   - 协议：**GPL-3.0**
   - 用途：高质量简体中文单字表与日常词库（含语料词频权重）

2. **吴语协会式上海话输入方案（`wugniu/rime-yahwe_zaonhe`）**
   - 文件：`yahwe_zaonhe.dict.yaml`
   - 用途：默认的**无声调吴语协会式（`yahwe`）**读音标注表（不使用 `q`/`x` 与数字声调，清浊分明，入声用 `-h`）

3. **上海吴语拼音输入方案（`NGLI/rime-wugniu_zaonhe`）**
   - 文件：`wugniu_zaonhe.dict.yaml`
   - 协议：**GPL-3.0**（其中部分词频源自 Verbavia CC0-1.0）
   - 用途：备选吴语学堂（`wugniu`）单字读音表

4. **OpenCC 简繁转换表（`BYVoid/OpenCC`）**
   - 文件：`STCharacters.txt`
   - 协议：**Apache-2.0**
   - 用途：将简体中文单字精确映射至繁体，以实现 `yahwe_zaonhe` 对常用 8,105 字的高覆盖自动注音

5. **Pinyin2Hanzi 统计二元语言模型（`letiantian/Pinyin2Hanzi`）**
   - 文件：`Pinyin2Hanzi/data/hmm_transition.json`
   - 协议：**MIT**
   - 用途：编译为轻量 `data/bigram_lm.tsv`（字符边界转移概率），显著提升长句切词与同音字消歧准确率

6. **Rime 五笔画码表（`rime/rime-stroke`）**
   - 文件：`raw_dicts/stroke.dict.yaml`
   - 协议：**LGPL-3.0**
   - 用途：提取单字首笔画（横 `h` / 竖 `s` / 撇 `p` / 捺 `n` / 折 `z`）写入 `native/data/shanghai_ime.sqlite`，用于 iOS 键盘下拉候选抽屉按首笔画筛选汉字

7. **Rime Octagram 词级语言模型（`lotem/rime-octagram-data`，已停用保留记录）**
   - 曾测试 `zh-hans-t-essay-bgw.gram`（约 196 MB）；实测 23 句无歧义现代口语对照中，`essay-bgw`（繁转简书面语语料）仅 **19/23**，低于 `librime` 无 `.gram`（**21/23**）和 `Pinyin2Hanzi`（**22/23**），因此原生 App 已移除该模型（包体立减 196 MB），改为把 MIT `Pinyin2Hanzi` `bigram_lm`（约 1.2 MB）打包进 `native/data/shanghai_ime.sqlite` 做 Swift 端候选重排。

> **商业化 / 闭源提示**：上述词库包含 **GPL-3.0** 协议内容。用于本开源/本地原型 Demo 没有问题；若未来打算以闭源 App 上架 App Store，请在发布前替换成 MIT / Apache-2.0 / CC0 或自建合规词库。
