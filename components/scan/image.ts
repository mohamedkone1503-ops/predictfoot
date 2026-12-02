// Prepares a coupon photo in the browser: checks the format, then shrinks it so the upload
// stays small (fast on mobile data, under the server's limit) while text stays readable.
export const ACCEPT = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
export const MAX_FILE = 15 * 1024 * 1024;
const MAX_SIDE = 2000;

export type Prepared = { data: string; type: "image/jpeg"; preview: string };
export class ImageError extends Error {}

export async function prepareImage(file: File): Promise<Prepared> {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!ACCEPT.includes(file.type) && !["jpg", "jpeg", "png", "webp"].includes(ext)) throw new ImageError("format");
  if (file.size > MAX_FILE) throw new ImageError("big");
  let bmp: ImageBitmap | HTMLImageElement;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions);
  } catch {
    try {
      bmp = await new Promise<HTMLImageElement>((ok, ko) => {
        const img = new Image();
        img.onload = () => ok(img);
        img.onerror = ko;
        img.src = URL.createObjectURL(file);
      });
    } catch {
      throw new ImageError("decode");
    }
  }
  const w = bmp.width;
  const h = bmp.height;
  if (!w || !h) throw new ImageError("decode");
  const k = Math.min(1, MAX_SIDE / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.round(w * k);
  c.height = Math.round(h * k);
  const ctx = c.getContext("2d");
  if (!ctx) throw new ImageError("decode");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  const url = c.toDataURL("image/jpeg", 0.85);
  return { data: url.slice(url.indexOf(",") + 1), type: "image/jpeg", preview: url };
}
