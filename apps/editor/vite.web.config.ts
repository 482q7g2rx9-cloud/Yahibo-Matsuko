import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';

/* バージョン情報に出す番号と、作った日時（日本時間） */
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const built = new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });

// ブラウザ版（1つの HTML にまとめて、Artifact として公開する）
export default defineConfig({
  // public/ は デスクトップ版の再生ウィンドウ（player.html）だけなので、ブラウザ版には入れない
  publicDir: false,
  define: { __APP_VERSION__: JSON.stringify(pkg.version), __BUILD_TIME__: JSON.stringify(built) },
  build: {
    outDir: 'dist-web',
    emptyOutDir: true,
    target: 'es2020',
    // 読みやすさのため縮めない（Artifact で中を確かめられるように）
    minify: false,
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: {
      input: 'web.html',
      output: { inlineDynamicImports: true },
    },
  },
});
