<div align="center">

# 纹章助手 · 成长工坊 (EmblemGrowth)

**《火焰纹章：万紫千红》随机成长 · 纯离线种子反解、手动/自动凹点规划与全队培养助手**  
*Air-Gapped Android RNG Seed Solver, Manual/Auto Growth Planner & Team Resource Optimizer for Fire Emblem: Fortune's Weave*

[![Version](https://img.shields.io/badge/Version-v1.2.7-166653?style=flat-square)](#)
[![Platform](https://img.shields.io/badge/Platform-Android%207.0%2B%20(ARM64%20%2F%20x86__64)-15353a?style=flat-square)](#)
[![Tech](https://img.shields.io/badge/.NET%2010-MAUI%20%2B%20LLVM%20AOT%20%2B%20SQLite-512BD4?style=flat-square)](#)
[![Offline](https://img.shields.io/badge/Privacy-0%20Network%20Permissions%20%7C%20100%25%20Offline-d49436?style=flat-square)](#)
[![Bilibili](https://img.shields.io/badge/Bilibili-宣传与实操教程%20BV1xRSMzGEU4-00A1D6?style=flat-square&logo=bilibili&logoColor=white)](https://www.bilibili.com/video/BV1xRSMzGEU4/?vd_source=3f1b37c883f075e67bff904e7ff01680)

**[🇨🇳 简体中文](#-中文说明) · [🌐 English](#-english-documentation) · [🎬 观看宣传与教程视频 (Bilibili)](https://www.bilibili.com/video/BV1xRSMzGEU4/?vd_source=3f1b37c883f075e67bff904e7ff01680)**

---

### 🎬 宣传视频与实操演示 / Promo & Walkthrough Video

[![点击观看 Bilibili 宣传与实操教程视频](docs/assets/promo-cover.png)](https://www.bilibili.com/video/BV1xRSMzGEU4/?vd_source=3f1b37c883f075e67bff904e7ff01680)

> ▶ **[点击上方封面前往 Bilibili 观看完整宣传与实操演示视频（BV1xRSMzGEU4）](https://www.bilibili.com/video/BV1xRSMzGEU4/?vd_source=3f1b37c883f075e67bff904e7ff01680)**  
> *Click the banner above to watch the full demo & hands-on tutorial on Bilibili.*

</div>

---

## 📱 界面预览 / Screenshots

| 手动推演与 3×3 战术矩阵<br>*Manual Workbench* | 全部职业换职筛选对照<br>*Live Class Filter & Compare* | NS2 实机截图离线批量识别<br>*Offline NS2 Batch OCR* | 共享库存与全队资源分配<br>*Team Certificate Optimizer* |
| :---: | :---: | :---: | :---: |
| ![Manual Workbench](docs/assets/ui-manual.png) | ![Class Compare](docs/assets/ui-compare.png) | ![Offline OCR](docs/assets/ui-ocr.png) | ![Team Optimizer](docs/assets/ui-team.png) |

---

# 🇨🇳 中文说明

**纹章助手 · 成长工坊（EmblemGrowth）** 是一款专为《火焰纹章：万紫千红》（*Fire Emblem: Fortune's Weave*）**随机成长模式**打造的 Android 纯离线培养辅助应用。应用**不申请任何联网权限（`0 INTERNET permission`）、不连接游戏主机、不读取或修改游戏存档**——仅凭玩家在游戏内连续 5～6 次升级的面板涨点观测（支持 NS2 实机截图离线批量识别），即可在数秒内穷举 $2^{31}$（21.47 亿）全种子空间锁定唯一成长种子，并提供**纯手动推演手搓**与**自动动态规划凹点**双工作流。

## ✨ 核心特性

1. **21.47 亿全空间秒级种子反解（`v1.2.4` 高性能内核）**
   - 基于上游 [FEFWRNGSolver](https://github.com/rusted-coil/FEFWRNGSolver) 随机数模型，针对 31 位种子空间实现**无硬件除法的 64 位常数倒数精确取模**（消除约 200 亿次整数除法）、首步 Xorshift 复用、保底达成即刻剪枝，以及**零边界检查旋转寄存器 4 路无分支流水线 + SIMD 向量预筛（`Avx2` 8 路 / `AdvSimd` 4 路）**。
   - 安卓端采用 `-c Release` + **Mono LLVM AOT** 原生机器码编译（`libaot-Core.dll.so`）并默认自动跑满设备全核：桌面端 8 线程全空间仅需 **~2 秒**，2 核安卓模拟器无缓存实测 **11.76 秒**，8 核旗舰手机仅需数秒；支持随时暂停、切后台自动保存断点与单处错录/漏考全量诊断。
2. **NS2 16:9 实机截图离线批量识别（「记录 → 截图批量录入」）**
   - 100% 本地离线提取右侧双列翡翠面板金色 `+1 / +2` 字形与局部核对缩略图，低置信度或遮挡格强制标为 `未知 (?)`，**绝不用预测值伪造回填**。
   - 自动检测重复截图、跳级缺口与混入他角色，预览表支持逐格人工修正，确认后一键导入并支持整批分组撤回或另建独立试算档。
3. **独立手动推演工作台（「凹点 → 推演」）**
   - 与自动规划完全独立，完整保留角色每级原始成长预测表（支持 `5 / 10 / 20 / 30 / +10` 级展开，以及 **`加点情况 | 总体数值`** 一键切换）。
   - 支持在任意等级前**手动插入/移除资格考试跳过**（实时展示本次考试最低通过率门槛 `%`，并自动顺延重算后续封顶与战车兵 Lv.35/45、战象兵 Lv.45 技能成长修正）。
   - 支持任意单级展开**同槽位全部职业换职对照**，内置名称搜索、6 大阶位胶囊、九维必涨属性多选、步行/骑乘/仅优于当前范围过滤与多维排序。
4. **全套自动凹点与目标培养引擎**
   - **普通双配置规划（「规划」）**：动态规划求解考试跳过预算 + 备选职业切换次数的最高加权收益路线。
   - **条件凹点（「条件凹点」）**：支持单级、连续与自定义分段（如 `2,1,3`），并排给出**最省资源、综合推荐、极限成长、完美升级**四套策略及预算缺口提示。
   - **零消耗配装对比与资格考试核对（「配装」）**：按已解锁职业与坐骑友好度批量筛选排名，支持实机考试前预演“不考 / 通过 / 未通过”三种分支收益。
   - **目标面板培养（「培养」）**：内置均衡、物理速攻、魔法输出、重装防线四套模板与「必达硬目标」锁定，先消必达缺口再优加权总收益。
5. **多周目、存档分支、共享转职证账本与全队分证（「队伍」）**
   - 支持多周目隔离、正式分支与试算分支分叉、每分支最多 80 个自动检查点 + 关键节点永久标记与整队时间点回溯。
   - **共享库存原子流水账本**：预览和采用路线**零扣证**；仅在实机确认操作时以单次事务原子扣减四阶普通证/战象证并记录流水。单角色撤回仅按原交易 ID 逆向退证，绝不误覆盖队友后续交易；过期路线自动拦截重算。
   - **全队资源分配优化（P12）**：基于分档分组背包动态规划，在共享证书约束下并排输出**保守省证、重点角色优先、全队综合推荐**三套全队分证方案及队友间机会成本说明。

## 🚀 4 步快速上手

1. **建立角色档案**：进入「队伍」选择角色（含全部 64 名角色中文检索与本地头像）、当前职业、坐骑与友好度、起始等级（填第一次观测升级前的等级）及篇章保底（第 3 部前有保底角色为“至少 2 项”，第 3 部为“无保底”）。
2. **录入 5～6 次连续升级**：在「记录」页手点 3×3 九宫格（切换 `未涨 / +1 / +2 / 未知`），或点击 **「截图批量录入」** 导入 NS2 实机升级结算截图（观测期间需保持职业、坐骑、成长率不变，不穿插考试且属性未封顶）。
3. **秒级反解锁定种子**：进入「凹点 → 反解」点击 **「全量反解」**。找到唯一候选后，根据你实机当前是否读档选择「已读档，回到观测前」或「保留升级，继续培养」。
4. **手搓推演或自动执行**：喜欢自己排轴可进入 **「推演」** 查看逐级原始涨点、对照全职业涨点并手动插考；希望一键求最优解可进入 **「规划 / 条件凹点 / 培养」** 采用路线，回「首页」按实机做一步、点一次底部大按钮确认（做错可随时一键安全撤回）。

## 🏗️ 技术架构与目录结构

- **`src/Core/`**：纯 C# 跨平台领域与算法核心（无平台耦合）。
  - `src/Core/Upstream/`：上游 MIT 授权的 [FEFWRNGSolver](https://github.com/rusted-coil/FEFWRNGSolver/tree/c6c63e04b1d83c6eadfdbf649561e00a22a7cf22) 原始随机数、成长率与主数据实现（保持未修改作为精确性基准）。
  - `FastSolver.cs` / `Engine.cs` / `ObservationGuide.cs` / `Recovery.cs`：高速无除法 4 路/SIMD 种子反解、断点续算、补录前缀复用与错录诊断。
  - `ManualPlanner.cs` / `PanelPlanner.cs` / `GoalPlanner.cs` / `OutfitPlanner.cs` / `TrainingPlanner.cs` / `TeamOptimizer.cs` / `ScreenshotRecognizer.cs`：手动推演、面板规划、条件凹点、配装排名、目标培养、全队分组背包分证与离线字形模板 OCR。
- **`src/App/`**：`.NET 10 MAUI` Android 宿主 + 本地内联 `WebView` 界面 + Android 原生 `SQLite (WAL + FULL synchronous)` 持久化存储 + SAF 本地备份导入导出与多图选择器（`CSP default-src 'none'`，彻底阻断一切外部网络加载）。
- **`tests/`**：零外部测试框架依赖的 C# 穷举/基准回归集（`1,230+` 项断言与暴力真值对照）+ Playwright 移动端全流程集成回归（`tests/mobile.cjs`）+ MuMu 独立包隔离测试脚本。
- **`tools/`**：一键核心校验、Release + LLVM AOT 多架构 APK 打包签名校验、NS2 实机 OCR 校验与模拟器回归脚本。
- **`docs/`**：完整设计计划（[开发分工与验收计划](docs/开发分工与验收计划_P4-P12.md)、[P9～P12 开发交接](docs/P9-P12_开发交接与提示词.md)）、[版本验收记录](docs/验收.md) 与 [发行及许可核对](docs/发行与许可核对_v1.0.0.md)。

## 🛠️ 本地构建与自动化验证

环境要求：`.NET 10 SDK`（含 `maui-android` 工作负载）、`JDK 21`、`Android SDK Platform 36`（Build-Tools `36.0.0`），以及 `Node.js >= 22.13`（用于前端集成测试）。若使用独立工具链目录，可通过环境变量 `EMBLEM_TOOL_ROOT` 指定。

```powershell
# 1. 安装 MAUI Android 工作负载（首次配置环境时执行）
dotnet workload install maui-android

# 2. 运行核心算法回归 + 21.47 亿全空间反解与错录诊断校验
./tools/check.ps1 -Full -Diagnostics

# 3. 运行移动端 WebView + SQLite 全流程集成回归与 NS2 实机截图 OCR 校验
node tests/mobile.cjs
node tools/ocr-ns2-check.cjs --preset 0

# 4. 构建 Release + LLVM AOT 安装包（自动校验签名指纹、16 KB 对齐、零联网权限与 64 头像哈希）
./tools/android.ps1               # 输出双架构通用包 out/EmblemGrowth-1.2.4-universal.apk
./tools/android.ps1 -Abi arm64    # 输出手机实机轻量专包 out/EmblemGrowth-1.2.4-arm64.apk
./tools/android.ps1 -Abi x64      # 输出桌面模拟器专包 out/EmblemGrowth-1.2.4-x64.apk
```

## 📜 致谢、许可与免责声明

- **上游算法与许可**：`src/Core/Upstream` 目录下的随机数与成长率计算代码来自 [rusted-coil/FEFWRNGSolver](https://github.com/rusted-coil/FEFWRNGSolver)，遵循 **MIT License**（已在应用「更多 → 计算核心及许可」内完整展示）。
- **资料与美术说明**：职业、坐骑与角色译名参考 [Anna's Notebook](https://annasnotebook.net/) 与 [火焰纹章中文资料站](https://fireemblem.top/)；应用内角色头像逐张出处与 SHA-256 记录于 [docs/头像来源.json](docs/头像来源.json)（主角肖像源自 Fire Emblem Wiki，其余源自 `LPegasus/fe-fortune-s-weave` 整理的 GameWith 图像），游戏相关名称与美术权利归原权利人所有，仅作本地离线预览学习之用，正式公开发行前须按 [发行与许可核对](docs/发行与许可核对_v1.0.0.md) 替换或取得授权。
- **非官方声明**：本项目为玩家社区非官方纯离线辅助工具，与 Nintendo / Intelligent Systems 无关；仅适用于随机成长模式，具体数值请以游戏实机表现为准。

---

# 🌐 English Documentation

**EmblemGrowth** is a 100% offline, air-gapped Android companion and RNG growth planner built for **Random Growth Mode** in *Fire Emblem: Fortune's Weave*. It requests **zero network permissions (`0 INTERNET permission`)**, never connects to your console, and never reads or modifies game save files. Using just 5–6 consecutive level-up stat observations from normal gameplay (entered via a one-handed 3×3 pad or batch-imported offline from real Nintendo Switch 2 screenshots), EmblemGrowth exhaustively solves the entire $2^{31}$ (`2,147,483,648`) seed space in seconds and unlocks both a **Manual Deduction Workbench** and an **Automated Dynamic-Programming Route Planner**.

## ✨ Key Highlights

1. **Ultra-Fast $2^{31}$ Full-Space Seed Solver (`v1.2.4` Engine)**
   - Built atop the MIT-licensed [FEFWRNGSolver](https://github.com/rusted-coil/FEFWRNGSolver) RNG domain model with bit-exact mathematical optimizations: **divisionless 64-bit reciprocal multiplication** for `mod 1,000,000` (eliminating ~20 billion integer divisions), first-step Xorshift reuse, immediate attempt-0 guarantee pruning, and **bounds-check-free 4-way rotating-register branchless pipelines + hardware SIMD pre-filters (`Avx2` 8-wide / `AdvSimd` 4-wide)**.
   - Compiled for Android with `-c Release` + **Mono LLVM AOT** native machine code (`libaot-Core.dll.so`) and automatic all-core threading: scans all **2.15 billion seeds** in **~2s** on an 8-thread desktop, **11.76s** inside a 2-core Android emulator, and just a few seconds on 8-core flagship ARM64 phones. Supports instant pause/resume across app restarts and full-space single-typo / missed-exam diagnostics.
2. **Offline NS2 16:9 Screenshot Batch OCR**
   - Extracts golden `+1 / +2` stat gains and verification thumbnails directly on-device from 16:9 level-up screenshots. Low-confidence or occluded cells are strictly marked as `Unknown (?)`—never silently guessed or backfilled from RNG predictions.
   - Automatically flags duplicate screenshots, level gaps, and mixed characters, with full per-cell manual editing and one-tap group undo.
3. **Independent Manual Deduction Workbench**
   - Preserves the raw level-by-level growth forecast table independently of automated plans, with instant toggling between **`Stat Gains (+1/+2)`** and **`Cumulative Panel Totals`**.
   - Manually insert or remove **certification exam skips** before any level (displaying the exact minimum pass-rate threshold `%` and dynamically shifting downstream stat caps and Lv.35/45 skill growth bonuses).
   - Expand **in-slot all-class comparisons** on any level with real-time search, 6 class-tier pills, multi-stat must-grow filters, foot/mounted/better-than-current filters, and custom sorting.
4. **Automated DP Planners & Goal-Driven Training**
   - **Dual-Loadout DP Planner**: Optimizes exam skips and class swaps under weighted stat preferences and panel caps.
   - **Goal-Driven Reroll**: Supports single-level, consecutive, or segmented (`2,1,3`) windows across four strategies (*Resource Saver, Balanced, Max Score, Perfect Level-Up*).
   - **Zero-Spend Loadout Ranking & Exam Preview**: Compares all unlocked class + mount bond combinations and previews *Skip / Pass / Fail* outcomes before spending a seal.
   - **Target Stat Training**: Four build templates (*Balanced, Physical Sweeper, Magic DPS, Heavy Tank*) + hard must-hit stat targets.
5. **Multi-Playthrough Save Branches, Transactional Shared Inventory & Team Optimizer**
   - Manage multiple playthroughs, official vs. isolated trial branches, up to 80 auto-checkpoints + pinned milestones per branch, and full-party time-travel restore.
   - **Atomic Shared Seal Ledger**: Previews and route adoption spend **zero** certificates; seals are deducted atomically only upon confirming real in-game actions, with transaction-ID-based conflict-safe undo per character.
   - **Whole-Team Resource Optimizer**: Uses per-tier grouped-knapsack dynamic programming to allocate shared seals across your roster under *Conservative*, *Priority Carry*, and *Balanced Team* strategies with transparent opportunity-cost explanations.

## 🚀 Quick Start

1. **Create a Character Profile**: Pick a character from the 64-unit roster, select their current class, mount & bond level, starting level (before the first recorded level-up), and chapter growth floor (`At least 2 stats` pre-Part 3 where applicable, or `None`).
2. **Record 5–6 Consecutive Level-Ups**: Tap gains on the 3×3 grid (`0 / +1 / +2 / ?`) or use **Batch Screenshot OCR** (keep class, mount, and growth rates constant with no exams or capped stats during the observation window).
3. **Solve the Growth Seed**: Tap **Full Search** under *Reroll → Solve*. Once a unique seed is confirmed, choose whether you reloaded your save to before the observations or kept the observed level-ups.
4. **Plan & Execute Step-by-Step**: Use **Manual Workbench** for hands-on theorycrafting or **Plan / Goals / Training** for automated routes, then confirm each exam or level-up one tap at a time on the Home screen as you play (with safe one-tap undo anytime).

## 🛠️ Building & Testing from Source

Prerequisites: `.NET 10 SDK` with the `maui-android` workload, `JDK 21`, `Android SDK 36` (Build-Tools `36.0.0`), and `Node.js >= 22.13` (for Playwright UI integration tests).

```powershell
# 1. Install MAUI Android workload
dotnet workload install maui-android

# 2. Run 1,230+ C# unit/oracle checks + full 2.15B seed search & diagnostic verification
./tools/check.ps1 -Full -Diagnostics

# 3. Run mobile UI + SQLite integration suite & NS2 screenshot OCR verification
node tests/mobile.cjs
node tools/ocr-ns2-check.cjs --preset 0

# 4. Build signed, 16 KB-aligned Release + LLVM AOT APKs (verifies 0 network permissions & assets)
./tools/android.ps1               # Universal APK (arm64-v8a + x86_64)
./tools/android.ps1 -Abi arm64    # Slim ARM64 APK for physical phones
```

## 📜 Credits & License

- **Core RNG Domain Model**: `src/Core/Upstream` is derived from [rusted-coil/FEFWRNGSolver](https://github.com/rusted-coil/FEFWRNGSolver) under the **MIT License**.
- **Community Data & Disclaimer**: Class, mount, and character references are cross-checked against [Anna's Notebook](https://annasnotebook.net/) and community databases. Portrait sources and SHA-256 checksums are documented in [docs/头像来源.json](docs/头像来源.json) for local preview only. EmblemGrowth is an unofficial fan-made offline utility and is not affiliated with or endorsed by Nintendo or Intelligent Systems.
