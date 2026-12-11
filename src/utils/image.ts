export const MAX_AVATAR_DATA_URL_LENGTH = 450_000;

export function isValidAvatarDataUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_AVATAR_DATA_URL_LENGTH) return false;
  return /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed);
}

/**
 * Center-crops any uploaded or camera-captured image into a clean square
 * JPEG data URL sized for fast local storage and crisp circular/card display.
 */
export async function resizeSquareAvatar(
  file: File,
  size = 320
): Promise<string> {
  if (!file || !file.type.startsWith("image/")) {
    throw new Error("Sirf tasveer (image) file chunein.");
  }

  if (file.size > 15 * 1024 * 1024) {
    throw new Error("Tasveer bohat bari hai. Barah-e-karam choti tasveer chunein.");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () =>
        reject(new Error("Tasveer parhi nahi ja saki. Koi aur tasveer chunein."));
      image.src = objectUrl;
    });

    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;
    if (!naturalW || !naturalH) {
      throw new Error("Tasveer khali ya kharab hai.");
    }

    const side = Math.min(naturalW, naturalH);
    const sx = (naturalW - side) / 2;
    const sy = (naturalH - side) / 2;

    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Browser mein tasveer choti nahi ho saki.");
    }

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);

    let quality = 0.82;
    let dataUrl = canvas.toDataURL("image/jpeg", quality);
    while (dataUrl.length > MAX_AVATAR_DATA_URL_LENGTH && quality > 0.45) {
      quality -= 0.12;
      dataUrl = canvas.toDataURL("image/jpeg", quality);
    }

    if (dataUrl.length > MAX_AVATAR_DATA_URL_LENGTH) {
      throw new Error("Tasveer ka size limit se bara hai. Choti tasveer lagayein.");
    }

    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
