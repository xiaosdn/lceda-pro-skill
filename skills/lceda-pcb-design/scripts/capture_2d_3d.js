// Reusable JLCEDA Pro script: capture 2D PCB render and optional 3D RayTracer PNG render.
// Invoke via:
//   lceda-pro invoke --session <id> --timeout 90000 --code-file "<path>/capture_2d_3d.js" --args '{"include3D":true,"width":1600,"height":1000}'

const cfg = (typeof __CLI__ !== 'undefined' && __CLI__ && __CLI__.args) || {};
const include3D = cfg.include3D !== false;
const width = typeof cfg.width === 'number' ? cfg.width : 1600;
const height = typeof cfg.height === 'number' ? cfg.height : 1000;
const timeoutMs = typeof cfg.timeoutMs === 'number' ? cfg.timeoutMs : 45000;

async function toDataUri(imgObj) {
  if (!imgObj) return null;
  if (typeof imgObj === 'string') return imgObj;
  if (typeof imgObj.arrayBuffer === 'function') {
    const buf = new Uint8Array(await imgObj.arrayBuffer());
    const chunk = 0x8000;
    let bin = '';
    for (let i = 0; i < buf.length; i += chunk) {
      bin += String.fromCharCode.apply(null, buf.subarray(i, i + chunk));
    }
    return 'data:image/png;base64,' + btoa(bin);
  }
  return null;
}

await eda.pcb_Document.zoomToBoardOutline();

// 1. 2D Canvas Render
let img2DBase64 = null;
try {
  const img2D = await eda.dmt_EditorControl.getCurrentRenderedAreaImage();
  img2DBase64 = await toDataUri(img2D);
} catch (e) {}

// 2. 3D RayTracer Render (always dispose engine in finally to release GPU state)
let img3DBase64 = null;
let error3D = null;
if (include3D) {
  try {
    await eda.pcb_RayTracerEngine.init();
    const blob = await eda.pcb_RayTracerEngine.exportImage(width, height, timeoutMs);
    img3DBase64 = await toDataUri(blob);
    if (!img3DBase64) error3D = 'No raytracer frame returned (headless or engine unready)';
  } catch (e) {
    error3D = String(e && e.message ? e.message : e);
  } finally {
    try {
      await eda.pcb_RayTracerEngine.dispose();
    } catch (e) {}
  }
}

return {
  has2D: !!img2DBase64,
  img2DBase64,
  has3D: !!img3DBase64,
  img3DBase64,
  error3D
};
