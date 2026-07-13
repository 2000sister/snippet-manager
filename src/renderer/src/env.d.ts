/// <reference types="vite/client" />

import type { Api } from '../../shared/types'

// 声明渲染层全局 window.api（由 preload 经 contextBridge 注入）
declare global {
  interface Window {
    api: Api
  }
}

// Vue 单文件组件的类型声明，使 TS 能识别 .vue 导入
declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<
    Record<string, never>,
    Record<string, never>,
    unknown
  >
  export default component
}

export {}
