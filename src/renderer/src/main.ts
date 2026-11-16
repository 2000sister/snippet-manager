import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import './assets/styles/base.css'

// 阻止把文件拖进窗口触发默认导航 / 打开文件
// （主进程 will-navigate 已拦一层，这里在渲染层再收一层，双保险）
for (const type of ['dragover', 'drop'] as const) {
  window.addEventListener(type, (e) => e.preventDefault())
}

// 渲染层入口：挂载 Vue 应用并启用 Pinia 状态管理
createApp(App).use(createPinia()).mount('#app')
