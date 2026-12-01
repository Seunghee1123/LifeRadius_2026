import { defineConfig, loadEnv } from "vite";
import type { Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { readKakaoJavascriptKey } from "./scripts/api-keys";
import { clientSecurity } from "./scripts/client-security";
import { listingChatDev } from "./scripts/listing-chat-dev";

const projectRoot = fileURLToPath(new URL(".", import.meta.url));
const apiKeyPath = resolve(projectRoot, "apikey.txt");

function reloadKakaoConfiguration(): Plugin {
  return {
    name: "reload-local-kakao-configuration",
    configureServer(server) {
      let pending: ReturnType<typeof setTimeout> | undefined;
      const onFileEvent = (event: string, path: string) => {
        if (!["add", "change", "unlink"].includes(event) || resolve(path) !== apiKeyPath) return;
        clearTimeout(pending);
        pending = setTimeout(() => {
          void server.restart().catch(() => {
            server.config.logger.error("카카오맵 설정을 다시 읽지 못했습니다. apikey.txt 항목을 확인해 주세요.");
          });
        }, 200);
      };
      server.watcher.add(apiKeyPath);
      server.watcher.on("all", onFileEvent);
      server.httpServer?.once("close", () => {
        clearTimeout(pending);
        server.watcher.off("all", onFileEvent);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const javascriptKey = readKakaoJavascriptKey(projectRoot);
  const routingUrl = loadEnv(mode, projectRoot, "TRANSIT_ROUTING_URL").TRANSIT_ROUTING_URL || "";
  return {
    plugins: [react(), reloadKakaoConfiguration(), clientSecurity(projectRoot, javascriptKey), listingChatDev(projectRoot)],
    root: projectRoot,
    base: "./",
    // Do not automatically publish VITE_* variables through import.meta.env.
    envPrefix: [],
    define: {
      __KAKAO_JAVASCRIPT_KEY__: JSON.stringify(javascriptKey),
      __TRANSIT_ROUTING_URL__: JSON.stringify(routingUrl),
    },
    server: {
      port: 5173,
      strictPort: true,
      fs: {
        deny: [".env", ".env.*", "*.{crt,pem,key,p12,pfx,cer,der}", ".npmrc", ".yarnrc.yml", "**/.git/**", "**/apikey.txt"],
      },
    },
    preview: { port: 4173, strictPort: true },
  };
});
