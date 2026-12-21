export const cellSize = 32
export type Point = { x: number; y: number }

type Footprint = Point & { width?: number; height?: number }

export function equipmentPosition(tall: boolean, type: 'santa' | 'router', occupied: Footprint[]) {
  for (let i = 0; ; i++) {
    const row = type === 'santa'
      ? 8 + (6 + 10 * Math.floor(i / 2)) * (i % 2 ? 1 : -1)
      : 8 + Math.ceil(i / 2) * (i % 2 ? -10 : 10)
    const column = type === 'santa' ? 0 : 18
    const x = (tall ? row : column) * cellSize
    const y = (tall ? column : row) * cellSize
    // Leave room for the ports and labels, including on buildings the player has moved.
    if (occupied.every(p =>
      x + 7 * cellSize <= p.x || x >= p.x + (p.width ?? 5 * cellSize) + 2 * cellSize ||
      y + 8 * cellSize <= p.y || y >= p.y + (p.height ?? 6 * cellSize) + 2 * cellSize
    )) return { x, y }
  }
}

// Leave one tile around the homes and two at the top for the area name.
export const homeSize = 4 * cellSize
export function homePosition(tall: boolean, occupied: Point[]) {
  for (let i = 0; ; i++) {
    const row = tall ? Math.floor(i / 2) : i % 2
    const column = tall ? i % 2 : Math.floor(i / 2)
    const x = cellSize + column * homeSize
    const y = 2 * cellSize + row * homeSize
    if (occupied.every(p => Math.abs(x - p.x) >= homeSize || Math.abs(y - p.y) >= homeSize)) {
      return { x, y }
    }
  }
}
