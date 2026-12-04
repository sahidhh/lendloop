// Deterministic 5x5 mirrored identicon (GitHub style), from any string seed.
// Pure data, no JSX, so it can be tested or rendered anywhere.

export type Cell = { x: number; y: number; tone: "a" | "b" };

// FNV-1a, 32-bit.
function hash(seed: string, salt: number): number {
  let h = (0x811c9dc5 ^ salt) >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function identiconCells(seed: string): Cell[] {
  const on = hash(seed, 1);
  const tone = hash(seed, 2);
  // 15 cells define the left three columns; columns 3 and 4 mirror 1 and 0.
  let bits = on & 0x7fff;
  const count = bits.toString(2).replace(/0/g, "").length;
  if (count < 5 || count > 11) bits = ~bits & 0x7fff; // keep the shape neither empty nor solid
  const cells: Cell[] = [];
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 3; x++) {
      const i = y * 3 + x;
      if (!((bits >> i) & 1)) continue;
      const t: Cell["tone"] = (tone >> i) & 1 ? "a" : "b";
      cells.push({ x, y, tone: t });
      if (x < 2) cells.push({ x: 4 - x, y, tone: t });
    }
  }
  return cells;
}
