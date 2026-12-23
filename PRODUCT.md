# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

（Electron 桌面应用，界面为渲染层 Web UI；仅支持 Windows，见「Capabilities and Constraints」。）

## Users

- **主要用户**：公司 / 团队内部的同事，在 Windows 桌面上工作。来源：用户确认（2026-12-22）。
- **要做的事**：把反复要用的代码片段 / 配置片段，在几秒内取到剪贴板，然后回到手头的编辑器或终端里粘贴。
- **分发方式**：内部发放，Windows 安装包（NSIS，可选安装目录），装在同事自己的机器上。
- **未确认**：同事是否都是开发者、团队规模、是否需要共享片段库（当前没有共享或同步机制）。

## Product Purpose

全局快捷键唤起搜索窗 → 关键字检索 → 回车把片段正文写入系统剪贴板 → 窗口自动关闭。另有一个管理窗负责片段的增删改查、筛选、导入导出和设置。

它存在的理由是**快**：从按下快捷键到内容进剪贴板，全程不碰鼠标。

成功意味着：这条路径在同事的机器上稳定地快，且片段数据从不丢失或静默损坏。

## Positioning

**热键到剪贴板这一条路径的速度，是它最不能输的一点。**（用户确认，只选了这一个。）

支撑这一点的既有做法（代码事实）：

- 搜索在渲染层内存中完成，全量片段已加载，检索零 IPC 往返。
- 加权打分：标题 > 标签 > 说明 > 正文；多词为 AND 语义。
- 回车即复制并关窗；可选「复制后保留搜索窗」用于连续取用。
- 搜索窗由全局快捷键直接唤起并聚焦输入框。

同类工具可以照抄功能，但只要这条路径变慢、变多步，产品就失去意义。

## Operating Context

- Windows 桌面，与编辑器 / IDE / 终端同时使用；应用常驻托盘，关窗不退出。
- 两个窗口：搜索窗（快进快出）与管理窗（增删改查、设置）。
- 全局快捷键可能与其他应用冲突：注册失败时保留旧快捷键继续生效，并在设置面板和托盘菜单说明失败原因。
- 中文输入法组合态下 Enter 用于选词，不能被当成「复制并关窗」。
- 数据与设置都在 `%APPDATA%\snippet-manager\` 下的两个 JSON 文件，可手工查看、备份、修改；修改快捷键的兜底路径是直接改 `settings.json`（需重启）。
- 团队内部使用意味着：同事机器上的行为要可预期，失败要有看得懂的原因，而不是只有日志。

## Capabilities and Constraints

**已具备的功能（代码事实）**

- 全局快捷键唤起搜索窗（默认 `Ctrl+Shift+Space`，可在设置面板重新录制，保存即生效）。
- 关键字搜索、加权排序、`↑↓` 选择、`Enter` 复制、`Esc` 关闭、`Ctrl+,` 打开管理窗。
- 「复制后保留搜索窗」开关。
- 管理窗：片段增删改查、语言 / 标签筛选、代码编辑（Tab 缩进）、置顶、删除后撤销。
- 导入 / 导出全部片段为 JSON（导入按 id 去重）。
- 语法高亮（highlight.js），支持 14 种语言：plaintext / json / javascript / typescript / yaml / xml / html / css / scss / bash / sql / python / go / markdown。
- 使用统计：`copyCount`、`lastCopiedAt`（只读，不接受普通更新改写）。
- 启动诊断：读盘时被跳过的坏记录条数会提示用户。
- 失败可见：保存 / 删除 / 快捷键注册失败都显示具体原因，不静默失败。

**技术约束**

- Electron 33 + electron-vite + Vite 5 + Vue 3 + TypeScript + Pinia；打包 electron-builder（NSIS）。
- **仅 Windows**（用户确认），不预留 macOS / Linux。
- 渲染层经 `contextBridge` 隔离，只能调用 `src/shared/types.ts` 中 `Api` 声明的方法。
- 存储：原子写（临时文件 + rename），覆盖前生成 `snippets.json.bak`，解析失败的文件改名为 `snippets.corrupt-<时间戳>.json` 留证。
- 无账号、无云、无同步；共享片段需要靠导出 / 导入文件手工传递。

**未决**

- 产品名与目录名不一致：对外名 `Snippet Manager`（`productName`），包名 `snippet-manager`，仓库目录 `config-manager`。以哪个为准未确认。
- 版本 0.1.0；是否还有未列入 README 的内部约定未确认。

## Brand Commitments

- 名称：Snippet Manager（未确认是否为最终名，见上）。
- 界面语言：简体中文（`index.html` 为 `lang="zh-CN"`），文案是直白的操作提示（如「搜索代码片段…  回车复制  Esc 关闭」）。
- 语气：说人话、给原因。错误提示剥掉 Electron 的 IPC 前缀，只留中文业务消息；统计写入失败等不影响主流程的问题只记日志、不打扰用户。
- 资产：`resources/icon.ico`、`resources/icon.png`；无其他品牌资产。
- 许可：MIT；作者 liang-xinlong。

## Evidence on Hand

- `README.md`：功能、技术栈、快捷键、数据存储说明。
- `AGENTS.md` 与 `docs/agents/`（issue-tracker / triage-labels / domain）。
- `src/shared/search.test.ts`：搜索打分与排序的单元测试。
- 源码 `src/main`、`src/preload`、`src/renderer`、`src/shared`。
- **没有**：用户研究、试用反馈、使用数据、案例或证言。任何对外说法都不能引用不存在的用户证言或数据。
- `AGENTS.md` 引用的 `GLOSSARY.md` 与 `docs/adr/` 目前不存在。

## Product Principles

1. **热键到剪贴板优先。** 任何新功能都不得给唤起、检索、复制这条路径增加步骤或等待。
2. **失败必须可见且有原因。** 保存、删除、注册失败要说明具体原因；数据宁可留证也不静默丢弃。
3. **数据是用户的本地文件。** 不引入账号、云或锁定格式；JSON 可导出、可备份、可手工改。
4. **键盘是主路径，鼠标是备选。** 核心操作都能不碰鼠标完成。
5. **在别人的机器上也要可预期。** 面向团队内部，快捷键冲突、数据异常等要有看得懂的提示，而不是只有日志。

## Accessibility & Inclusion

- 键盘驱动是核心路径（已具备）；输入法组合态下的 Enter 已有保护。
- 组件目前**没有** `aria-*` / `role` 标注（代码事实）。
- 未确立无障碍合规标准；是否需要达到某个标准未确认。
