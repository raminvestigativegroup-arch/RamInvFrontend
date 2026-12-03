import { httpClient } from "./httpClient";

const isBucketUrl = (url: string): boolean => {
  try {
    return /(^|\.)amazonaws\.com$/.test(new URL(url).hostname);
  } catch {
    return false;
  }
};

// Photos live in S3, which doesn't send CORS headers, so drawing them on a canvas (watermark) or fetching
// them for a PDF fails. Bucket photos are therefore loaded through the authenticated API image proxy
// (same-origin blob); any other URL is returned untouched.
// `src` is safe to feed to an <img> + canvas; call `release()` once the image has loaded.
export const resolveImageSrc = async (url: string): Promise<{ src: string; release: () => void } | null> => {
  if (url.startsWith("data:") || url.startsWith("blob:")) return { src: url, release: () => {} };
  if (!isBucketUrl(url)) {
    // Backend-served uploads: fetch as a blob (works when the API allows this origin); otherwise use the URL as is
    try {
      const resp = await fetch(url);
      if (resp.ok) {
        const objectUrl = URL.createObjectURL(await resp.blob());
        return { src: objectUrl, release: () => URL.revokeObjectURL(objectUrl) };
      }
    } catch {
      /* fall through */
    }
    return { src: url, release: () => {} };
  }
  try {
    const res = await httpClient.get("/media/image", { params: { url }, responseType: "blob", timeout: 30000 });
    const objectUrl = URL.createObjectURL(res.data as Blob);
    return { src: objectUrl, release: () => URL.revokeObjectURL(objectUrl) };
  } catch (err) {
    console.error("Image proxy failed:", err);
    return null;
  }
};
