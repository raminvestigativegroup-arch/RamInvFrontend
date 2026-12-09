/**
 * Profile-photo helper: validates the picked file and downscales/compresses it
 * in the browser so the JSON request stays small (well under proxy/body limits).
 */
export const MAX_PHOTO_INPUT_BYTES = 15 * 1024 * 1024; // reject absurdly large originals
const MAX_DIM = 800;
const QUALITY = 0.82;

export function readImageAsCompressedDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) {
      reject(new Error("Please select an image file (PNG, JPG, WEBP)."));
      return;
    }
    if (file.size > MAX_PHOTO_INPUT_BYTES) {
      reject(new Error("Image is too large. Please choose an image under 15MB."));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, MAX_DIM / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Could not process the image."));
        return;
      }
      ctx.fillStyle = "#fff"; // JPEG has no alpha
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL("image/jpeg", QUALITY));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read this image. Try a PNG or JPG."));
    };
    img.src = url;
  });
}
