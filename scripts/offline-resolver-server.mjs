import { createServer } from "node:http";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
import { spawn } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const dataRoot = process.env.OFFLINE_RESOLVER_DATA_DIR
  ? path.resolve(process.env.OFFLINE_RESOLVER_DATA_DIR)
  : path.join(repoRoot, ".offline-resolver");
const jobsDir = path.join(dataRoot, "jobs");
const toolsDir = path.join(dataRoot, "tools");
const host = process.env.OFFLINE_RESOLVER_HOST || "0.0.0.0";
const port = Number(process.env.OFFLINE_RESOLVER_PORT || "4319");
const publicBaseUrl = (process.env.OFFLINE_RESOLVER_PUBLIC_URL || `http://127.0.0.1:${port}`).replace(/\/+$/, "");

/** @typedef {"pending"|"processing"|"completed"|"failed"} JobStatus */

/** @type {Map<string, any>} */
const jobs = new Map();

async function ensureDirs() {
  await mkdir(jobsDir, { recursive: true });
  await mkdir(toolsDir, { recursive: true });
}

function json(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "content-type",
    "content-length": Buffer.byteLength(body),
  });
  res.end(body);
}

function setCors(res) {
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-methods", "GET,POST,OPTIONS");
  res.setHeader("access-control-allow-headers", "content-type");
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

function createJobId() {
  return crypto.randomUUID();
}

function updateJob(jobId, patch) {
  const current = jobs.get(jobId);
  if (!current) return;
  const next = {
    ...current,
    ...patch,
    updatedAt: Date.now(),
  };
  jobs.set(jobId, next);
}

function getJobResponse(job) {
  return {
    id: job.id,
    status: job.status,
    downloadUrl: job.downloadUrl || null,
    error: job.error || null,
    progressLabel: job.progressLabel || null,
    updatedAt: job.updatedAt,
  };
}

function extractAssignedString(source, variableName) {
  const patterns = [
    `const ${variableName} = `,
    `let ${variableName} = `,
    `var ${variableName} = `,
    `${variableName}: `,
  ];

  for (const pattern of patterns) {
    const offset = source.indexOf(pattern);
    if (offset === -1) continue;
    const start = offset + pattern.length;
    const remainder = source.slice(start).trimStart();
    const quote = remainder[0];
    if (quote !== '"' && quote !== "'") continue;
    const endOffset = remainder.slice(1).indexOf(quote);
    if (endOffset === -1) continue;
    return remainder.slice(1, endOffset + 1);
  }

  return null;
}

function resolveUrl(base, target) {
  return new URL(target, base).toString();
}

async function resolveEmbedSource(sourceUrl) {
  if (/\.m3u8(\?|$)/i.test(sourceUrl) || /\.(mp4|webm|mkv|mov)(\?|$)/i.test(sourceUrl)) {
    return sourceUrl;
  }

  const response = await fetch(sourceUrl, {
    headers: {
      "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) CyPhimResolver/1.0 Safari/537.36",
    },
  });
  if (!response.ok) {
    throw new Error(`Embed trả HTTP ${response.status}.`);
  }

  const html = await response.text();
  const embeddedUrl = extractAssignedString(html, "url");
  if (!embeddedUrl) {
    throw new Error("Không parse được URL media từ trang embed.");
  }

  return resolveUrl(sourceUrl, embeddedUrl);
}

function runProcess(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"],
      shell: process.platform === "win32",
      windowsHide: true,
      ...options,
    });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr?.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
        return;
      }
      reject(new Error(stderr.trim() || stdout.trim() || `${command} thất bại với exit code ${code}`));
    });
  });
}

async function downloadFile(url, destination) {
  const response = await fetch(url);
  if (!response.ok || !response.body) {
    throw new Error(`Không tải được file nhị phân từ ${url} (HTTP ${response.status}).`);
  }
  await mkdir(path.dirname(destination), { recursive: true });
  const fileStream = createWriteStream(destination);
  await new Promise((resolve, reject) => {
    response.body.pipe(fileStream);
    response.body.on("error", reject);
    fileStream.on("finish", resolve);
    fileStream.on("error", reject);
  });
}

