// The production page preloads immutable files from its own origin. Keep
// original URLs as keys so a missing pack, other locale or retry uses the CDN.
const packed = new Map<string, Blob>();
const mime: Record<string, string> = {
  png: "image/png",
  json: "application/json",
  wav: "audio/wav",
  m4a: "audio/mp4",
  xml: "application/xml",
};

export function bootAsset(url: string): Blob | undefined {
  return packed.get(url);
}

export function clearBootAssets(): void {
  packed.clear();
}

export let battleAssetsReady: Promise<void> | undefined;

export function prepareBootAssets(resolve: (path: string) => string): Promise<void> {
  battleAssetsReady = loadPack("battle", resolve);
  return loadPack("boot", resolve);
}

async function loadPack(name: string, resolve: (path: string) => string): Promise<void> {
  const link = document.querySelector<HTMLLinkElement>("link#" + name + "-pack");
  if (!link || typeof DecompressionStream === "undefined") {
    return;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(link.href, { signal: controller.signal });
    if (!response.ok || !response.body) {
      return;
    }
    const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
    const files: Record<string, string> = await new Response(stream).json();
    for (const [path, encoded] of Object.entries(files)) {
      const type = mime[path.slice(path.lastIndexOf(".") + 1)];
      const binary = atob(encoded);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < bytes.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type });
      packed.set(resolve(path), blob);
      packed.set(resolve("./" + path), blob);
    }
  } catch {
    // Use original URLs for anything the pack could not serve.
  } finally {
    clearTimeout(timer);
  }
}
