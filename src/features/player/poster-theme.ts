export interface PosterTheme {
  accent: string;
  soft: string;
  rgb: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function hashString(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = ((hash << 5) - hash + value.charCodeAt(index)) | 0;
  }
  return Math.abs(hash);
}

function hslToRgb(hue: number, saturation: number, lightness: number): [number, number, number] {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const segment = hue / 60;
  const x = chroma * (1 - Math.abs((segment % 2) - 1));
  const [r1, g1, b1] =
    segment < 1 ? [chroma, x, 0] :
    segment < 2 ? [x, chroma, 0] :
    segment < 3 ? [0, chroma, x] :
    segment < 4 ? [0, x, chroma] :
    segment < 5 ? [x, 0, chroma] :
    [chroma, 0, x];
  const match = lightness - chroma / 2;
  return [
    Math.round((r1 + match) * 255),
    Math.round((g1 + match) * 255),
    Math.round((b1 + match) * 255),
  ];
}

export function rgbToPosterTheme(red: number, green: number, blue: number): PosterTheme {
  const r = clamp(red, 0, 255) / 255;
  const g = clamp(green, 0, 255) / 255;
  const b = clamp(blue, 0, 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  const delta = max - min;
  let hue = 0;
  let saturation = 0;

  if (delta > 0) {
    saturation = delta / (1 - Math.abs(2 * lightness - 1));
    if (max === r) hue = 60 * (((g - b) / delta) % 6);
    else if (max === g) hue = 60 * ((b - r) / delta + 2);
    else hue = 60 * ((r - g) / delta + 4);
  }

  const normalizedHue = Math.round((hue + 360) % 360);
  const normalizedSaturation = Math.round(clamp(saturation, 0.36, 0.72) * 100);
  const normalizedLightness = Math.round(clamp(lightness, 0.3, 0.52) * 100);
  const softSaturation = Math.max(38, normalizedSaturation - 10);
  const softLightness = Math.min(62, normalizedLightness + 12);

  return {
    accent: `hsl(${normalizedHue} ${normalizedSaturation}% ${normalizedLightness}%)`,
    soft: `hsl(${normalizedHue} ${softSaturation}% ${softLightness}%)`,
    rgb: `${Math.round(red)} ${Math.round(green)} ${Math.round(blue)}`,
  };
}

export function createPosterThemeFallback(posterUrl: string): PosterTheme {
  const hash = hashString(posterUrl || "cyphim");
  const hue = hash % 360;
  const saturation = 48 + (hash % 16);
  const lightness = 36 + (hash % 8);
  const [red, green, blue] = hslToRgb(hue, saturation / 100, lightness / 100);
  return {
    accent: `hsl(${hue} ${saturation}% ${lightness}%)`,
    soft: `hsl(${hue} ${Math.max(38, saturation - 10)}% ${Math.min(62, lightness + 12)}%)`,
    rgb: `${red} ${green} ${blue}`,
  };
}

export async function samplePosterThemeFromImage(posterUrl: string): Promise<PosterTheme | null> {
  if (typeof window === "undefined" || typeof Image === "undefined" || !posterUrl) return null;

  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        const size = 16;
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) {
          resolve(null);
          return;
        }
        context.drawImage(image, 0, 0, size, size);
        const pixels = context.getImageData(0, 0, size, size).data;
        let red = 0;
        let green = 0;
        let blue = 0;
        let count = 0;

        for (let index = 0; index < pixels.length; index += 4) {
          const alpha = pixels[index + 3];
          if (alpha < 180) continue;
          const r = pixels[index];
          const g = pixels[index + 1];
          const b = pixels[index + 2];
          const brightness = (r + g + b) / 3;
          if (brightness < 24 || brightness > 238) continue;
          red += r;
          green += g;
          blue += b;
          count += 1;
        }

        if (count === 0) {
          resolve(null);
          return;
        }
        resolve(rgbToPosterTheme(red / count, green / count, blue / count));
      } catch {
        resolve(null);
      }
    };
    image.onerror = () => resolve(null);
    image.src = posterUrl;
  });
}
