import { jsPDF } from "jspdf";
import { resolveImageSrc } from "./imageProxy";

export interface PhotoStampDetails {
  guardName: string;
  siteName: string;
  dateTime: string;
  gps: string;
}

export const formatGps = (lat?: number | null, lng?: number | null): string =>
  typeof lat === "number" && typeof lng === "number" ? `${lat.toFixed(6)}, ${lng.toFixed(6)}` : "N/A";

// Draws the guard / location / date-time / GPS stamp onto the photo (bottom-right), same layout as the
// Uniform Compliance audit photo. Resolves null when the canvas can't be exported (e.g. the image host
// sends no CORS headers), so callers never feed a plain URL into jsPDF.
export const createStampedImage = (imgUrl: string, details: PhotoStampDetails): Promise<string | null> =>
  new Promise(async (resolve) => {
    const resolved = await resolveImageSrc(imgUrl);
    if (!resolved) return resolve(null);
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      resolved.release();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return resolve(null);
      ctx.drawImage(img, 0, 0);

      const padding = Math.max(12, Math.round(canvas.width * 0.02));
      const fontSize = Math.max(14, Math.round(canvas.width * 0.025));
      ctx.font = `bold ${fontSize}px sans-serif`;
      const lines = [
        `Guard: ${details.guardName}`,
        `Location: ${details.siteName}`,
        `Date/Time: ${details.dateTime}`,
        `GPS: ${details.gps}`,
      ];
      const maxWidth = Math.max(...lines.map((l) => ctx.measureText(l).width));
      const lineHeight = fontSize * 1.4;
      const rectWidth = maxWidth + padding * 2;
      const rectHeight = lineHeight * lines.length + padding * 2;
      const rectX = canvas.width - rectWidth - padding;
      const rectY = canvas.height - rectHeight - padding;

      ctx.fillStyle = "rgba(0, 0, 0, 0.65)";
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(rectX, rectY, rectWidth, rectHeight, 8);
      else ctx.rect(rectX, rectY, rectWidth, rectHeight);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.textBaseline = "top";
      lines.forEach((line, i) => ctx.fillText(line, rectX + padding, rectY + padding + i * lineHeight));

      try {
        resolve(canvas.toDataURL("image/jpeg", 0.95));
      } catch (err) {
        console.error("Canvas export failed (likely a CORS-tainted canvas):", err);
        resolve(null);
      }
    };
    img.onerror = () => {
      resolved.release();
      resolve(null);
    };
    img.src = resolved.src;
  });

const safe = (s: string) => s.replace(/[^a-zA-Z0-9]+/g, "_");

// Downloads the stamped photo as a PDF page the size of the photo; falls back to a text-only PDF.
export const downloadStampedPdf = async (imgUrl: string, details: PhotoStampDetails): Promise<"image" | "text"> => {
  const fileBase = `Patrol_${safe(details.guardName)}_${safe(details.dateTime)}`;
  const stamped = await createStampedImage(imgUrl, details);
  if (stamped) {
    const dims = await new Promise<{ w: number; h: number } | null>((resolve) => {
      const i = new window.Image();
      i.onload = () => resolve({ w: i.width, h: i.height });
      i.onerror = () => resolve(null);
      i.src = stamped;
    });
    if (dims) {
      const pdf = new jsPDF({ orientation: dims.w > dims.h ? "l" : "p", unit: "px", format: [dims.w, dims.h] });
      pdf.addImage(stamped, "JPEG", 0, 0, dims.w, dims.h);
      pdf.save(`${fileBase}.pdf`);
      return "image";
    }
  }
  const pdf = new jsPDF();
  pdf.text("Patrol Report Photo Details", 10, 10);
  pdf.text(`Guard: ${details.guardName}`, 10, 20);
  pdf.text(`Location: ${details.siteName}`, 10, 30);
  pdf.text(`Date/Time: ${details.dateTime}`, 10, 40);
  pdf.text(`GPS: ${details.gps}`, 10, 50);
  pdf.save(`${fileBase}_details.pdf`);
  return "text";
};
