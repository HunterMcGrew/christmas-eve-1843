// The film you see while listening to the carollers. Places are metres from the middle of Holly Square; k runs 0 to 1 through a shot.
import { mix } from './geo.js';
/** seconds, camera at, looking at, field of view, soft background */
export const SHOTS = [
  { secs: 15, eye: k => { const a = mix(-.8, .7, k); return [-2.7 + Math.sin(a) * 3.2, mix(1.35, 1.7, k), 5.8 + Math.cos(a) * 3.2]; }, at: () => [-2.7, 1.42, 5.9], fov: 46 },
  { secs: 11, eye: k => [mix(-4.7, -.6, k), 1.6, 7.5], at: k => [mix(-4.5, -.9, k), 1.56, 6], fov: 32, soft: .7 },
  { secs: 12, eye: k => [mix(4.6, 3.2, k), mix(1.2, 4.2, k), mix(10.5, 12, k)], at: k => { const q = k * k * (3 - 2 * k); return [mix(-2, 0, q), mix(1.5, 7.5, q), mix(5.6, 0, q)]; }, fov: 46 },
  { secs: 12, eye: k => [mix(-17, 12, k), mix(7.5, 4.2, k), mix(12, 17, k)], at: () => [0, 2.8, 0], fov: 50 },
  { secs: 12, eye: (k, W) => W(mix(1, 0, k), 5.2, 1.7), at: (k, W) => W(mix(1, 0, k), 0, 1.85, -2.2), fov: 44 },
  { secs: 10, eye: k => [mix(-.2, -5.2, k), mix(2.1, 1.8, k), 4.1], at: () => [-2.7, 1.35, 10], fov: 46 },
];
/** Finds the side of the square with the most shops. Returns a place along it: k runs from one end to the other, out is metres into the street. */
export function windows(shops, q) {
  const sides = [0, 1, 2, 3].map(i => { const a = i * Math.PI / 2, f = [Math.sin(a), Math.cos(a)], r = [f[1], -f[0]]; return { f, r, us: shops.map(s => [s.fx - q.x, s.fz - q.z]).filter(([x, z]) => Math.abs(x * f[0] + z * f[1] + 31) < 3 && Math.abs(x * r[0] + z * r[1]) < 14).map(([x, z]) => x * r[0] + z * r[1]) }; });
  const { f, r, us } = sides.sort((a, b) => b.us.length - a.us.length)[0], lo = Math.min(...us) - .5, hi = Math.max(...us) + .5;
  return (k, out, y, on = 0) => { const u = mix(lo, hi, k) + on; return [r[0] * u - f[0] * (31 - out), y, r[1] * u - f[1] * (31 - out)]; };
}
