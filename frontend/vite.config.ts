import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  resolve: {
    extensions: [".tsx", ".ts", ".jsx", ".js"],
  },
  server: {
    proxy: {
      "/auth":      "http://localhost:8000",
      "/jobs":      "http://localhost:8000",
      "/predict":   "http://localhost:8000",
      "/erp":       "http://localhost:8000",
      "/machines":  "http://localhost:8000",
      "/logs":      "http://localhost:8000",
      "/agent":     "http://localhost:8000",
      "/operator":  "http://localhost:8000",
      "/gantt":     "http://localhost:8000",
      "/qc":        "http://localhost:8000",
      "/dispatch":  "http://localhost:8000",
      "/closure":   "http://localhost:8000",
      "/daily-targets": "http://localhost:8000",
      "/sales":     "http://localhost:8000",
    },
  },
});