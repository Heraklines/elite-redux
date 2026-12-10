// Dev server for sprite review: dev tools on, overlay folder served before assets/.
import { spawn } from "node:child_process";

const env = {
  ...process.env,
  VITE_DEV_TOOLS: "1",
  VITE_ASSET_OVERLAY: process.env.VITE_ASSET_OVERLAY || "D:/AI/gigatriage/impl/overlay",
};
spawn("npx", ["vite", "--mode", "development"], { stdio: "inherit", shell: true, env }).on("exit", code =>
  process.exit(code ?? 0),
);
