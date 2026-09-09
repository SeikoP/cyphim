import { useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";
import { readNavigationScroll, writeNavigationScroll } from "./navigation-state";

export function RouteScrollRestoration() {
  const location = useLocation();

  useLayoutEffect(() => {
    const targetScroll = readNavigationScroll(location.key);
    let frame = 0;
    let attempts = 0;
    let cancelled = false;

    const restore = () => {
      if (cancelled) return;
      if (window.scrollY !== targetScroll) window.scrollTo(0, targetScroll);
      attempts += 1;
      if (targetScroll > 0 && window.scrollY !== targetScroll && attempts < 30) {
        frame = window.requestAnimationFrame(restore);
      }
    };

    restore();
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
      writeNavigationScroll(location.key, window.scrollY);
    };
  }, [location.key]);

  return null;
}
