# Snippet Manager

代码片段管理工具 —— 全局快捷键唤起搜索，关键字检索，回车即复制。

支持 JSON / JavaScript / TypeScript / YAML / XML / HTML / CSS / SCSS / Bash / SQL / Python / Go / Markdown 等格式的代码片段，带语法高亮、语言与标签筛选。

## 功能

- **全局快捷键唤起**：`Ctrl+Shift+Space` 弹出 Spotlight 式搜索面板（可配置）。
- **关键字搜索**：加权打分（标题 > 标签 > 说明 > 正文），多词 AND 匹配。
- **回车复制**：选中片段按 Enter 直接写入系统剪贴板，窗口自动关闭。
- **键盘驱动**：`↑↓` 选择、`Enter` 复制、`Esc` 关闭、`Ctrl+,` 打开管理窗。
- **管理窗**：片段的增删改查、语言/标签筛选、代码编辑（Tab 缩进）。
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
npm run package:win
# 产物在 dist/ 目录下
```

> 未提供 `resources/icon.ico` 时使用 Electron 默认图标。替换图标后可在 `electron-builder.yml` 的 `win.icon` 指定。

## 快捷键

| 快捷键 | 作用 |
|---|---|
| `Ctrl+Shift+Space` | 唤起 / 关闭搜索面板（全局） |
| `↑` / `↓` | 选择片段 |
| `Enter` | 复制选中片段正文到剪贴板 |
| `Esc` | 关闭搜索面板 |
| `Ctrl` + `,` | 从搜索面板打开管理窗 |

修改默认快捷键：编辑 `%APPDATA%/Snippet Manager/settings.json` 中的 `searchShortcut`（Electron Accelerator 格式，如 `"Alt+Space"`），重启应用生效。

## 数据存储

- 片段数据：`%APPDATA%/Snippet Manager/snippets.json`
- 应用设置：`%APPDATA%/Snippet Manager/settings.json`

均为本地 JSON 文件，写入采用「临时文件 + rename」原子写，防止损坏。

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
        │   └── CodeBlock.vue      # 语法高亮
        ├── stores/snippets.ts     # Pinia store
        └── assets/styles/base.css
```

## 架构要点

- **双窗口模型**：搜索窗（无边框、透明、失焦隐藏、置顶）与管理窗（常规窗口）复用同一渲染入口，通过 URL hash（`#/search` / `#/manager`）区分视图。
- **安全隔离**：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`，渲染层仅能调用 preload 经 contextBridge 暴露的白名单 API，并设有 CSP。
- **搜索在渲染层**：全量片段启动时加载到内存，搜索算法在渲染层执行，零 IPC 往返、即时响应。
- **原子存储**：内存缓存 + 写穿落盘，临时文件 + rename 保证原子性。
