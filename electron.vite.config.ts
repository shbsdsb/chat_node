import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: {
      alias: {
        '@core': resolve(__dirname, 'src/core'),
        '@modules': resolve(__dirname, 'src/modules')
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: {
      alias: {
        '@core': resolve(__dirname, 'src/core'),
        '@modules': resolve(__dirname, 'src/modules')
      }
    }
  },
  renderer: {
    plugins: [react()],
    resolve: {
      alias: {
        '@core': resolve(__dirname, 'src/core'),
        '@modules': resolve(__dirname, 'src/modules')
      }
    }
  }
})
