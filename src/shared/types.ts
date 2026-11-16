/**
 * 共享类型定义 —— 主进程 / 预加载 / 渲染层共同引用
 *
 * 设计思路：将数据模型与 IPC 契约集中在 shared 层，
 * 三端引用同一份类型，避免结构漂移与手写重复类型。
 */

/**
 * 支持的语言清单：用于语言选择器与 highlight.js 高亮注册。
 * 运行时校验与 UI 下拉共用同一份，避免「类型 + 数组」双份维护导致的漂移。
 */
export const SNIPPET_LANGUAGES = [
  'plaintext',
  'json',
  'javascript',
  'typescript',
  'yaml',
  'xml',
  'html',
  'css',
  'scss',
  'bash',
  'sql',
  'python',
  'go',
  'markdown'
] as const

/** 语言枚举：由上面的常量数组派生，取值只在此处维护一份 */
export type SnippetLanguage = (typeof SNIPPET_LANGUAGES)[number]

/** 单个代码片段 */
export interface Snippet {
  /** 唯一标识，crypto.randomUUID() 生成 */
  id: string
  /** 显示名，搜索时最高权重字段 */
  title: string
  /** 语言，决定高亮与筛选 */
  language: SnippetLanguage
  /** 标签数组，用于分类筛选与搜索次权重字段 */
  tags: string[]
  /** 可选说明 */
  description?: string
  /** 代码正文 */
  content: string
  /** 创建时间戳（ms） */
  createdAt: number
  /** 更新时间戳（ms） */
  updatedAt: number
  /** 是否置顶：置顶片段在排序中优先 */
  pinned?: boolean
  /** 被复制到剪贴板的次数 */
  copyCount?: number
  /** 最近一次复制的时间戳（ms） */
  lastCopiedAt?: number
}

/**
 * 新建片段时的输入字段（id 与时间戳由主进程补全）。
 * pinned 可选：允许新建时直接置顶，缺省按 false 落库。
 * 注意 copyCount / lastCopiedAt 是使用统计，只在 recordCopy 通道内累加，
 * 不接受新建或普通更新改写。
 */
export type SnippetInput = Pick<
  Snippet,
  'title' | 'language' | 'tags' | 'description' | 'content' | 'pinned'
>

/**
 * 更新片段时的补丁，所有字段可选。
 * pinned 显式声明为可选布尔项：置顶是用户偏好而非内容，
 * 允许经普通 update 通道切换，copyCount / lastCopiedAt 则只读。
 */
export type SnippetPatch = Partial<SnippetInput> & {
  /** 允许通过普通更新通道切换置顶 */
  pinned?: boolean
}

/** 存储文件结构 */
export interface StoreData {
  /** 预留给后续数据迁移，当前只透传不判断 */
  version: number
  snippets: Snippet[]
}

/** 导入结果：imported 实际新增条数，skipped 因 id 重复被跳过的条数 */
export interface ImportResult {
  imported: number
  skipped: number
}

/** 导出结果：用户取消时 canceled 为 true */
export interface ExportResult {
  canceled: boolean
  /** 实际写入的文件路径（仅成功时有值） */
  path?: string
}

/** 启动诊断：读盘时被跳过的坏记录条数（0 表示无异常） */
export interface StoreDiagnostics {
  droppedOnLoad: number
}

/** 应用设置（独立 settings.json 存储） */
export interface Settings {
  /** 全局唤起搜索窗的快捷键，Electron Accelerator 字符串 */
  searchShortcut: string
  /** 复制片段后是否保留搜索窗（默认 false：复制即关窗） */
  keepOpenAfterCopy: boolean
}

/** 搜索结果：片段 + 得分，便于排序与调试 */
export interface SearchResult {
  snippet: Snippet
  /** 仅用于排序，视图层不直接消费 */
  score: number
}

/**
 * 主进程可向渲染层推送的事件通道白名单。
 * 集中定义于此，使三端共用同一份通道名，预加载层可据此做运行时校验。
 */
export type EventChannel = 'search:shown' | 'snippets:changed'

/**
 * 预加载层通过 contextBridge 暴露给渲染层的 API 契约。
 * 渲染层仅能调用此处声明的方法，无法直接访问 Node / Electron 能力（安全隔离）。
 */
export interface Api {
  snippet: {
    list(): Promise<Snippet[]>
    create(input: SnippetInput): Promise<Snippet>
    update(id: string, patch: SnippetPatch): Promise<Snippet>
    /**
     * 删除片段。
     * 返回 removed 标明是否真的删掉了一条：false 表示该 id 已不存在
     * （常见于双窗口下被其它窗口先删），渲染层据此给出准确提示而非假装成功。
     */
    remove(id: string): Promise<{ removed: boolean }>
    /** 按原 id 加回被删除的片段（撤销删除）；id 已存在时幂等忽略 */
    restore(snippet: Snippet): Promise<void>
    /** 记录一次复制：只加 copyCount 与 lastCopiedAt，不改 updatedAt */
    recordCopy(id: string): Promise<void>
    /** 弹出保存对话框，把全部片段导出为 JSON */
    exportAll(): Promise<ExportResult>
    /** 弹出打开对话框，导入 JSON 片段（按 id 去重，已存在的跳过） */
    importAll(): Promise<ImportResult>
    /** 读取启动诊断（一次性；调用后主进程侧计数清零） */
    diagnostics(): Promise<StoreDiagnostics>
  }
  clipboard: {
    /** 写入文本到系统剪贴板 */
    copy(text: string): Promise<void>
  }
  window: {
    /** 隐藏搜索窗（回车复制后调用） */
    hideSearch(): void
    /** 打开/聚焦管理窗 */
    showManager(): void
  }
  settings: {
    get(): Promise<Settings>
    update(patch: Partial<Settings>): Promise<Settings>
  }
  /**
   * 订阅主进程事件（如 search:shown），返回取消订阅函数。
   * 用于窗口被快捷键唤起时通知渲染层清空输入并聚焦。
   * channel 限定在 EventChannel 白名单内，避免渲染层订阅到无关通道。
   */
  on(channel: EventChannel, cb: (...args: unknown[]) => void): () => void
}
