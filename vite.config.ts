import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

/**
 * js-aruco2 exports through a top-level `this`. Node takes that for
 * `module.exports`; the bundlers (the dev server's dependency pre-bundle and
 * the production build) do not, so each of its files runs with `this` bound
 * to it.
 */
const arucoExports = {
  name: 'aruco-exports',
  transform(code: string, id: string) {
    if (!/node_modules\/js-aruco2\/src\/[^/]+\.js$/.test(id)) return null
    return {
      code: `(function () {\n${code}\n}).call(module.exports)`,
      map: null
    }
  }
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [vue(), { ...arucoExports, apply: 'build', enforce: 'pre' }],
  optimizeDeps: { rolldownOptions: { plugins: [arucoExports] } }
})
