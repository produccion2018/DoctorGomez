// Configuración propia de las pruebas (Vitest), sin los plugins de la app (TanStack Start convierte las
// funciones del servidor en llamadas RPC; las pruebas ejecutan el código real del servidor).
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { environment: "node", include: ["tests/**/*.test.ts"], testTimeout: 30_000, hookTimeout: 60_000 },
});
