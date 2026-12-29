<div align="center">

# 纹章助手 · 成长工坊 (EmblemGrowth)

**《火焰纹章：万紫千红》随机成长 · 本地种子反解、手动与自动规划、全队培养与可选 AI 规划**
*Android growth planner for Fire Emblem: Fortune's Weave. Offline by default, with a separate AI edition.*

[![Version](https://img.shields.io/badge/Version-v1.26.1-166653?style=flat-square)](#)
[![Code License: MIT](https://img.shields.io/badge/Code%20License-MIT-166653?style=flat-square)](LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Android%207.0%2B%20(ARM64%20%2F%20x86__64)-15353a?style=flat-square)](#)
[![Tech](https://img.shields.io/badge/.NET%2010-MAUI%20%2B%20LLVM%20AOT%20%2B%20SQLite-512BD4?style=flat-square)](#)
[![Offline](https://img.shields.io/badge/Default%20APK-0%20Network%20Permissions-d49436?style=flat-square)](#)
[![Bilibili](https://img.shields.io/badge/Bilibili-宣传与实操教程%20BV1xRSMzGEU4-00A1D6?style=flat-square&logo=bilibili&logoColor=white)](https://www.bilibili.com/video/BV1xRSMzGEU4/?vd_source=3f1b37c883f075e67bff904e7ff01680)

**[🇨🇳 简体中文](#-中文说明) · [🌐 English](#-english-documentation) · [🎬 观看宣传与教程视频 (Bilibili)](https://www.bilibili.com/video/BV1xRSMzGEU4/?vd_source=3f1b37c883f075e67bff904e7ff01680)**

---

### 🎬 宣传视频与实操演示 / Promo & Walkthrough Video

[![点击观看 Bilibili 宣传与实操教程视频](docs/assets/promo-cover.png)](https://www.bilibili.com/video/BV1xRSMzGEU4/?vd_source=3f1b37c883f075e67bff904e7ff01680)

> ▶ **[点击上方封面前往 Bilibili 观看完整宣传与实操演示视频（BV1xRSMzGEU4）](https://www.bilibili.com/video/BV1xRSMzGEU4/?vd_source=3f1b37c883f075e67bff904e7ff01680)**  
> *Click the banner above to watch the full demo & hands-on tutorial on Bilibili.*

</div>

## Android 下载

[下载 v1.23.1 公开测试版](https://github.com/qq947075078/EmblemGrowth/releases/tag/v1.23.1) · [第一次使用](docs/首版上线说明_v1.20.0.md#第一次使用)

支持 Android 7.0 及以上的 ARM64 和 x86_64 设备。两个安装包使用相同包名和旧版调试签名，只需选一个。升级或切换版本前，请在「更多 → 备份与恢复」导出 JSON 备份。

| 安装包 | 适用场景 |
| --- | --- |
| [EmblemGrowth-1.23.1-universal.apk](https://github.com/qq947075078/EmblemGrowth/releases/download/v1.23.1/EmblemGrowth-1.23.1-universal.apk) | **推荐离线版**。无需联网，可在手机上计算成长和培养路线。 |
| [EmblemGrowth-1.23.1-ai-universal.apk](https://github.com/qq947075078/EmblemGrowth/releases/download/v1.23.1/EmblemGrowth-1.23.1-ai-universal.apk) | **可选 AI 版**。支持用自然语言规划和追问，需自行配置兼容服务，发送请求可能产生费用。 |

## v1.26.1 · P51 弹窗滚动修复（本地版）

滑到弹窗顶部或底部时，背景页保持原位。二次确认、查看截图等多层操作会在关闭最后一层后恢复页面滚动。详见 [P51 开发与验收](docs/开发与验收_P51.md)。

## v1.26.0 · P44–P50 日常操作与路线决策（本地版）

- 第一次打开可直接建档、选截图、输入种子或恢复备份。体验示例时，点顶部「退出示例」即可回到开始页，示例进度不写入队伍。
- 首页把考试跳点、用于升级的职业和预计涨点分开。实机与计划不一致时，点确认旁的「进度不符」或「涨点不符」。漏记多级请先确认游戏停在观察前还是观察后。
- 「记录」页分别接收升级截图和状态图。连续记录较多时每批显示 12 条。手填保存失败保留点选内容。
- 「培养工作台」按目标选方案。路线对比显示重点属性、考试和换职差异。无限制试算保留职业条件，每级最多检查 1024 个位置。
- 队伍按证书种类汇总共享缺口。支持置顶、试算另存正式档、跨筛选删除核对与查看更早的检查点。

详见 [P44–P50 开发与验收](docs/开发与验收_P44-P50.md)。上面的公开下载链接仍指向已发布版本。

## v1.25.0 · P43 成长规划配装页（本地版）

在「凹点 → 工具 → 配装」登记已取得职业和可用坐骑。按名称、分类或已选状态查找，设置连续升级数后点「零消耗比较」。方案卡会按所选排序指标对比当前配装，展开可逐项核对成长率和累计涨点。

需要报考时，点右上角「资格考试」核对篇章、库存及合格率。完成选择只更新本页草稿，离开页面前点「保存清单」。详见 [P43 开发与验收](docs/开发与验收_P43.md)。

## v1.24.0 · P42 相册选图与金翼剑图标（本地版）

在「记录 → 截图批量录入」点「从相册选择」，一次最多选 20 张升级截图。长按系统相册缩略图可预览。选完后按等级核对，点「查看大图」可左右滑动或放大检查数字。「记录 → 截图识面板」一次选 1 张。需要浏览未收录到相册的文件时，点「从文件选」。

新图标适配圆形与圆角桌面。已验证的设备、权限和兼容性见 [P42 开发与验收](docs/开发与验收_P42.md)。上方公开下载仍为 v1.23.1。

## v1.23.1 · P41 工作台路线与考试说明修复（公开测试版）

「培养工作台 → 高级向导 → 7 路线」和快速模式现在可以分别查看「考证转职」与独立升级方案。选中的方案决定下方得分、考试、升级职业、库存、毕业面板与战报。两条路线从同一进度出发，只执行其中一条。

考证转职会指定要取得的职业。升级跳点只要求参加一定次数的考试，随后使用指定职业升级。已经取得的升级职业无需重考。跳点消耗按档案配置的证书档位估算。详见 [P41 开发与验收](docs/开发与验收_P41.md)。

## v1.23.0 · P40 可选 AI 路线规划（本地版）

默认包保留离线功能，没有联网权限。需要自然语言规划时，选择文件名含 `-ai-` 的通用包。

在「凹点 → 规划 → AI 规划」或「更多 → AI 规划」连接自己的 OpenAI 兼容服务。选择已确定种子的角色，试着输入「练到 35 级，最多考 3 次，力速技优先，幸运其次」，接着问「对比一下不考试的方案」。手机负责计算，点「采用规划条件」并确认后才更新设置。考试、升级和消耗证书仍需手动确认。

只有主动测试或发送时才访问指定服务，可能计费。规划请求包含本轮文字、等级和规划条件。可先展开「发送范围」核对。默认仅本次运行使用密钥，勾选后才在设备加密保存。详见 [P40 使用、隐私与验收](docs/开发与验收_P40.md)。

## v1.22.1 · P39 竖屏考证转职建议（本地版）

打开「凹点 → 规划」或培养工作台，查看「考证转职建议」。顶部显示本级先考试还是先升级。「考试安排」只列报考等级、职业、用证和最低合格率。「逐级涨点」列出每级的职业、坐骑和预计加点。点「加权得分」可查看相对只用已取得职业的九项涨点差异。详见 [P39 开发与验收](docs/开发与验收_P39.md)。

## v1.22.0 · P38 换机与路线导出（本地版）

- 换机时先在两端「更多 → 备份与恢复」各导出一份 JSON。再在新机点「追加导入 · 保留本机队伍」，选旧机备份，核对数量并确认一次。到「队伍」切换原周目和「导入 · …」。重复追加会创建另一份副本。只有打算覆盖全部档案时才用「替换导入」。
- 在「更多」点「当前队伍 · TXT」可导出当前分支全部角色。在「记录」或「凹点 → 规划」可单独导出当前档案。TXT 供查阅，含升级、考试记录及按已保存条件计算的路线。恢复进度请使用 JSON。

详见 [P38 操作与验收](docs/开发与验收_P38.md)。

## v1.21.5 · P37 手动排除考证职业（本地版）

「凹点 → 规划 → 考证转职建议」默认普通职业的武器熟练度足够。点「排除职业」，选中游戏里无法报考的职业，再点「保存并重算」。排除名单只影响当前档案，随时可以恢复。已取得资格、当前种子和库存保持原样。详见 [P37 开发与验收](docs/开发与验收_P37.md)。

## v1.21.4 · P36 第一部坐骑与考试等级（本地版）

在「凹点 → 工具 → 配装 → 篇章与名声」选择第一部和主角路线。迪托利希、赛奥朵拉、蕾达篇保留骑乘职业本身的成长，普通坐骑不再额外加成。旧配装和友好度会保留。资格考试会显示各阶基准等级及提前考试的通过率上限。详见 [P36 规则与验收](docs/开发与验收_P36.md)。

## v1.21.3 · P35 种子核对进度

首页和规划页可以点种子状态查看说明。全量反解只有一个结果时显示「已确认」。续算档从「待核对 0/2」开始，按游戏实际升级逐级核对并确认，连续两级吻合后显示「实机已验证」。试算档仍独立保存。详见[核对示例与验收](docs/开发与验收_P35.md)。

## v1.21.2 · P34 长按删除与面板填写

在「队伍」或「切换档案」长按要删除的档案，核对名称、职业和等级后确认。每个分支至少保留一份档案。需要恢复时，从「更多 → 备份与恢复」查看删除前的快照。

找回进度的起点与终点均填写角色能力详情里的「基本值」。例如速度 21 由基本值 16、兵种 +4 和赋予 +1 组成，应填 16。切换职业后，兵种加成变化不算升级涨点。详见[开发与验收](docs/开发与验收_P34.md)。

## v1.21.1 · P33 找回当前进度

从「首页」或「凹点 → 规划」打开「找回当前进度」。例如游戏角色已经 20 级，助手还停在 14 级，请填起点 20。先记面板并存档，再按同一职业、坐骑和友好度连续升级。可逐行记 20 → 21、21 → 22 的涨点，也可直接对比 20 级与 22 级的九项面板。

读档后选回到 20 级，保留升级则选 22 级。只有匹配唯一时才能新建试算档。[找回进度说明与验收](docs/开发与验收_P33.md)

## v1.21.0 · P32 智能考证、凹点导航与输入框避让（本地版）

进入「凹点 → 规划 → 设置篇章与名声」，核对路线、名声、已取得职业、可用坐骑和库存，保存清单后再规划。考证建议会提示先升级还是先考试，列出每级换职和涨点。实际考试请按游戏显示的合格率核对，预览不会扣证。

「凹点 → 工具」可打开配装、图鉴、培养工作台、分阶段和无限制试算。通用包在 out/EmblemGrowth-1.21.0-universal.apk。[开发和实机验收](docs/开发与验收_P32.md)

## v1.20.1 · P31 输入框避让（本地候选版）

软键盘弹出时，将正在编辑的字段移入可见区域。窄屏角色搜索使用两列，减少长名字截断。Android 输入法实测待完成，详见[验收记录](docs/验收.md)。

## v1.20.0 · P30 规划可靠性与实机回归

- 修复切后台后无法重新规划、默认截图面板读取失效、当前舞者绕过路线限制和全队曲线跨成长技能等级的问题。
- 全队计算可取消，封顶路线展示搜索截断与加权得分。漏记考试时先填写范围，再用新观测定位；结果写入独立试算档。
- 本地通用包位于 out/EmblemGrowth-1.20.0-universal.apk。[测试、限制和复现步骤](docs/开发与验收_P30.md)

## v1.19.2 · 职业图标与步行限制修复

- 59 个职业按游戏 ID 绑定离线像素图。职业选择、备选职业、换职对照、配装和图鉴共用同一映射。平民和贵族沿用合并条目。
- 修复步行限定角色可以选中骑乘职业的问题。切换角色时清理不兼容配置，核心同步拒绝非法请求。
- [历史版本复核、测试结果与素材来源](docs/质量复核与职业图标_v1.19.2.md)

## v1.19.1 · 找回进度面板 9 格直填与点按快捷补录优化

- **「找回当前进度」面板补录重构**：将原先需手动空格分隔输入 9 个数字的文本栏，升级为按九维属性一一对应的 **3×3 数字输入框**（实际属性 9 格 + 属性上限 9 格），配套「带入当前档案面板」「未填上限补 99」「清空全部」快捷按钮；同步新增「点按属性快捷录入一行升级」辅助区，手机端点按即可追加新观测行，同时完整保留原有文本粘贴兼容。

## v1.19.0 · 角色状态面板 OCR、跨篇章全队证书调度与公开发行治理

1. **角色状态面板截图离线识别**：新增「记录 → 截图识面板」（`ScreenshotRecognizer.AnalyzeStatusPanel`），离线识别当前九维数值与可选上限；强光、模糊或低置信度数字一律标为未知（`-1`），绝不依赖种子回填猜测，需人工核对后一键写入角色面板与上限（既有 60 张 NS2 升级结算 OCR 保持 100% 识别率）。
2. **跨篇章全队共享证书动态调度**：`TeamOptimizer` 新增可选「跨篇章未来商店补给窗口（`FutureSupply[5]`）」与队员延后执行标记（`StageOffset`），精确满足「当前阶段消耗 ≤ 现存库存」且「两阶段总耗 ≤ 现存 + 补给」，通过 24 组 × 3 策略独立暴力穷举零误差对照；含未来补给的方案采用只读试算提示，绝不预扣实际账本。
3. **纯矢量纹章头像开关与轻量 `arm64` 专包**：「更多 → 显示与操作」新增「纯矢量纹章头像」离线切换开关（以本机 SVG 几何盾徽替代第三方游戏肖像，满足公开发行合规需求，持久化至 Android Preferences）；同步产出 `arm64` 轻量专包（`26.51 MiB`，较双架构包缩减 `22.1%`）与 [公开发行与真机验收清单](docs/发行与真机验收清单.md)。

## v1.18.0 · 新手 5 步闭环引导、离线战报分享卡片与队伍资源预警

1. **首页 5 步可视化进度条与定种直达工作台**：未定种/观测态首页新增「建档 → 录入 → 反解 → 规划 → 执行」5 步进度条，可一键跳转对应阶段；反解命中唯一候选后，在读档位置选择弹窗中支持「保留升级，直达培养工作台」，并在规划页展示锁种直达横幅。
2. **纯离线战报分享卡片与文本路线摘要**：在培养工作台生成路线后支持本机 `<canvas>` 离线绘制 `720×980` 高清 PNG 战报卡片（含角色头像/纹章徽标、4 项 KPI、九维毕业雷达图、3×3 毕业面板明细与关键换职/考试节点，0 网络请求），支持保存 PNG 与一键复制纯文本路线摘要。
3. **队伍页顶汇总条、下次考倒计时与共享缺证预警**：队伍页顶部新增「活跃路线 / 待核对 / ⚠ 缺证预警」三联汇总条；每名队员卡片自动展示距下次考试或转职的剩余级数及「✓ 够证 / ⚠ 缺证」标签，12 人长列表在 320 / 390 / 820 宽浅深色主题下零溢出。

## v1.17.0 · 封顶束搜索零分配加速、分阶段目标/刷种子考试与多场考试联合风险树

1. **`PanelPlanner` 封顶束搜索内存与耗时双优化**：将 `Stat9`、`FastChoiceRoll.RollWithCapMask`（全栈零分配封顶掷骰）、懒分配节点与 `CancellationToken` 同步接入 `PanelPlanner.Calculate` 与 `CalculateMulti`。98 级 40 考 20 换装封顶压测中位耗时由 `64.8 ms` 降至 `18.0 ms`（`-72.2%`），分配内存由 `46.85 MiB` 降至 `6.41 MiB`（`-86.3%`）；60 级 8 职业封顶压测分配内存由 `43.72 MiB` 降至 `6.12 MiB`（`-86.0%`），通过 24 组单/多职业封顶独立零剪枝穷举零误差校验。
2. **分阶段规划支持毕业目标、必达硬条件与主动刷种子考试**：`TimelinePlanner` 新增可选毕业九维目标 `Targets`、必达硬条件 `Hard` 及「允许额外刷种子考试 `AllowExtraExam`（指定证书档位）」，在分阶段培养与培养工作台中以默认折叠进阶区提供；旧版无目标存档与请求 100% 兼容，通过 24 组独立零剪枝穷举校验。
3. **多场考试联合概率风险树**：升级「📊 多场考试联合风险树评估」，展开路线中前 4 场资格考的联合概率分支（全部一次通过、各场首败重算、首考连败 2 次最坏保底与 0 考对照），实时计算一次全通率、联合期望得分 EV、期望总证耗与基于负二项分布的 90% 置信缓冲证书建议数（全程只读，零扣证）。
4. **职业图鉴 120 ms 首尾合并防抖检索**：59 职业检索接入 120 ms 防抖（首键即时响应 + 连续输入合并刷新），避免高频输入重复重建整表。

## v1.16.0 · 核心算法性能优化、连续失败预案与合格率风险收益评估

1. **全队目标分配单次 DP 曲线加速**：`TeamOptimizer` 接入 `TrainingPlanner.Curve` 单次扫描，四名队员、16 考目标分配桌面中位耗时由 `660.7 ms` 降至 `8.3 ms`（分配内存由 `1,064.26 MiB` 降至 `14.84 MiB`，降幅 `98.6%`），32 组对照与原版序列化输出逐字一致。
2. **分阶段与无限制规划无损加速**：引入零分配 `Stat9` 值键、`FastChoiceRoll` 无除法快速掷骰、`stackalloc` 局部库存、同职业同成长率坐骑去重、无限制线性数组层与后缀上界精确剪枝；全部优化均通过 36 组 `TimelinePlanner` 独立穷举与 480 组 `FreePlanner` 独立穷举零误差校验。
3. **4 槽 LRU 断点续算与长计算取消**：无限制跨级搜索进程内支持同时保留最近 4 组试算断点；分阶段规划与培养工作台在计算时展示实时耗时并支持一键取消（Android 原生 `CancellationToken` 联动中断）。
4. **WebView 渲染优化**：底部导航栏 DOM 节点复用，切换页面不再反复销毁重建 SVG 图标。
5. **连续 1–3 次考试失败预案与合格率风险收益评估**：考试失败预演支持一键切换「连续失败 1 / 2 / 3 次」，自动核验剩余预算与证书库存并精确推进种子重算；新增「📊 考试合格率风险收益评估」，对照 0 考稳健路线、按计划通过、首考失败 1/2 次重算及按实机合格率加权的期望得分（只读，不扣证）。

## v1.15.0 · 统一智能培养工作台、毕业雷达图与多方案对比

1. **统一培养入口与快捷工具栏**：整合「智能加权规划」「分阶段长线规划」「指定属性达标」「∞ 无限制极限试算」「条件凹点」「手动逐级推演」六大能力，将原先多条堆叠入口收敛为紧凑工具栏与「🧭 培养工作台」，保留全部既有独立页与算法内核。
2. **快速 / 高级双模式向导**：默认「⚡ 快速模式」隐藏复杂配置（换职范围、九维权重、未来节点默认折叠），一键选择方向预设与目标等级即可生成推荐路线；切换「🛠 高级向导（8 步）」可按「选角 → 种子 → 目标 → 篇章 → 预算 → 节点 → 路线 → 纠偏」逐步引导。
3. **可折叠培养路线时间轴**：顶部高亮当前执行位置与下一步操作，按同职业/坐骑连续升级自动分组折叠，展示持续等级、考试次数与合格率门槛、转职/坐骑变更、篇章名声切换、证书消耗与剩余库存，支持点击或一键展开全部逐级九维涨点明细。
4. **纯离线毕业属性可视化**：内置零外部依赖的 SVG 九维属性雷达图，同屏叠加当前属性、预计毕业属性与对比方案，自动标注预计封顶属性、属性目标缺口、总涨点、加权得分与单考净增分。
5. **多套培养方案保存与横向对比**：每个角色最多独立保存 12 套试算方案，支持命名、重命名、复制、删除、勾选 2～3 套方案叠加雷达图与九维差值表横向对比、快速切换培养方向及一键「恢复原方案」。所有方案操作严格隔离，绝不污染真实角色档案、证书库存、历史记录与共享账本。
6. **全面 UI/UX 美化与多端适配**：统一浅色/深色主题视觉对比与触控反馈，完整适配 `320px`、`390px` 手机竖屏及 `680px+` 平板双栏布局，避免横向溢出与文案截断。

## v1.14.0 · 考试失败预案与实战纠偏

1. 在「分阶段培养」的各个节点填写预计新增的初阶、中阶、高阶、最上阶和战象证数量。到达该等级才参与试算，考试次数仍有单独预算。补给未实际入账，到手后请在配装或队伍盘点，避免重复计算。
2. 点「保存节点」建立对照基准。原 P23 节点仍可使用，首次保存后才有对照。进入某次考试的「若未通过，查看备选路线」，可查看失败消耗一次种子与相应资源后，从该等级重新规划的结果。之前的考试按通过处理，后续仍假定达到门槛。预演不会更改档案。
3. 在「配装 → 资格考试」核对本次职业、合格率、物品与考试补正最低值，按实机结果确认。已保存的分阶段计划在目标等级前自动重算。未通过不发资格，通过应用本次已填的面板补正。结果和预测不一致时请复核种子。可撤回上一步。
4. 若实际升级涨点不同，点「实机升级不符？定位并重算」，输入九项涨点。系统按现有预算、库存、当前及可用备选配装，在零至八次漏记考试内查找。只有范围内唯一匹配才能手动确认。该方式按当前证书阶位补扣，若有跨阶考试、资格变化、额外补正或漏记多次升级，请改用「找回当前进度」并核对库存。

对照显示同一目标等级的九项预计属性及按原计划权重计算的差值。未录入面板时，只比较相同起始等级的涨点。重新保存节点会更新对照基准。

## v1.13.0 · 分阶段培养

在「配装」保存当前篇章、主角、名声、实际资格、坐骑和库存。在「规划」「培养」或「无限制规划」点「分阶段培养」。沿用角色保存的九项权重、面板、种子和任务进度。

1. 选择目标等级和考试预算方式。按库存时，普通证按阶位计算，未登记视为零，战象兵单独记账。不限模式忽略证书及考试次数预算。
2. 添加最多 12 个节点。例如当前 Lv.15、名声 6，在 Lv.23 设名声 8，勾选预计可报考的驭龙兵，在 Lv.35 改为第三部。预计条件从节点等级开始生效，考试不提升等级。仍需满足路线与解锁条件。
3. 「从当前重算」只预览。「保存节点」会保存本角色的预计条件，不修改实际档案进度。点考试与换装摘要可跳到对应等级。已到达的节点在下次打开时略过，请按游戏情况更新实际配装。
4. 每种新职业首次使用前安排一次成功考试，列出门槛。考前先核对实机合格率与物品。未模拟失败、额外刷种子、未来补给和考试补正。若实际状态偏离，更新记录后重算。

同分优先少考试、少换装。复杂组合会保留部分路径并显示「近似搜索」。本功能独立于原来的无限制刷种子规划。

## v1.12.0 · 职业图鉴与解锁进度

在「配装」设置篇章、主角、名声，点「保存清单」。打开「职业图鉴」，按任务来源勾选已完成的项目，点「保存图鉴」。也可从反解、规划或无限制规划进入。图鉴与配装独立保存。

- 蕾达「新商品 4」一次解锁游侠和游唱诗人。赛奥朵拉战备增强按累计数量自动联动。多个任务指向同一职业时，保留任一满足条件的来源即可。
- 任务记录由同分支共享，个人资格、名声和职业排除各自独立。正式分支中的独立试算档首次保存图鉴时保留自己的副本。新建分支按检查点复制进度。
- 在「职业一览」按名称或条件查找职业。如果角色无法报考，勾选「排除此职业」。只影响此人的全职业试算，不撤销个人资格、其他角色的记录或实机状态。
- 在普通或无限制规划中选全职业范围，比较图鉴解锁的候选。未设置篇章只使用已取得资格。图鉴不会替你考试、推断技能与物品、消耗证书或自动取得舞者。取消图鉴任务也不会清除过去在配装中单独核实的报考记录。

## v1.11.1 · 四条主角线的特殊职业

前两部的高阶考试需名声 8，解锁任务另算。以下任务需要实际完成后才能勾选可报考。其他线已解锁时可勾选继承，当前线仍需满足考试门槛。舞者在第三部前仅限蕾达篇的蕾达本人。

| 主角 | 本线解锁条件 |
| --- | --- |
| 凯伊 | 神鸵兵（名声 7，父亲的秘密委托）、驭龙兵（名声 8，母亲的特别委托）、游唱诗人（名声 10，白发鬼的委托） |
| 迪托利希 | 卫士（名声 6 挑战）、游侠（名声 10 挑战）、锻造师（强化战技 10 次） |
| 赛奥朵拉 | 战备增强累计 8、10、14 项依次解锁铁甲骑兵、卫士、驭龙兵 |
| 蕾达 | 舞者（第 9 章任务和首饰）、游侠与游唱诗人（名声 10，完成新商品 4） |

参考 [名声和专属任务](https://annasnotebook.net/mechanics/renown/)、[解锁与共享规则](https://yuphastemple.com/ja/guides/?guide=unlocking-classes)。

## v1.11.0 · 找回漏记进度与智能培养建议

1. 在规划页点「漏记升级或考试？找回当前进度」。填该角色现在的等级、可能漏记的考试次数范围和实际配装。若已知次数，两个框填同一个数。失败也算一次，换职业不额外计数。
2. 次数不明时先在游戏里存档，保持配装连续升级，不穿插考试。每级按界面顺序填九位涨点，不确定填问号。若属性有封顶，补填观察开始时的面板和上限。选择读档回退或保留升级，范围内只剩一个位置才可创建试算档。请用下一次实际涨点复核。
3. 在「配装」设置篇章、主角和名声，分别登记已取得资格和实机核实可报考职业。特殊任务跨线已解锁时单独确认。切换篇章或主角需重新确认。无限制模式仍受职业准入限制。
4. 在智能培养建议中选方向，查看九项权重后按需应用或手调。涉及未取得职业的试算路线需先在游戏里确认考试结果。

## v1.10.0 · 无限制规划的路线比较与续算

- 「得分与考试次数」最多列出三条代表路线。选择省考试、折中或最高分，可查看对应的考试、换职、升级和逐级种子。若一条路线得分不低且考试更少，就不再展示较差的方案。
- 「已证得分最高，且同分考试最少」只在有证明时显示。达到属性目标只计目标内的涨点。职业资格、章节和实际考试结果仍需自行核对。
- 点「继续跨级搜索」从断点增加 9 万次状态转移。仅保留本次应用运行中的最近一次试算，离开再进入时用相同的角色、配置、面板和目标生成可恢复。更换条件、同页重新生成或重启会重置进度。试算不会写入角色档案。

## v1.9.0 · 无限制规划与最优性审计

- 比较已找到的路线时，先看得分，再看考试次数，两者相同则优先换职或换装更少的路线。
- 跨级搜索会说明已检查的范围。达到计算预算时仍保留完整路线，可点「扩大跨级搜索预算」重新比较。考试和升级各占一个位置。
- 「已达得分上限」只保证当前条件下的得分。长路线的搜索范围有限，可能仍有更省考试的方案。

## v1.8.0 · 截图识别

- NS2 预设自动检查成对黑边，校正偏暗截图。面板数字匹配不确定时，尝试从不同采样点复核。
- 全部涨点均无法识别的截图默认不选。面板置信度低时，停用该图的起始属性反推。缺失等级只有在已选截图之间能唯一、完整地衔接时才推断。
- 可用 `node tools/ocr-ns2-check.cjs --stress` 复测原图和五种图像变换。录入前仍需核对每张图的等级、涨点和角色。

## v1.7.0 · 首页、队伍与路线显示

- 队伍改为一人一行。昵称旁显示正式或试算身份，下方列出职业、可考次数和路线进度。菱形提示需要核对，三角形标出活跃路线，当前队员有侧边标记。
- 横屏首页把确认操作放在成长率上方。竖屏保留底部确认栏，考试前可核对预算和证书余量。
- 路线用连接线串起考试与升级。选择「总体数值」时，属性达到上限会显示「满」，窄屏分行显示名称与数值。浅色、深色均可在「更多」切换。

## v1.6.0 · 队伍与操作确认

- 点击顶部「切换档案」，按昵称、角色或职业查找当前分支的队员。周目与分支管理收在队伍页的展开栏中。
- 全队分配底部常驻已选人数、证书和计算按钮。展开队员可改参数，计算后先比较三种方案，再查看明细。采用只保存计划，实际考试时才扣证。
- 操作前可查看等级、职业或考试预算与证书余量的变化。截图导入可从问题清单直接跳到对应图片，核对推断等级和手动修改的涨点。

## v1.5.0 · 存档与备份

首次加载旧档时会自动迁移，在最近 20 份变更前快照中保留迁移前原档。相同的检查点角色数据只保存一份，每份备份独立完整。新版导出的 JSON 使用格式 v3，请使用 1.5.0 或更高版本读取。需要回退旧版时，请在升级前另存旧版备份。

在「更多 → 备份与恢复」查看容量。6 MiB 起提醒，超过 8 MiB 时仍可本地保存。导出后会回读核验，若文件提供方不支持回读，请换一个可读写的位置。可选清理只作用于当前分支，确认前会显示数量与预计减少的容量，保留最近 10 个自动点、关键标记、分支来源和角色撤回记录。

## v1.4.0 · 无限制规划

在「凹点」顶部点「∞ 无限制规划」。角色需已确定种子且未满级。本页仅试算，不扣考试证、不覆盖已有路线，不写入实战进度。切换角色或离开页面会丢弃计算结果。

1. 设置要升的级数，选择篇章内全部职业、已取得职业、仅当前配置。先在配装页核实篇章，未设置篇章时会包含后期职业。
2. 按权重时，得分为各项涨点乘对应权重之和。按属性目标时，输入整段希望累计增加的点数。例如力量 5、速度 3，其他填 0，最高目标分为 8，超过单项要求的部分不抵扣其他属性缺口。
3. 生成路线后，每一级先按该行次数考试，再切换到指定职业与坐骑升级。未取得的职业会单独提示。考试只推进种子，若通过考试后发生面板补正，请更新实际面板并重算。

「已达得分上限」表示达到数学上界，考试次数可能仍有压缩空间。「当前最佳」表示尚未证明全局最优。当某级仍有改进空间，可继续深搜。页面不使用个人、共享证书库存或正式规划的次数上限。

## v1.3.1 · 智能规划与职业资格

先到「配装」设置篇章、登记已取得职业和坐骑，再用「自动切换已取得职业」生成可执行路线。选择「全部职业试算」可以比较未取得的职业。若路线缺少资格，首页和规划页都会列出缺项，核实并登记后重新规划。未设置篇章时不限制篇章范围。

自动换职按升级前等级计算战车兵和战象兵的技能加成。考试不会提前触发等级技能。全队分配的「重点角色优先」方案在目标缺口和全队收益相同时，会优先把收益分给勾选的队员。

## v1.3.0 · 全队分配与撤回

全队分配会跳过已有路线的队员，保留其目标与分段。选择战象兵专用证时，请先在游戏中核实报考资格并勾选确认。普通证与专用证分别扣账，撤回时原路返还。调整分配条件后需重新计算。

批量识别后，若记录仍与导入完成时一致，可以整批撤回并恢复原起始面板。后续手工修改记录后，整批撤回入口会隐藏，避免误删。

---

## 📱 界面预览 / Screenshots

| 手动推演与 3×3 战术矩阵<br>*Manual Workbench* | 全部职业换职筛选对照<br>*Live Class Filter & Compare* | NS2 实机截图离线批量识别<br>*Offline NS2 Batch OCR* | 共享库存与全队资源分配<br>*Team Certificate Optimizer* |
| :---: | :---: | :---: | :---: |
| ![Manual Workbench](docs/assets/ui-manual.png) | ![Class Compare](docs/assets/ui-compare.png) | ![Offline OCR](docs/assets/ui-ocr.png) | ![Team Optimizer](docs/assets/ui-team.png) |

---

# 🇨🇳 中文说明

**纹章助手 · 成长工坊（EmblemGrowth）** 是一款专为《火焰纹章：万紫千红》（*Fire Emblem: Fortune's Weave*）**随机成长模式**打造的 Android 培养辅助应用。**默认包没有联网权限。两版都不连接游戏主机，不读取或修改游戏存档**——仅凭玩家在游戏内连续 5～6 次升级的面板涨点观测（支持 NS2 实机截图离线批量识别），即可在数秒内穷举 $2^{31}$（21.47 亿）全种子空间锁定唯一成长种子，并提供**纯手动推演手搓**与**自动动态规划凹点**双工作流。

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
- **`src/App/`**：`.NET 10 MAUI` Android 宿主 + 本地内联 `WebView` 界面 + Android 原生 `SQLite (WAL + FULL synchronous)` 持久化存储 + SAF 本地备份导入导出与多图选择器（`CSP default-src 'none'`，WebView 禁止外部网络加载，AI 版通过原生 HTTPS 客户端请求所选服务）。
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

# 4. 构建 Release + LLVM AOT 安装包，按版本检查权限、签名、16 KB 对齐与资源
./tools/android.ps1               # 默认离线通用包
./tools/android.ps1 -WithAI       # 可选 AI 通用包
./tools/android.ps1 -Abi arm64    # 离线手机专包
./tools/android.ps1 -Abi x64      # 离线模拟器专包
./tools/android.ps1 -InProcessLinker # 受限环境出现 MSB4216 时可用，支持与 -WithAI 组合
```

## 📜 致谢、许可与免责声明

- **项目代码**采用 [MIT 许可证](LICENSE)，© 2026 carryFk。[上游计算代码](src/Core/Upstream)保留 [rusted-coil 的独立 MIT 许可](src/Core/Upstream/LICENSE)。
- **第三方素材**不在项目 MIT 许可范围内。64 张角色头像和 59 张职业图标的公开再分发授权尚未确认。来源、文件清单和使用说明见[第三方代码与素材声明](THIRD_PARTY_NOTICES.md)。
- **非官方声明**　EmblemGrowth 是玩家社区开发的非官方辅助工具，与 Nintendo 或 Intelligent Systems 无隶属关系。工具仅适用于随机成长模式，具体数值请以游戏实机表现为准。

---

# 🌐 English Documentation

**EmblemGrowth** is an Android companion for **Random Growth Mode** in *Fire Emblem: Fortune's Weave*. The default APK has no network permission. A separate AI build supports an optional user-configured Chat Completions service for interpreting goals. Only explicit tests and submissions contact that service. Both editions calculate routes locally, never connect to your console and never read or modify game save files. Using just 5–6 consecutive level-up stat observations from normal gameplay (entered via a one-handed 3×3 pad or batch-imported offline from real Nintendo Switch 2 screenshots), EmblemGrowth exhaustively solves the entire $2^{31}$ (`2,147,483,648`) seed space in seconds and unlocks both a **Manual Deduction Workbench** and an **Automated Dynamic-Programming Route Planner**.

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

# 4. Build signed, 16 KB-aligned Release + LLVM AOT APKs and verify permissions per edition
./tools/android.ps1               # Offline APK (arm64-v8a + x86_64)
./tools/android.ps1 -WithAI       # Optional AI APK, requires the user's own API key
./tools/android.ps1 -Abi arm64    # Slim ARM64 APK for physical phones
```

## 📜 Credits & License

- **Original code** is available under the [MIT License](LICENSE), © 2026 carryFk. The [upstream calculation code](src/Core/Upstream) retains [rusted-coil’s separate MIT notice](src/Core/Upstream/LICENSE).
- **Third-party artwork** falls outside the project’s MIT license. Permission to redistribute the 64 portraits and 59 class icons publicly remains unconfirmed. See [Third-party notices](THIRD_PARTY_NOTICES.md) for sources and file inventories.
- EmblemGrowth is an unofficial fan project unaffiliated with Nintendo or Intelligent Systems.
