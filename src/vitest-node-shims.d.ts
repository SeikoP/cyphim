declare const process: {
  cwd(): string;
  execPath: string;
  env: Record<string, string | undefined>;
};

declare module "node:fs" {
  export function existsSync(path: string): boolean;
  export function readFileSync(path: string, encoding: BufferEncoding): string;
}

declare module "node:path" {
  export function join(...paths: string[]): string;
}

declare module "node:http" {
  interface IncomingMessage {
    statusCode: number | undefined;
    resume(): void;
  }
  interface ClientRequest {
    once(event: string, listener: (...args: unknown[]) => void): ClientRequest;
  }
  function get(url: string, callback: (res: IncomingMessage) => void): ClientRequest;
}

declare module "node:net" {
  interface Server {
    listen(port: number, host: string, callback: () => void): void;
    address(): { port: number } | string | null;
    close(callback: (error?: Error) => void): void;
  }
  function createServer(): Server;
}

declare module "node:child_process" {
  interface ChildProcess {
    kill(): boolean;
    exitCode: number | null;
    once(event: string, listener: (err: NodeJS.ErrnoException) => void): ChildProcess;
  }
}

type BufferEncoding = "utf8";

declare namespace NodeJS {
  interface ErrnoException extends Error {
    code: string;
  }
}
