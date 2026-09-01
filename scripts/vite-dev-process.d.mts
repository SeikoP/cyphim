import type { ChildProcess } from "node:child_process";

export interface SpawnViteDevServerOptions {
  projectRoot: string;
  vitePort: number;
  env: Record<string, string | undefined>;
  nodeExecutable?: string;
}

export function spawnViteDevServer(options: SpawnViteDevServerOptions): ChildProcess;
