// Keyframes: lists of {t, v, e?} sorted by t (t is local seconds). e = easing of the segment that starts at this key.
import { ease } from './util.js';

export function kfValue(list, t, def) {
  if (!list || !list.length) return def;
  if (t <= list[0].t) return list[0].v;
  const last = list[list.length - 1];
  if (t >= last.t) return last.v;
  for (let i = 0; i < list.length - 1; i++) {
    const a = list[i], b = list[i + 1];
    if (t <= b.t) {
      if (a.e === 'hold') return a.v;
      const p = b.t - a.t < 1e-9 ? 1 : (t - a.t) / (b.t - a.t);
      return a.v + (b.v - a.v) * ease(a.e || 'linear', p);
    }
  }
  return last.v;
}
export function kfSet(list, t, v, e) {
  const out = (list || []).map(k => ({ ...k }));
  const hit = out.find(k => Math.abs(k.t - t) < 0.03);
  if (hit) { hit.v = v; if (e) hit.e = e; } else out.push(e ? { t, v, e } : { t, v });
  return out.sort((a, b) => a.t - b.t);
}
export function kfRemove(list, t, tol = 0.05) {
  if (!list || !list.length) return [];
  let best = -1, bd = Infinity;
  list.forEach((k, i) => { const d = Math.abs(k.t - t); if (d < bd) { bd = d; best = i; } });
  return bd <= tol ? list.filter((_, i) => i !== best) : list.slice();
}
/** Value of an animatable property: keyframes win over the static value. */
export const prop = (obj, key, t, def) => kfValue(obj.kf && obj.kf[key], t, obj[key] ?? def);
