// Capture 2D render and, only when requested, a 3D RayTracer image.
// Large image data is returned as a data URI for the host to archive; this
// script does not claim that a render was saved to disk.
// Invoke: {"include3D":false,"width":1600,"height":1000,"timeoutMs":45000}

const cfg = (typeof __CLI__ !== 'undefined' && __CLI__ && __CLI__.args) || {};
const include3D = cfg.include3D === true;
const width = cfg.width == null ? 1600 : Number(cfg.width);
const height = cfg.height == null ? 1000 : Number(cfg.height);
const timeoutMs = cfg.timeoutMs == null ? 45000 : Number(cfg.timeoutMs);
const errors = [];
const warnings = [];

if (!Number.isInteger(width) || width < 320 || width > 4096) throw new Error('args.width must be an integer from 320 to 4096.');
if (!Number.isInteger(height) || height < 240 || height > 4096) throw new Error('args.height must be an integer from 240 to 4096.');
if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 180000) throw new Error('args.timeoutMs must be an integer from 1000 to 180000.');

function normalizeDataUri(value) {
  if (typeof value !== 'string' || !value.length) return null;
  const match = value.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/i);
  if (match) return { dataUri: value, mimeType: match[1].toLowerCase() };
  return null;
}

async function toDataUri(image) {
  if (!image) return null;
  if (typeof image === 'string') return normalizeDataUri(image);
  if (typeof image.arrayBuffer !== 'function') return null;
  const bytes = new Uint8Array(await image.arrayBuffer());
  if (!bytes.length) return null;
  let mimeType = typeof image.type === 'string' ? image.type.toLowerCase() : '';
  if (!/^image\/(png|jpeg|webp)$/.test(mimeType)) {
    if (bytes.length >= 8 && bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71) mimeType = 'image/png';
    else if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) mimeType = 'image/jpeg';
    else if (bytes.length >= 12 && String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP') mimeType = 'image/webp';
  }
  if (!/^image\/(png|jpeg|webp)$/.test(mimeType)) return null;
  const chunk = 0x8000;
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(offset, offset + chunk));
  }
  return { dataUri: `data:${mimeType};base64,${btoa(binary)}`, mimeType };
}

try {
  await eda.pcb_Document.zoomToBoardOutline();
} catch (error) {
  warnings.push({ stage: 'zoomToBoardOutline', error: String(error && error.message ? error.message : error) });
}
await new Promise(resolve => setTimeout(resolve, 150));

let image2D = null;
try {
  image2D = await toDataUri(await eda.dmt_EditorControl.getCurrentRenderedAreaImage());
  if (!image2D) errors.push({ stage: 'capture2D', error: 'No supported PNG, JPEG, or WebP image data returned.' });
} catch (error) {
  errors.push({ stage: 'capture2D', error: String(error && error.message ? error.message : error) });
}

let image3D = null;
if (include3D) {
  let initialized = false;
  try {
    await eda.pcb_RayTracerEngine.init();
    initialized = true;
    image3D = await toDataUri(await eda.pcb_RayTracerEngine.exportImage(width, height, timeoutMs));
    if (!image3D) errors.push({ stage: 'capture3D', error: 'No supported PNG, JPEG, or WebP raytracer frame returned.' });
  } catch (error) {
    errors.push({ stage: 'capture3D', error: String(error && error.message ? error.message : error) });
  } finally {
    if (initialized) {
      try {
        await eda.pcb_RayTracerEngine.dispose();
      } catch (error) {
        warnings.push({ stage: 'disposeRaytracer', error: String(error && error.message ? error.message : error) });
      }
    }
  }
}

return {
  ok: !!image2D && (!include3D || !!image3D),
  include3D,
  has2D: !!image2D,
  img2DBase64: image2D ? image2D.dataUri : null,
  mimeType2D: image2D ? image2D.mimeType : null,
  has3D: !!image3D,
  img3DBase64: image3D ? image3D.dataUri : null,
  mimeType3D: image3D ? image3D.mimeType : null,
  errors,
  warnings
};
