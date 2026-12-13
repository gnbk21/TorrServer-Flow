export const palettes = [
  "iris",
  "lagoon",
  "rose",
  "azure",
  "fern",
  "honey",
  "coral",
  "plum",
  "stone",
] as const;
export function isColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}

export function hex(r: number, g: number, b: number) {
  return (
    "#" +
    [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")
  );
}

// The browser may map this to a generic accent even when the OS has a custom one.
export function browserAccent() {
  if (
    !CSS.supports("color", "AccentColor") ||
    matchMedia("(forced-colors: active)").matches
  )
    return;
  const probe = document.createElement("span");
  probe.style.color = "AccentColor";
  probe.hidden = true;
  document.body.append(probe);
  const rgb = getComputedStyle(probe).color.match(
    /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/,
  );
  probe.remove();
  if (rgb) return hex(Number(rgb[1]), Number(rgb[2]), Number(rgb[3]));
}

// Quantize a small local sample, favoring common colorful pixels over
// black wallpaper borders. A monochrome image still has a usable seed.
export function dominantColor(data: Uint8ClampedArray) {
  const bins = new Map<
    number,
    { r: number; g: number; b: number; weight: number; n: number }
  >();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! < 128) continue;
    const r = data[i]!,
      g = data[i + 1]!,
      b = data[i + 2]!;
    const id = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5);
    const bin = bins.get(id) ?? { r: 0, g: 0, b: 0, weight: 0, n: 0 };
    bin.r += r;
    bin.g += g;
    bin.b += b;
    bin.n++;
    bin.weight += 0.15 + (Math.max(r, g, b) - Math.min(r, g, b)) / 100;
    bins.set(id, bin);
  }
  const best = [...bins.values()].sort((a, b) => b.weight - a.weight)[0];
  if (!best) throw Error("No opaque pixels");
  return hex(best.r / best.n, best.g / best.n, best.b / best.n);
}

export async function wallpaperColor(file: File) {
  if (
    !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
    file.size > 16 * 1024 * 1024
  )
    throw Error("Unsupported image");
  const image = await createImageBitmap(file, {
    resizeWidth: 64,
    resizeHeight: 64,
    resizeQuality: "low",
  });
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Canvas unavailable");
    ctx.drawImage(image, 0, 0, 64, 64);
    return dominantColor(ctx.getImageData(0, 0, 64, 64).data);
  } finally {
    image.close();
  }
}
