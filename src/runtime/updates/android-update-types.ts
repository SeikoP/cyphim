export interface AndroidNativeManifest {
  version: string;
  notes: string;
  pubDate: string;
  releaseUrl: string;
  apkUrl: string;
  sha256: string;
}

export interface AndroidDownloadStatus {
  id: string;
  phase: "downloading" | "verifying" | "ready" | "error";
  downloadedBytes: number;
  totalBytes: number;
  errorMessage: string;
}

export interface AndroidInstallCapability {
  canRequestPackageInstalls: boolean;
  permissionSettingsTarget: PermissionSettingsTarget;
}

export type PermissionSettingsTarget = "app-source" | "unknown-sources" | "app-details";
