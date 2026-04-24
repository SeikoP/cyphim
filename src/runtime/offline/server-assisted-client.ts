import type { RuntimeDownloadRequest } from "../api/types";

export type OfflineResolverJobStatus = "pending" | "processing" | "completed" | "failed";

export interface OfflineResolverJobResponse {
  id: string;
  status: OfflineResolverJobStatus;
  downloadUrl?: string | null;
  error?: string | null;
}

function buildUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, "")}${path}`;
}

export async function createOfflineResolverJob(
  baseUrl: string,
  request: RuntimeDownloadRequest
): Promise<OfflineResolverJobResponse> {
  const response = await fetch(buildUrl(baseUrl, "/offline/jobs"), {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify({
      movieSlug: request.movieSlug,
      movieName: request.movieName,
      episodeName: request.episodeName,
      episodeSlug: request.episodeSlug || null,
      posterUrl: request.posterUrl || null,
      sourceUrl: request.sourceUrl,
    }),
  });

  if (!response.ok) {
    throw new Error(`Offline resolver tạo job thất bại (HTTP ${response.status}).`);
  }

  return response.json() as Promise<OfflineResolverJobResponse>;
}

export async function getOfflineResolverJob(
  baseUrl: string,
  jobId: string
): Promise<OfflineResolverJobResponse> {
  const response = await fetch(buildUrl(baseUrl, `/offline/jobs/${encodeURIComponent(jobId)}`), {
    method: "GET",
    headers: {
      accept: "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`Offline resolver đọc job thất bại (HTTP ${response.status}).`);
  }

  return response.json() as Promise<OfflineResolverJobResponse>;
}

export async function waitForOfflineResolverDownload(
  baseUrl: string,
  initialJob: OfflineResolverJobResponse,
  onProgress?: (status: OfflineResolverJobStatus) => void
): Promise<string> {
  let currentJob = initialJob;
  const startedAt = Date.now();

  while (Date.now() - startedAt < 5 * 60 * 1000) {
    onProgress?.(currentJob.status);

    if (currentJob.status === "completed" && currentJob.downloadUrl) {
      return currentJob.downloadUrl;
    }

    if (currentJob.status === "failed") {
      throw new Error(currentJob.error || "Offline resolver trả về trạng thái thất bại.");
    }

    await new Promise((resolve) => window.setTimeout(resolve, 2000));
    currentJob = await getOfflineResolverJob(baseUrl, currentJob.id);
  }

  throw new Error("Offline resolver quá thời gian chờ xử lý job.");
}

