import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'

/**
 * js-aruco2 exports through a top-level `this`. Node and the dev server take
 * that for `module.exports`; the production bundler does not, so the build
 * runs each of its files with `this` bound to it.
 */
const arucoExports: Plugin = {
  name: 'aruco-exports',
  apply: 'build',
  enforce: 'pre',
  transform(code, id) {
    if (!/node_modules\/js-aruco2\/src\/[^/]+\.js$/.test(id)) return null
    return {
      code: `(function () {\n${code}\n}).call(module.exports)`,
      map: null
    }
  }
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [vue(), arucoExports]
})
