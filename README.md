# Snippet Manager

代码片段管理工具 —— 全局快捷键唤起搜索，关键字检索，回车即复制。

支持 JSON / JavaScript / TypeScript / YAML / XML / HTML / CSS / SCSS / Bash / SQL / Python / Go / Markdown 等格式的代码片段，带语法高亮、语言与标签筛选。

## 功能

- **全局快捷键唤起**：`Ctrl+Shift+Space` 弹出 Spotlight 式搜索面板（可配置）。
- **关键字搜索**：加权打分（标题 > 标签 > 说明 > 正文），多词 AND 匹配。
- **回车复制**：选中片段按 Enter 直接写入系统剪贴板，窗口自动关闭。
- **复制后保留窗口**：设置面板可开关，开启后回车复制不关窗，便于连续取用多个片段。
- **键盘驱动**：`↑↓` 选择、`Enter` 复制、`Esc` 关闭、`Ctrl+,` 打开管理窗。
- **管理窗**：片段的增删改查、语言/标签筛选、代码编辑（Tab 缩进）。
- **设置面板**：管理窗右上角「设置」可重新录制全局快捷键，保存即生效、无需重启；注册失败时面板内显示失败原因。
- **失败提示**：保存 / 删除失败时在管理窗工具栏用红字提示具体原因，不静默失败。
- **语法高亮**：基于 highlight.js。
- **托盘常驻**：关闭窗口不退出，单击托盘图标切换搜索面板。

## 技术栈

| 层 | 选型 |
|---|---|
| 桌面框架 | Electron 33 |
| 构建 | electron-vite + Vite 5 |
| 前端 | Vue 3 + TypeScript + Pinia |
| 打包 | electron-builder (NSIS) |
| 高亮 | highlight.js |

## 开发

```bash
npm install
npm run dev        # 启动开发环境（含 HMR）
```

## 类型检查与构建

```bash
npm run typecheck  # 主进程 + 渲染层类型检查
npm run build      # 构建到 out/（不打包）
```

## 打包 Windows 安装包

```bash
npm run package:win   # 产物在 dist/
```

图标分两份：`resources/icon.ico` 用于 Windows 安装包与生成 exe 的图标（由 `electron-builder.yml` 的 `win.icon` 指定）；`resources/icon.png` 复制到打包产物的 resources 目录，供主进程设置窗口与托盘图标。

渲染层运行时依赖（vue / pinia / highlight.js）声明在 `devDependencies`，已由 Vite 打进 `out/renderer` 的 bundle，打包时不再作为 `node_modules` 重复进入 asar。

## 快捷键

| 快捷键 | 作用 |
|---|---|
| `Ctrl+Shift+Space` | 唤起 / 关闭搜索面板（全局） |
| `↑` / `↓` | 选择片段 |
| `Enter` | 复制选中片段正文到剪贴板 |
| `Esc` | 关闭搜索面板 |
| `Ctrl` + `,` | 从搜索面板打开管理窗 |

全局快捷键可在管理窗的「设置」面板里重新录制。设置面板除快捷键外，还可切换「复制后保留搜索窗」（默认关闭，即复制后自动关窗；开启后回车复制不关窗，窗口保持当前搜索结果）。

修改全局快捷键：

1. 主路径：管理窗右上角 →「设置」→「重新录制」→ 按下新组合 → 保存，即时生效，无需重启。
2. 兜底：直接编辑 `%APPDATA%\snippet-manager\settings.json` 里的 `searchShortcut`（Electron Accelerator 格式，如 `"Alt+Space"`），此路径需重启应用才会重新注册。

注册失败（新快捷键被其他应用占用）时，应用保留旧快捷键继续生效，设置面板会显示失败原因；托盘菜单在快捷键未生效时会标注「未生效」并提示去「设置」重新录制。

## 数据存储

- 片段数据：`%APPDATA%\snippet-manager\snippets.json`
- 应用设置：`%APPDATA%\snippet-manager\settings.json`

目录名取自 `app.getPath('userData')`，由 `package.json` 的 `name`（`snippet-manager`）决定；`electron-builder.yml` 的 `productName` 只影响安装包与产品显示名，不改变该目录。

两个文件都走 `src/main/atomic-write.ts`：先写临时文件（tmp 名带 UUID，避免并发写互相覆盖），再 rename 到目标路径，保证最终文件要么是旧内容、要么是完整新内容。`snippets.json` 覆盖前会先复制一份 `snippets.json.bak`；解析失败的文件会被改名为 `snippets.corrupt-<时间戳>.json` 留在同目录留证，不会静默丢弃。

## 目录结构

```
src/
├── shared/            # 三端共享：类型定义 + 搜索算法
│   ├── types.ts
│   └── search.ts
├── main/              # 主进程
│   ├── index.ts       # 生命周期、单实例锁
│   ├── windows.ts     # 搜索窗 / 管理窗管理
│   ├── store.ts       # JSON 原子存储
│   ├── atomic-write.ts # 临时文件 + rename 原子写（store / settings 共用）
│   ├── validate.ts    # IPC 入参校验
│   ├── settings.ts    # 设置读写
│   ├── ipc.ts         # IPC 通道注册
│   ├── shortcut.ts    # 全局快捷键
│   ├── tray.ts        # 系统托盘
│   └── app-state.ts   # 跨模块共享状态
├── preload/
│   └── index.ts       # contextBridge 受控 API
└── renderer/
    └── src/
        ├── App.vue            # 按 hash 路由两个视图
        ├── views/
        │   ├── SearchPalette.vue  # 搜索面板
        │   └── Manager.vue        # 管理窗
        ├── components/
        │   ├── CodeBlock.vue      # 语法高亮
        │   └── SettingsPanel.vue  # 设置面板（快捷键录制）
        ├── stores/snippets.ts     # Pinia store
        └── assets/styles/base.css
```

## 架构要点

- **双窗口模型**：搜索窗（无边框、透明、失焦隐藏、置顶）与管理窗（常规窗口）复用同一渲染入口，通过 URL hash（`#/search` / `#/manager`）区分视图。
- **安全隔离**：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`，渲染层仅能调用 preload 经 contextBridge 暴露的白名单 API，并设有 CSP；同时拦截拖放文件与意外导航（主进程 `will-navigate` + 渲染层 dragover/drop 各收一层）。
- **搜索在渲染层**：全量片段启动时加载到内存，搜索算法在渲染层执行，零 IPC 往返、即时响应。
- **原子存储**：内存缓存 + 写穿落盘，临时文件 + rename 保证原子性。
