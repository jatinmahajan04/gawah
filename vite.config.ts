/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// GitHub Pages serves the app from /gawah/; dev and tests use /.
export default defineConfig(({ command }) => ({
  base: command === 'build' && process.env.GITHUB_PAGES ? '/gawah/' : '/',
  plugins: [react()],
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
}))
