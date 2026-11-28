// Boxes that hold other boxes (a node of a deployment diagram, a composite state, ...). The data keeps no link: a box is inside a container by where it lies.
// A box with no size of its own (w = 0) fits its content; `size` is the usual size taken for it.

type Box = { id: string; x: number; y: number; w: number; h: number }
type Size = { width: number; height: number }

// Whether the centre of `m` lies inside the sized box `c`, and `m` is the smaller of the two.
export function holdsCentre(c: Box, m: Box, size: Size): boolean {
  const w = m.w || size.width
  const h = m.h || size.height
  const cx = m.x + w / 2
  const cy = m.y + h / 2
  return w * h < c.w * c.h && cx >= c.x && cx <= c.x + c.w && cy >= c.y && cy <= c.y + c.h
}

// The smallest sized box that holds `n`; `can` narrows down what may hold others.
export function containerOf<T extends Box>(all: T[], n: T, size: Size, can: (c: T) => boolean = () => true): T | undefined {
  return all.filter((c) => c.id !== n.id && c.w > 0 && can(c) && holdsCentre(c, n, size)).sort((a, b) => a.w * a.h - b.w * b.h)[0]
}

// The layer of a box that holds others: behind them, and smaller containers above larger ones.
export const containerLayer = (c: { w: number; h: number }) => -Math.max(1, 100 - Math.round(1e7 / (c.w * c.h)))
