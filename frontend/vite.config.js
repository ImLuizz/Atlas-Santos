import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import deployment from "./vercel.json";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "ATLAS_");
  return {
    plugins: [react()],
    // A prévia do build usa as regras da Vercel. O servidor de desenvolvimento
    // injeta scripts de atualização automática e precisa de outra configuração.
    preview: {
      headers: Object.fromEntries(
        deployment.headers[0].headers.map(({ key, value }) => [key, value])
      ),
    },
    server: {
      port: 5173,
      host: true,
      proxy: {
        "/api": {
          target: env.ATLAS_API_ORIGIN || "http://127.0.0.1:8000",
          changeOrigin: true,
        },
      },
    },
    test: {
      globals: true,
      environment: "jsdom",
      setupFiles: "./src/tests/setup.js",
    },
  };
});
