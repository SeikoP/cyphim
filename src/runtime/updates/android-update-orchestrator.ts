import { androidUpdateClient } from "./android-update-client";
import type { AndroidDownloadStatus, AndroidNativeManifest } from "./android-update-types";

type AndroidUpdaterClient = typeof androidUpdateClient;
type StatusListener = (status: AndroidDownloadStatus) => void;
interface OrchestratorOptions {
  client?: AndroidUpdaterClient;
  pollIntervalMs?: number;
  maxPolls?: number;
}

function wait(delayMs: number): Promise<void> {
  return delayMs > 0
    ? new Promise((resolve) => window.setTimeout(resolve, delayMs))
    : Promise.resolve();
}

async function waitForReadyDownload(
  downloadId: string,
  onStatus: StatusListener,
  options: Required<OrchestratorOptions>,
): Promise<void> {
  for (let attempt = 0; attempt < options.maxPolls; attempt += 1) {
    const status = await options.client.getDownloadStatus(downloadId);
    onStatus(status);
    if (status.phase === "ready") return;
    if (status.phase === "error") {
      throw new Error(status.errorMessage || "Android update download failed");
    }
    await wait(options.pollIntervalMs);
  }
  throw new Error("Android update download timed out");
}

function resolveOptions(options: OrchestratorOptions): Required<OrchestratorOptions> {
  return {
    client: options.client ?? androidUpdateClient,
    pollIntervalMs: options.pollIntervalMs ?? 500,
    maxPolls: options.maxPolls ?? 3600,
  };
}

export async function autoDownloadAndroidUpdate(
  manifest: AndroidNativeManifest,
  onStatus: StatusListener,
  options: OrchestratorOptions = {},
): Promise<{ downloadId: string; autoInstallStarted: boolean }> {
  const resolved = resolveOptions(options);
  const downloadId = await resolved.client.startDownload(
    manifest.apkUrl,
    manifest.sha256,
    manifest.version,
  );
  await waitForReadyDownload(downloadId, onStatus, resolved);
  const capability = await resolved.client.getInstallCapability();
  if (!capability.canAttemptSilentInstall) {
    return { downloadId, autoInstallStarted: false };
  }
  await resolved.client.installDownloadedUpdate(downloadId);
  return { downloadId, autoInstallStarted: true };
}

export async function requestAndroidUpdateInstall(
  downloadId: string,
  options: OrchestratorOptions = {},
): Promise<"installing" | "permission-required"> {
  const client = options.client ?? androidUpdateClient;
  const capability = await client.getInstallCapability();
  if (!capability.canRequestPackageInstalls) {
    await client.openInstallPermissionSettings();
    return "permission-required";
  }
  await client.installDownloadedUpdate(downloadId);
  return "installing";
}

export async function retryAndroidUpdateInstall(
  downloadId: string,
  options: OrchestratorOptions = {},
): Promise<"installing" | "permission-required"> {
  const client = options.client ?? androidUpdateClient;
  const capability = await client.getInstallCapability();
  if (!capability.canRequestPackageInstalls) {
    return "permission-required";
  }
  await client.installDownloadedUpdate(downloadId);
  return "installing";
}
