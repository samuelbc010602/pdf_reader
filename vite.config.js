
import path from "path"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [react(), tailwindcss()],

  resolve: {
    alias: [
      { find: "@", replacement: path.resolve(__dirname, "./src") },
      // pdfme's barcode engine (~2 MB) is loaded on demand; see src/lib/lazyBwip.js.
      { find: /^bwip-js$/, replacement: path.resolve(__dirname, "./src/lib/lazyBwip.js") },
    ],
  },

  define: {
    __DEV_MODE__: JSON.stringify(true),
    __DEV_SCENARIO__: JSON.stringify("signing"),
  },

  server: {
    // Lets the dev server be shared through an ngrok tunnel (private demo
    // links). Access control happens in ngrok (see ngrok-policy.yml).
    allowedHosts: [".ngrok-free.app", ".ngrok-free.dev", ".ngrok.app"],
    proxy: {
      "/api": {
        target: "http://127.0.0.1:5000",
        changeOrigin: true,
      },
    },
  },

  optimizeDeps: {
    include: [
      "use-sync-external-store",
      "use-sync-external-store/shim"
    ],
  },
})
