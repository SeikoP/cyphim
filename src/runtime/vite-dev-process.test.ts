import http from "node:http";
import net from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import type { ChildProcess } from "node:child_process";
import { spawnViteDevServer } from "../../scripts/vite-dev-process.mjs";

let child: ChildProcess | null = null;

async function reservePort(): Promise<number> {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function waitForHttp(port: number): Promise<boolean> {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const ready = await new Promise<boolean>((resolve) => {
      const request = http.get(`http://127.0.0.1:${port}/`, (response) => {
        response.resume();
        resolve((response.statusCode || 0) < 500);
      });
      request.once("error", () => resolve(false));
    });
    if (ready) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

afterEach(() => {
  child?.kill();
  child = null;
});

describe("Vite dev background process", () => {
  it("uses the explicitly selected Node executable", async () => {
    child = spawnViteDevServer({
      projectRoot: process.cwd(),
      vitePort: await reservePort(),
      env: process.env,
      nodeExecutable: `${process.execPath}.missing`,
    });

    const error = await new Promise<NodeJS.ErrnoException>((resolve, reject) => {
      child?.once("error", resolve);
      setTimeout(() => reject(new Error("Expected the selected executable to fail")), 2_000);
    });
    expect(error.code).toBe("ENOENT");
  });

  it("stays alive and serves HTTP when detached on Windows", async () => {
    const vitePort = await reservePort();
    const hmrPort = await reservePort();
    child = spawnViteDevServer({
      projectRoot: process.cwd(),
      vitePort,
      env: { ...process.env, CY_PHIM_VITE_HMR_PORT: String(hmrPort) },
    });

    await expect(waitForHttp(vitePort)).resolves.toBe(true);
    expect(child?.exitCode).toBeNull();
  }, 15_000);
});
