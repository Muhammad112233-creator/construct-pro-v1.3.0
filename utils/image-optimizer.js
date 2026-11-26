/* ==========================================================================
   CONSTRUCT PRO — Local Image Optimization & Thumbnail Generator
   Zero external transmission; compresses phone photos inside browser Canvas.
   ========================================================================== */

export async function optimizeImageFile(file, options = {}) {
  const {
    maxDimension = 1400,
    quality = 0.78,
    thumbDimension = 280,
    thumbQuality = 0.68,
  } = options;

  if (!file || !file.type?.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPG, PNG, or WebP).');
  }

  const originalSize = file.size || 0;
  const img = await loadImageFromFile(file);
  const { width, height } = fitDimensions(img.naturalWidth || img.width, img.naturalHeight || img.height, maxDimension);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const mimeType = 'image/jpeg';
  const dataUrl = canvas.toDataURL(mimeType, quality);

  // Thumbnail
  const thumbDims = fitDimensions(width, height, thumbDimension);
  const tCanvas = document.createElement('canvas');
  tCanvas.width = thumbDims.width;
  tCanvas.height = thumbDims.height;
  const tCtx = tCanvas.getContext('2d');
  tCtx.fillStyle = '#FFFFFF';
  tCtx.fillRect(0, 0, thumbDims.width, thumbDims.height);
  tCtx.drawImage(canvas, 0, 0, thumbDims.width, thumbDims.height);
  const thumbnailUrl = tCanvas.toDataURL(mimeType, thumbQuality);

  const optimizedSize = estimateDataUrlBytes(dataUrl);

  return {
    fileName: file.name || `photo_${Date.now()}.jpg`,
    mimeType,
    dataUrl,
    thumbnailUrl,
    originalSize,
    optimizedSize,
    width,
    height,
  };
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not decode selected image.'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.readAsDataURL(file);
  });
}

function fitDimensions(w, h, maxDim) {
  if (!w || !h) return { width: maxDim, height: maxDim };
  if (w <= maxDim && h <= maxDim) return { width: w, height: h };
  const ratio = w / h;
  if (ratio >= 1) {
    return { width: maxDim, height: Math.max(1, Math.round(maxDim / ratio)) };
  }
  return { width: Math.max(1, Math.round(maxDim * ratio)), height: maxDim };
}

export function estimateDataUrlBytes(dataUrl) {
  if (!dataUrl) return 0;
  const commaIdx = dataUrl.indexOf(',');
  const b64Len = commaIdx >= 0 ? dataUrl.length - commaIdx - 1 : dataUrl.length;
  return Math.round((b64Len * 3) / 4);
}
