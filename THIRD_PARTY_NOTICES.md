# 第三方代码与素材声明 / Third-party notices

## 代码许可

EmblemGrowth 的原创代码采用 [MIT 许可证](LICENSE)，版权归属为 `Copyright (c) 2026 carryFk`。分发该代码的副本或实质性部分时，请保留许可证中的版权声明和许可声明。

[上游计算代码](src/Core/Upstream)来自 [rusted-coil/FEFWRNGSolver](https://github.com/rusted-coil/FEFWRNGSolver)，含独立的 [MIT 许可证](src/Core/Upstream/LICENSE)（© 2026 rusted-coil）。再分发这部分代码时，请一并保留上游声明。应用内可在「更多 → 计算核心及许可」查看上游许可。

.NET、Microsoft.Maui.Controls 等依赖各自适用其发布方的许可条款。

## 游戏资料与美术素材

项目的 MIT 许可不授予第三方游戏名称、商标、角色形象、图标或其他美术素材的使用权。截图、宣传图及安装包中包含的第三方内容也适用这一说明。EmblemGrowth 是非官方玩家工具，与 Nintendo 或 Intelligent Systems 无隶属关系。

| 内容 | 来源 | 逐项记录 |
| --- | --- | --- |
| [64 张角色头像](src/App/Portraits) | 2 张来自 [Fire Emblem Wiki](https://fireemblemwiki.org/wiki/Eshmel)，其余 62 张来自 GameWith，由 [LPegasus/fe-fortune-s-weave](https://github.com/LPegasus/fe-fortune-s-weave) 整理 | [来源、图片链接与 SHA-256](docs/头像来源.json) |
| [59 张职业图标](src/App/ClassIcons) | [Yupha’s Temple 职业图鉴](https://yuphastemple.com/ja/classes/) | [职业编号、来源与 SHA-256](src/Core/ClassIcons.json) |

**公开再分发授权尚未确认。** `v1.23.1` 的离线版和 AI 版 APK 都含有这两组素材。以上记录仅用于追溯来源和核对文件。公开分发包含这些素材的源码或安装包前，请先确认相应授权，或移除素材、换用已获授权的替代品。核对记录见[头像发行清单](docs/发行与许可核对_v1.0.0.md)和[职业图标复核](docs/质量复核与职业图标_v1.19.2.md)。

职业、坐骑和角色译名参考了 [Anna’s Notebook](https://annasnotebook.net/) 和 [火焰纹章中文资料站](https://fireemblem.top/)。

## Code licenses

EmblemGrowth’s original code is available under the [MIT License](LICENSE), copyright © 2026 carryFk. Keep the copyright and permission notices with copies or substantial portions of the code.

The [upstream calculation code](src/Core/Upstream) comes from [rusted-coil/FEFWRNGSolver](https://github.com/rusted-coil/FEFWRNGSolver). Retain its [separate MIT notice](src/Core/Upstream/LICENSE), copyright © 2026 rusted-coil, when redistributing that code. Dependencies such as .NET and Microsoft.Maui.Controls have their own licenses.

## Game references and artwork

The project’s MIT license grants no rights to third-party game names, trademarks, character likenesses, icons or other artwork, including those shown in screenshots, promotional images and APKs. EmblemGrowth is an unofficial fan project unaffiliated with Nintendo or Intelligent Systems.

- The [portrait inventory](docs/头像来源.json) lists 2 images from Fire Emblem Wiki and 62 from GameWith collected by LPegasus.
- The [class icon inventory](src/Core/ClassIcons.json) lists 59 images from Yupha’s Temple.
- Class, mount and character names were cross-checked against [Anna’s Notebook](https://annasnotebook.net/) and [火焰纹章中文资料站](https://fireemblem.top/).

**Permission to redistribute the portraits and class icons publicly remains unconfirmed.** Both editions of the `v1.23.1` APK include these images. The inventories document sources and SHA-256 hashes only. Before distributing source or builds containing the images, verify permission or remove or replace the images with authorized alternatives.
