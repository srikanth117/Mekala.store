import { defineConfig } from "vite";

export default defineConfig({
  esbuild: {
    jsx: "automatic",
  },
  server: {
    host: "0.0.0.0",
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "appwrite", test: /node_modules\/appwrite/ },
            { name: "react", test: /node_modules\/(react|react-dom)/ },
          ],
        },
      },
    },
  },
});
