import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'

export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      name: 'planner-cache-version',
      apply: 'build',
      async closeBundle() {
        const root = resolve(import.meta.dirname, 'dist/garden-planner')
        const html = await readFile(resolve(root, 'index.html'), 'utf8')
        const workerPath = resolve(root, 'garden-planner-sw.js')
        const worker = await readFile(workerPath, 'utf8')
        const hash = createHash('sha256').update(html).update(worker)
        for (const file of ['garden-planner.webmanifest', 'garden-planner-icon-192.png', 'garden-planner-icon-512.png']) {
          hash.update(await readFile(resolve(root, file)))
        }
        const digest = hash.digest('hex').slice(0, 16)
        await writeFile(workerPath, worker.replace('__MORGAN_BUILD_ID__', digest))
      },
    },
  ],
  resolve: { alias: { '@': resolve(import.meta.dirname, 'src') } },
  build: { rollupOptions: { input: { main: resolve(import.meta.dirname, 'index.html'), planner: resolve(import.meta.dirname, 'garden-planner/index.html') } } },
})
