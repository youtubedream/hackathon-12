export const routes = [
  { id: 'outbound', source: 'factory', target: 'hub' },
  { id: 'red', source: 'hub', target: 'red' },
  { id: 'green', source: 'hub', target: 'green' },
]

export const legTicks = 60

export type Route = typeof routes[number]
export type Color = 'red' | 'green'
type Delivery = { id: number; color: Color; leg: string; progress: number }
export type Game = {
  routes: Route[]
  deliveries: Delivery[]
  totals: Record<Color, number>
  sent: number
  cooldown: number
  running: boolean
}

export function initial(): Game {
  return {
    routes, deliveries: [], totals: { red: 0, green: 0 },
    sent: 0, cooldown: 0, running: true,
  }
}

export function tick(game: Game): Game {
  if (!game.running) return game
  const totals = { ...game.totals }
  const deliveries: Delivery[] = []
  const connected = (id: string) => game.routes.some(r => r.id === id)
  let sent = game.sent
  let cooldown = Math.max(0, game.cooldown - 1)

  // A disconnected route holds its parcels at the departure point.
  for (const d of game.deliveries) {
    if (!connected(d.leg)) {
      deliveries.push({ ...d, progress: 0 })
      continue
    }
    if (d.progress === 0 && deliveries.some(p => p.leg === d.leg && p.progress < legTicks / 2)) {
      deliveries.push(d)
      continue
    }
    if (d.progress < legTicks) deliveries.push({ ...d, progress: d.progress + 1 })
    else if (d.leg === 'outbound') deliveries.push({ ...d, leg: d.color, progress: 0 })
    else totals[d.color]++
  }
  if (!cooldown && connected('outbound') && deliveries.length < 10) {
    deliveries.push({ id: sent, color: sent % 2 ? 'green' : 'red', leg: 'outbound', progress: 0 })
    sent++
    cooldown = 31
  }
  return { ...game, deliveries, sent, cooldown, totals }
}
