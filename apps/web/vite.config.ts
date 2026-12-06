import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // Served from the root of a custom domain. If you ever serve from
  // https://<user>.github.io/<repo>/ instead, set base to "/<repo>/".
  base: "/",
  server: { port: 5173 },
});
