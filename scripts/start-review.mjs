// Dev server for sprite review: dev tools on, overlay folder served before assets/.
import { spawn } from "node:child_process";

if (!process.env.ASSET_OVERLAY_DIR) {
  console.error(
    "ASSET_OVERLAY_DIR is not set. Point it at the overlay folder, e.g. ASSET_OVERLAY_DIR=/path/to/overlay npm run start:review",
  );
  process.exit(1);
}
const env = { ...process.env, VITE_DEV_TOOLS: "1" };
spawn("npx", ["vite", "--mode", "development"], { stdio: "inherit", shell: true, env }).on("exit", code =>
  process.exit(code ?? 0),
);
