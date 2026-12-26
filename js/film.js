// The film you see while listening to the carollers. Places are metres from the middle of Holly Square; k runs 0 to 1 through a shot.
import { mix } from './geo.js';
/** seconds, camera at, looking at, field of view, soft background */
export const SHOTS = [
  {
    secs: 15,
    eye: (k) => {
      const angle = mix(-0.8, 0.7, k);
      return [-2.7 + Math.sin(angle) * 3.2, mix(1.35, 1.7, k), 5.8 + Math.cos(angle) * 3.2];
    },
    at: () => [-2.7, 1.42, 5.9],
    fov: 46,
  },
  {
    secs: 11,
    eye: (k) => [mix(-4.7, -0.6, k), 1.6, 7.5],
    at: (k) => [mix(-4.5, -0.9, k), 1.56, 6],
    fov: 32,
    soft: 0.7,
  },
  {
    secs: 12,
    eye: (k) => [mix(4.6, 3.2, k), mix(1.2, 4.2, k), mix(10.5, 12, k)],
    at: (k) => {
      const eased = k * k * (3 - 2 * k);
      return [mix(-2, 0, eased), mix(1.5, 7.5, eased), mix(5.6, 0, eased)];
    },
    fov: 46,
  },
  {
    secs: 12,
    eye: (k) => [mix(-17, 12, k), mix(7.5, 4.2, k), mix(12, 17, k)],
    at: () => [0, 2.8, 0],
    fov: 50,
  },
  {
    secs: 12,
    eye: (k, frontage) => frontage(mix(1, 0, k), 5.2, 1.7),
    at: (k, frontage) => frontage(mix(1, 0, k), 0, 1.85, -2.2),
    fov: 44,
  },
  {
    secs: 10,
    eye: (k) => [mix(-0.2, -5.2, k), mix(2.1, 1.8, k), 4.1],
    at: () => [-2.7, 1.35, 10],
    fov: 46,
  },
];
/** Finds the side of the square with the most shops. Returns a place along it: k runs from one end to the other, out is metres into the street. */
export function windows(shops, square) {
  const sides = [0, 1, 2, 3].map((i) => {
    const angle = (i * Math.PI) / 2,
      facing = [Math.sin(angle), Math.cos(angle)],
      across = [facing[1], -facing[0]];
    // f: the way this side faces, r: the direction along it, us: how far along each of its shops is
    return {
      f: facing,
      r: across,
      us: shops
        .map((shop) => [shop.fx - square.x, shop.fz - square.z])
        .filter(
          ([x, z]) =>
            Math.abs(x * facing[0] + z * facing[1] + 31) < 3 &&
            Math.abs(x * across[0] + z * across[1]) < 14,
        )
        .map(([x, z]) => x * across[0] + z * across[1]),
    };
  });
  const { f: facing, r: across, us: places } = sides.sort((a, b) => b.us.length - a.us.length)[0],
    lo = Math.min(...places) - 0.5,
    hi = Math.max(...places) + 0.5;
  return (k, out, y, shift = 0) => {
    const along = mix(lo, hi, k) + shift;
    return [
      across[0] * along - facing[0] * (31 - out),
      y,
      across[1] * along - facing[1] * (31 - out),
    ];
  };
}