async function ensureBinary(binaryName, downloadUrl) {
  const localName = process.platform === "win32" ? `${binaryName}.exe` : binaryName;
  const managedBinary = path.join(toolsDir, localName);

  try {
    await stat(managedBinary);
    return managedBinary;
  } catch {}

  const whichCommand = process.platform === "win32" ? "where" : "which";
  try {
    const { stdout } = await runProcess(whichCommand, [localName]);
    const found = stdout.split(/\r?\n/).map((line) => line.trim()).find(Boolean);
    if (found) return found;
  } catch {}

  if (process.platform !== "win32") {
    throw new Error(`Không tìm thấy ${binaryName} trong PATH.`);
  }

  await downloadFile(downloadUrl, managedBinary);
  return managedBinary;
}

async function ensureYtDlp() {
  return ensureBinary("yt-dlp", "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe");
}

async function ensureFfmpeg() {
  const localName = process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg";
  const managedBinary = path.join(toolsDir, localName);

  try {
    await stat(managedBinary);
    return managedBinary;
  } catch {}

  const whichCommand = process.platform === "win32" ? "where" : "which";
  try {
    const { stdout } = await runProcess(whichCommand, [localName]);
    const found = stdout.split(/\r?\n/).map((line) => line.trim()).find(Boolean);
    if (found) return found;
  } catch {}

  if (process.platform !== "win32") {
    throw new Error("Không tìm thấy ffmpeg trong PATH.");
  }

  const archivePath = path.join(toolsDir, "ffmpeg-release-essentials.zip");
  const ffmpegBinary = path.join(toolsDir, "ffmpeg.exe");
  await downloadFile("https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip", archivePath);
  const extractRoot = path.join(toolsDir, "ffmpeg-extract");
  await rm(extractRoot, { recursive: true, force: true });
  await mkdir(extractRoot, { recursive: true });
  await runProcess("powershell", [
    "-NoProfile",
    "-ExecutionPolicy",
    "Bypass",
    "-Command",
    `Expand-Archive -LiteralPath '${archivePath}' -DestinationPath '${extractRoot}' -Force`,
  ]);

  const entries = await readdir(extractRoot, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const candidate = path.join(extractRoot, entry.name, "bin", "ffmpeg.exe");
    try {
      await stat(candidate);
      await writeFile(ffmpegBinary, await readFile(candidate));
      return ffmpegBinary;
    } catch {}
  }
  throw new Error("Không tìm thấy ffmpeg.exe trong gói đã tải.");
}

function looksLikeTransportStream(buffer) {
  if (buffer.length < 188) return false;
  if (buffer[0] !== 0x47) return false;
  let matches = 1;
  for (const offset of [188, 376]) {
    if (buffer.length > offset && buffer[offset] === 0x47) {
      matches += 1;
    }
  }
  return matches >= 2;
}

async function maybeRemuxTransportStream(filePath) {
  const header = await readFile(filePath);
  if (!looksLikeTransportStream(header.subarray(0, Math.min(header.length, 564)))) {
    return filePath;
  }

  const ffmpegBinary = await ensureFfmpeg();
  const remuxPath = filePath.replace(/\.mp4$/i, ".remux.mp4");
  await runProcess(ffmpegBinary, [
    "-y",
    "-i",
    filePath,
    "-c",
    "copy",
    "-movflags",
    "+faststart",
    remuxPath,
  ]);
  await rm(filePath, { force: true });
  await rename(remuxPath, filePath);
  return filePath;
}

async function downloadResolvedSource(job) {
  const ytDlp = await ensureYtDlp();
  const outputPath = path.join(job.directory, `${job.safeBaseName}.mp4`);
  await mkdir(job.directory, { recursive: true });

  const args = [
    "--newline",
    "--no-part",
    "--force-overwrites",
    "-o",
    outputPath,
    job.resolvedUrl,
  ];

  await runProcess(ytDlp, args, { cwd: job.directory });
  return maybeRemuxTransportStream(outputPath);
}

function sanitizeFileName(input) {
  return input.replace(/[^a-z0-9._-]+/gi, "_");
}

