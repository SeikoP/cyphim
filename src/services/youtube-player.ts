export interface YouTubePlayerErrorEvent {
  data: number;
}

export interface YouTubePlayerApi {
  Player: new (
    iframe: HTMLIFrameElement,
    options: { events?: { onError?: (event: YouTubePlayerErrorEvent) => void } },
  ) => { destroy: () => void };
}

declare global {
  interface Window {
    YT?: YouTubePlayerApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<YouTubePlayerApi> | null = null;

export function loadYouTubePlayerApi(): Promise<YouTubePlayerApi> {
  if (typeof window === "undefined") return Promise.reject(new Error("YouTube chỉ khả dụng trong trình duyệt."));
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;

  const promise = new Promise<YouTubePlayerApi>((resolve, reject) => {
    const ready = () => {
      if (window.YT?.Player) resolve(window.YT);
      else reject(new Error("YouTube Player API không sẵn sàng."));
    };
    const previousReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previousReady?.();
      ready();
    };

    const existingScript = document.querySelector<HTMLScriptElement>("script[data-cyphim-youtube-api]");
    if (existingScript) return;

    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.dataset.cyphimYoutubeApi = "true";
    script.onerror = () => reject(new Error("Không tải được YouTube Player API."));
    document.head.appendChild(script);
  });

  apiPromise = promise.catch((error) => {
    apiPromise = null;
    throw error;
  });
  return apiPromise;
}
