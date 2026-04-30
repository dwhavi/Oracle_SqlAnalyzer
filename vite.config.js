import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'
import { viteSingleFile } from 'vite-plugin-singlefile'

// VITE_PAGE 환경변수로 페이지 선택 (기본: main)
const page = process.env.VITE_PAGE || 'main'

const pages = {
  main: {
    entry: './index.html',
    outDir: 'dist',
  },
  anonymizer: {
    entry: './anonymizer.html',
    outDir: 'dist',
  },
}

const { entry, outDir } = pages[page] || pages.main

export default defineConfig({
  plugins: [
    react(),
    viteSingleFile(),   // JS+CSS를 HTML에 완전 인라인 (file:// 직접 열기 지원)
  ],
  base: './',
  build: {
    outDir,
    emptyOutDir: page === 'main',   // main 빌드 시에만 dist 초기화
    assetsDir: 'assets',
    sourcemap: false,
    assetsInlineLimit: 100_000_000,
    rollupOptions: {
      input: entry,
    },
  },
  resolve: {
    alias: {
      '@': '/src',
    },
  },
})
