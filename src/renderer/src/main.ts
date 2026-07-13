import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import './assets/styles/base.css'

// 渲染层入口：挂载 Vue 应用并启用 Pinia 状态管理
createApp(App).use(createPinia()).mount('#app')
