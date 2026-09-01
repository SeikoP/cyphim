import { spawn } from "node:child_process";
import path from "node:path";

export function spawnViteDevServer({ projectRoot, vitePort, env, nodeExecutable }) {
  const viteEntrypoint = path.join(projectRoot, "node_modules", "vite", "bin", "vite.js");
  return spawn(
    nodeExecutable || env.CY_PHIM_NODE_EXECUTABLE || process.execPath,
    [viteEntrypoint, "--host", "0.0.0.0", "--port", String(vitePort), "--strictPort"],
    {
      stdio: "ignore",
      env,
      cwd: projectRoot,
      detached: true,
      windowsHide: true,
    },
  );
}