async function processJob(jobId) {
  const job = jobs.get(jobId);
  if (!job) return;

  try {
    updateJob(jobId, { status: "processing", progressLabel: "Đang resolve nguồn embed..." });
    const resolvedUrl = await resolveEmbedSource(job.sourceUrl);
    updateJob(jobId, { resolvedUrl, progressLabel: "Đang tải và remux nguồn video..." });

    const filePath = await downloadResolvedSource({
      ...job,
      resolvedUrl,
    });

    updateJob(jobId, {
      status: "completed",
      filePath,
      downloadUrl: `${publicBaseUrl}/offline/jobs/${jobId}/download`,
      progressLabel: "Hoàn tất xử lý file offline.",
    });
  } catch (error) {
    updateJob(jobId, {
      status: "failed",
      error: error instanceof Error ? error.message : "Offline resolver thất bại.",
      progressLabel: "Xử lý thất bại.",
    });
  }
}

async function handleCreateJob(req, res) {
  const payload = await readJson(req);
  if (!payload?.sourceUrl || typeof payload.sourceUrl !== "string") {
    json(res, 400, { error: "sourceUrl là bắt buộc." });
    return;
  }

  const jobId = createJobId();
  const safeBaseName = sanitizeFileName(`${payload.movieSlug || "movie"}_${payload.episodeName || "episode"}`);
  const directory = path.join(jobsDir, jobId);
  const job = {
    id: jobId,
    status: "pending",
    sourceUrl: payload.sourceUrl,
    movieSlug: payload.movieSlug || "",
    movieName: payload.movieName || "",
    episodeName: payload.episodeName || "",
    safeBaseName,
    directory,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    progressLabel: "Đã tạo job offline.",
  };
  jobs.set(jobId, job);

  void processJob(jobId);
  json(res, 202, getJobResponse(job));
}

async function handleGetJob(jobId, res) {
  const job = jobs.get(jobId);
  if (!job) {
    json(res, 404, { error: "Không tìm thấy job." });
    return;
  }
  json(res, 200, getJobResponse(job));
}

async function handleDownloadJob(jobId, res) {
  const job = jobs.get(jobId);
  if (!job || job.status !== "completed" || !job.filePath) {
    json(res, 404, { error: "Không tìm thấy file download." });
    return;
  }

  const fileBuffer = await readFile(job.filePath);
  setCors(res);
  res.writeHead(200, {
    "content-type": "video/mp4",
    "content-length": fileBuffer.length,
    "content-disposition": `attachment; filename="${path.basename(job.filePath)}"`,
  });
  res.end(fileBuffer);
}

async function main() {
  await ensureDirs();

  const server = createServer(async (req, res) => {
    try {
      if (!req.url || !req.method) {
        json(res, 400, { error: "Bad request" });
        return;
      }

      if (req.method === "OPTIONS") {
        setCors(res);
        res.writeHead(204);
        res.end();
        return;
      }

      const url = new URL(req.url, publicBaseUrl);

      if (req.method === "GET" && url.pathname === "/health") {
        json(res, 200, { ok: true });
        return;
      }

      if (req.method === "POST" && url.pathname === "/offline/jobs") {
        await handleCreateJob(req, res);
        return;
      }

      const jobMatch = url.pathname.match(/^\/offline\/jobs\/([^/]+)$/);
      if (req.method === "GET" && jobMatch) {
        await handleGetJob(jobMatch[1], res);
        return;
      }

      const downloadMatch = url.pathname.match(/^\/offline\/jobs\/([^/]+)\/download$/);
      if (req.method === "GET" && downloadMatch) {
        await handleDownloadJob(downloadMatch[1], res);
        return;
      }

      json(res, 404, { error: "Not found" });
    } catch (error) {
      json(res, 500, { error: error instanceof Error ? error.message : "Internal server error" });
    }
  });

  server.listen(port, host, () => {
    console.log(`[offline-resolver] listening on ${publicBaseUrl}`);
  });
}

main().catch((error) => {
  console.error("[offline-resolver] failed to start", error);
  process.exit(1);
});
