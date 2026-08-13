export function subscribeAndroidPermissionResume(resume: () => void): () => void {
  const cleanup = () => {
    window.removeEventListener("focus", onResume);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    window.removeEventListener("pageshow", onResume);
  };
  const onResume = () => {
    cleanup();
    resume();
  };
  const onVisibilityChange = () => {
    if (document.visibilityState === "visible") onResume();
  };

  window.addEventListener("focus", onResume);
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("pageshow", onResume);
  return cleanup;
}
