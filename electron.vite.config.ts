import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import vue from '@vitejs/plugin-vue'
import type { Plugin } from 'vite'

/**
 * 按环境注入 CSP。
 *
 * 为什么不做成静态 meta：
 * - 开发态 Vite HMR 走 WebSocket（connect-src 需要 ws:），且 Vue 运行时依赖内联样式；
 * - 生产态的 CSS 已被 Vite 抽成独立文件、也没有 WS 连接，同一条策略等于白白放开两处口子。
 * 生产态额外收紧 object-src / base-uri，兜住 <object> 与 <base> 劫持面。
 */
function cspPlugin(): Plugin {
  const DEV =
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ws:;"
  const PROD =
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none';"

  return {
    name: 'inject-csp',
    transformIndexHtml(_html, ctx) {
      return [
        {
          tag: 'meta',
          attrs: {
            'http-equiv': 'Content-Security-Policy',
            content: ctx.server ? DEV : PROD
          },
          // 注入到 <head> 末尾而非最前面：让 <meta charset> 保持在首位（规范要求 charset 尽早出现）
          injectTo: 'head'
        }
      ]
    }
  }
}

// electron-vite 三入口构建配置：main(主进程) / preload(预加载) / renderer(Vue 渲染层)
export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/main/index.ts') },
        // 主进程输出 CJS，避免 Electron 对 ESM 的兼容性差异
        output: { format: 'cjs', entryFileNames: '[name].js' }
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/preload/index.ts') },
        output: { format: 'cjs', entryFileNames: '[name].js' }
      }
    }
  },
  renderer: {
    root: 'src/renderer',
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/renderer/index.html') }
      }
    },
    resolve: {
      alias: {
        '@renderer': resolve(__dirname, 'src/renderer/src'),
        '@shared': resolve(__dirname, 'src/shared')
      }
    },
    plugins: [vue(), cspPlugin()]
  }
})
