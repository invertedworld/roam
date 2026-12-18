/* The graphics processor: its name, where the browser gives it, and how much Roam asks of it at the start.
   'full' is a separate graphics card or an Apple chip; 'low' is graphics built into the processor or a phone's;
   'none' is a browser that draws in software, with no graphics processor at all. */
export function gpu(force) {
  let gl = null; try { gl = document.createElement('canvas').getContext('webgl2'); } catch { /* none */ }
  if (!gl) return { webgl2: false, tier: 'none', name: '' };
  const e = gl.getExtension('WEBGL_debug_renderer_info'), raw = String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  // ANGLE's long form, "ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)", is cut to the chip's own name
  const name = raw.replace(/^ANGLE \((?:[^,]*), /, '').replace(/^ANGLE \w+ Renderer: /, '').replace(/\s*(Direct3D|vs_\d|OpenGL|\(0x|, D3D|, Metal|, Vulkan|, Unspecified).*$/, '').replace(/\)$/, '').replace(/\((R|TM)\)/g, '').replace(/\s+/g, ' ').trim();
  let tier = 'full';
  if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(raw)) tier = 'none';
  else if (/intel/i.test(raw) && !/\barc\b/i.test(raw)) tier = 'low';
  else if (/mali|adreno|powervr|videocore|vivante|tegra/i.test(raw)) tier = 'low';
  else if (/radeon/i.test(raw) && /graphics/i.test(raw) && !/\b(rx|pro|vii)\b/i.test(raw)) tier = 'low';
  if (['full', 'low', 'none'].includes(force)) tier = force;
  return { webgl2: true, tier, name: /swiftshader/i.test(raw) ? 'SwiftShader' : /llvmpipe/i.test(raw) ? 'llvmpipe' : name };
}
