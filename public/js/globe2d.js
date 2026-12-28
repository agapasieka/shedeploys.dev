// Canvas 2D dotted globe — the fallback when WebGL isn't available (e.g. Chrome
// with graphics acceleration off). Same look as the cobe globe, no GPU needed.
const RAD = Math.PI / 180;

/**
 * Orthographic projection on the unit sphere.
 * phi rotates the globe around its axis, theta tilts the north pole toward the viewer.
 * @returns {{x:number, y:number, z:number}} z > 0 means the point faces the viewer.
 */
export function project(lat, lng, phi, theta) {
  const la = lat * RAD, lo = lng * RAD + phi;
  const x = Math.cos(la) * Math.sin(lo);
  const y = Math.sin(la);
  const z = Math.cos(la) * Math.cos(lo);
  return { x, y: y * Math.cos(theta) - z * Math.sin(theta), z: y * Math.sin(theta) + z * Math.cos(theta) };
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{dots: [number,number][], markers: {location:[number,number], size:number, color?:number[]}[], phi?: number, theta?: number}} opts
 */
export function createGlobe2D(canvas, { dots, markers, phi = 0, theta = 0.28 }) {
  const ctx = canvas.getContext("2d");
  const state = { phi, theta };
  const rgb = (c, a) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;

  function draw() {
    const w = canvas.width, h = canvas.height, cx = w / 2, cy = h / 2, r = Math.min(w, h) * 0.46;
    ctx.clearRect(0, 0, w, h);

    // halo + sphere body
    const halo = ctx.createRadialGradient(cx, cy, r * 0.96, cx, cy, r * 1.08);
    halo.addColorStop(0, "rgba(178,92,255,0.55)");
    halo.addColorStop(1, "rgba(178,92,255,0)");
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(cx, cy, r * 1.08, 0, Math.PI * 2); ctx.fill();
    const body = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r);
    body.addColorStop(0, "#1a1530");
    body.addColorStop(1, "#07060d");
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();

    // land dots, brighter toward the centre (three alpha buckets keep it to three paths)
    const s = Math.max(1, r / 190);
    const buckets = [[], [], []];
    for (const [lat, lng] of dots) {
      const p = project(lat, lng, state.phi, state.theta);
      if (p.z <= 0) continue;
      buckets[p.z > 0.66 ? 2 : p.z > 0.33 ? 1 : 0].push(cx + p.x * r, cy - p.y * r);
    }
    ["rgba(200,170,255,0.25)", "rgba(210,185,255,0.5)", "rgba(225,205,255,0.8)"].forEach((col, i) => {
      ctx.fillStyle = col;
      const b = buckets[i];
      for (let k = 0; k < b.length; k += 2) ctx.fillRect(b[k] - s / 2, b[k + 1] - s / 2, s, s);
    });

    // claim markers with a soft glow
    for (const m of markers) {
      const p = project(m.location[0], m.location[1], state.phi, state.theta);
      if (p.z <= 0) continue;
      const x = cx + p.x * r, y = cy - p.y * r, mr = Math.max(2, m.size * r * 0.32);
      const c = m.color ?? [0.7, 0.36, 1];
      const glow = ctx.createRadialGradient(x, y, 0, x, y, mr * 2.2);
      glow.addColorStop(0, rgb(c, 0.55 * p.z + 0.2));
      glow.addColorStop(1, rgb(c, 0));
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(x, y, mr * 2.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = rgb(c, 0.9);
      ctx.beginPath(); ctx.arc(x, y, mr * 0.6, 0, Math.PI * 2); ctx.fill();
    }
  }

  draw();
  return {
    update(next) { Object.assign(state, next); if ("width" in next) canvas.width = next.width; if ("height" in next) canvas.height = next.height; draw(); },
    destroy() { ctx.clearRect(0, 0, canvas.width, canvas.height); },
  };
}
