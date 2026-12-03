import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ command, isPreview }) => ({
  plugins: [react()],
  // GitHub Pages (https://shimonhaga.github.io/market-routing/) で配信するため、ビルドとそのプレビューではサブパスにする (ADR 0012)
  base: command === 'build' || isPreview ? '/market-routing/' : '/',
}))
