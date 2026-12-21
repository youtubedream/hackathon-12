export const tickMs = 40
const seconds = (n: number) => n * 1000 / tickMs
export const legTicks = { letter: seconds(1), gift: seconds(3) }
export const localTicks = seconds(0.48)
export const prepareTicks = seconds(4.4)
export const deadline = seconds(36)
export const incidentInterval = seconds(50)
export const reward = 10
export const prices = { lane: 20, router: 40, santa: 50 }
export const wishes = { console: 'ゲーム機', toy: 'おもちゃ' }
export type Wish = keyof typeof wishes
export const areas = ['A', 'B'] as const
export type Area = typeof areas[number]

// The order follows the publication of the listed specifications, not invention dates.
export const protections = [
  { name: 'ファイアウォール', cost: 20, reference: 'RFC 1636 · 1994', detail: '許可した通信だけを工房に通す。' },
  { name: 'TLS', cost: 30, reference: 'RFC 2246 · 1999', detail: '通信を暗号化し、手紙の盗み読みを防ぐ。' },
  { name: 'DDoS対策', cost: 40, reference: 'BCP 38 · 2000', detail: '送信元を偽った通信を入口で制限する。' },
  { name: 'SHA-256', cost: 50, reference: 'FIPS 180-2 · 2002', detail: '信頼できるハッシュ値と照合し、改ざんを検知する。' },
  { name: 'DNSSEC', cost: 60, reference: 'RFC 4033 · 2005', detail: 'DNS応答の署名を検証し、偽の宛先を見抜く。' },
] as const

export type Home = {
  id: string
  number: number
  area: Area
  color: 'red' | 'green'
  wish: Wish
}

export type Santa = { id: string; job: Wish }

export type Link = {
  id: string
  source: string
  target: string
  lanes: 1 | 2
  connected: boolean
}

export type Packet = {
  home: Home
  kind: 'letter' | 'gift'
  at: string
  via?: string
  santa?: string
  lane: number
  progress: number
  sentAt: number
}

export type Game = {
  homes: Home[]
  recent: string[]
  santas: Santa[]
  routers: string[]
  nextRouter: number
  links: Link[]
  packets: Packet[]
  elapsed: number
  running: boolean
  points: number
  security: number
  reputation: number
  losses: number
  delays: number
  incidents: number
  notice?: { text: string; warning: boolean; until: number }
}

export function label(id: string) {
  if (id.startsWith('santa-')) return 'サンタ' + id.slice(6)
  if (id.startsWith('router-')) return 'ルーター' + id.slice(7)
  return 'エリア' + id
}

function newHome(number: number): Home {
  const area = areas[(number - 1) % areas.length]
  // Both areas request both types of present.
  const wish = number % 4 < 2 ? 'console' : 'toy'
  return { id: `home-${number}`, number, area, color: area === 'A' ? 'red' : 'green', wish }
}

function letter(home: Home, sentAt: number): Packet {
  return { home, kind: 'letter', at: home.id, lane: 0, progress: 0, sentAt }
}

function link(source: string, target: string): Link {
  return { id: `${source}:${target}`, source, target, lanes: 1, connected: true }
}

export function initial(): Game {
  const homes = [1, 2, 3, 4].map(newHome)
  const santas: Santa[] = [{ id: 'santa-1', job: 'console' }, { id: 'santa-2', job: 'toy' }]
  return {
    homes, recent: [], santas, packets: homes.map(h => letter(h, 0)), elapsed: 0, running: true,
    points: 20, security: 0, reputation: 100, losses: 0, delays: 0, incidents: 0,
    routers: ['router-1'], nextRouter: 2,
    links: [...santas.map(s => link(s.id, 'router-1')), ...areas.map(area => link('router-1', area))],
  }
}

export function isLocal(p: Packet) {
  return p.at === p.home.id || (p.kind === 'gift' && p.at === p.home.area)
}

export function preparing(p: Packet) {
  return p.kind === 'letter' && p.at === p.santa
}

// One request per house. It stays in the simulation until the gift reaches that house.
export function counts(game: Game) {
  const delivered = game.homes.length - game.packets.length
  const received = delivered + game.packets.filter(p => p.kind === 'gift' || preparing(p)).length
  return { received, delivered }
}

export function demand(delivered: number, security: number) {
  return 4 + delivered + security + Math.floor(Math.sqrt(delivered / 12) * (security + 1))
}

function grow(game: Game): Game {
  const target = demand(counts(game).delivered, game.security)
  const extra = Array.from({ length: target - game.homes.length }, (_, i) => newHome(game.homes.length + i + 1))
  return {
    ...game,
    homes: [...game.homes, ...extra],
    packets: [...game.packets, ...extra.map(home => letter(home, game.elapsed))],
  }
}

export function nextThreat(game: Game) {
  const level = Math.min(protections.length, 1 + Math.floor(game.elapsed / incidentInterval))
  const remaining = incidentInterval - game.elapsed % incidentInterval
  return { level, seconds: Math.ceil(remaining * tickMs / 1000) }
}

function notify(game: Game, text: string, warning = false): Game {
  return { ...game, notice: { text, warning, until: game.elapsed + seconds(warning ? 4 : 2) } }
}

function penalize(game: Game, amount: number, reason: string): Game {
  const reputation = Math.max(0, game.reputation - amount)
  return notify({ ...game, reputation, running: game.running && reputation > 0 },
    reason + '　評判 −' + amount, true)
}

export function buyProtection(game: Game): Game {
  const item = protections[game.security]
  if (!game.reputation || !item || game.points < item.cost) return game
  const next = grow({ ...game, points: game.points - item.cost, security: game.security + 1 })
  return notify(next, item.name + ' 導入　新しい家 +' + (next.homes.length - game.homes.length) + '軒')
}

export function addSanta(game: Game, job: Wish, router: string): Game {
  if (!game.reputation || game.points < prices.santa || !game.routers.includes(router)) return game
  const id = 'santa-' + (game.santas.length + 1)
  return {
    ...game, points: game.points - prices.santa, santas: [...game.santas, { id, job }],
    links: [...game.links, link(id, router)],
  }
}

export function canSwitchJob(game: Game, id: string) {
  const santa = game.santas.find(s => s.id === id)
  // Keep one specialist of each type, and finish all assigned requests first.
  return game.reputation > 0 && !!santa && game.santas.some(s => s.id !== id && s.job === santa.job)
    && !game.packets.some(p => p.santa === id && p.kind === 'letter')
}

export function switchJob(game: Game, id: string): Game {
  if (!canSwitchJob(game, id)) return game
  return {
    ...game, santas: game.santas.map(s => s.id === id
      ? { ...s, job: s.job === 'console' ? 'toy' : 'console' } : s),
  }
}

export function addRouter(game: Game, targets: readonly Area[]): Game {
  if (!game.reputation || game.points < prices.router) return game
  const id = `router-${game.nextRouter}`
  const links = targets.length
    ? [...game.santas.map(s => link(s.id, id)), ...Array.from(new Set(targets), area => link(id, area))]
    : []
  return {
    ...game, points: game.points - prices.router, routers: [...game.routers, id],
    nextRouter: game.nextRouter + 1, links: [...game.links, ...links],
  }
}

function sender(p: Packet) {
  return p.kind === 'letter' ? p.home.area : p.santa!
}

// Losing an in-flight packet costs reputation. Retrying keeps its original ID and deadline.
function interrupt(game: Game, links: Link[], removedRouter?: string): Game {
  const enabled = new Set(links.filter(l => l.connected).map(l => l.id))
  let lost = 0
  const packets = game.packets.map(p => {
    if (p.at !== removedRouter && (!p.via || enabled.has(p.via))) return p
    if (p.via && p.progress) lost++
    return { ...p, at: p.at === removedRouter ? sender(p) : p.at, via: undefined, progress: 0 }
  })
  const updated = { ...game, links, packets, losses: game.losses + lost }
  return lost ? penalize(updated, 6 * lost, 'パケットロス ' + lost + '件') : updated
}

export function removeRouter(game: Game, id: string): Game {
  if (!game.reputation || id === 'router-1' || !game.routers.includes(id)) return game
  const links = game.links.filter(l => l.source !== id && l.target !== id)
  return interrupt({ ...game, routers: game.routers.filter(r => r !== id) }, links, id)
}

function between(l: Link, source: string, target: string) {
  return (l.source === source && l.target === target) || (l.target === source && l.source === target)
}

export function canConnect(game: Game, source: string, target: string) {
  if (!game.reputation || source === target || game.links.some(l => l.connected && between(l, source, target))) return false
  if (game.santas.some(s => s.id === source)) return game.routers.includes(target)
  return game.routers.includes(source) && (game.routers.includes(target) || areas.some(a => a === target))
}

export function connect(game: Game, source: string, target: string): Game {
  if (!canConnect(game, source, target)) return game
  const old = game.links.find(l => between(l, source, target))
  if (old) return { ...game, links: game.links.map(l => l === old ? { ...l, connected: true } : l) }
  return { ...game, links: [...game.links, link(source, target)] }
}

export function disconnect(game: Game, id: string): Game {
  if (!game.reputation || !game.links.some(l => l.id === id && l.connected)) return game
  return interrupt(game, game.links.map(l => l.id === id ? { ...l, connected: false } : l))
}

export function restore(game: Game): Game {
  if (!game.reputation) return game
  return { ...game, links: game.links.map(l => ({ ...l, connected: true })) }
}

export function upgrade(game: Game, id: string): Game {
  const route = game.links.find(l => l.id === id)
  if (!game.reputation || game.points < prices.lane || !route?.connected || route.lanes === 2) return game
  return {
    ...game, points: game.points - prices.lane,
    links: game.links.map(l => l === route ? { ...l, lanes: 2 } : l),
  }
}

const otherEnd = (l: Link, at: string) => l.source === at ? l.target : l.source

// Search backwards from the destination. Only routers can forward traffic.
function distancesTo(game: Game, destination: string) {
  const distances = new Map([[destination, 0]])
  const queue = [destination]
  for (const node of queue) {
    if (node !== destination && !game.routers.includes(node)) continue
    for (const l of game.links) {
      if (!l.connected || (l.source !== node && l.target !== node)) continue
      const next = otherEnd(l, node)
      if (distances.has(next)) continue
      distances.set(next, distances.get(node)! + 1)
      queue.push(next)
    }
  }
  return distances
}

function dispatch(game: Game, pending: Packet[], packets: Packet[]) {
  const routes = new Map<string, Map<string, number>>()
  function distance(from: string, to: string) {
    if (!routes.has(to)) routes.set(to, distancesTo(game, to))
    return routes.get(to)!.get(from) ?? Infinity
  }
  const jobs = new Map<string, number>()
  for (const p of [...packets, ...pending]) {
    if (p.kind === 'letter' && p.santa) jobs.set(p.santa, (jobs.get(p.santa) ?? 0) + 1)
  }
  function assign(p: Packet, from: string) {
    if (p.kind === 'gift') return p.home.area
    if (p.santa && distance(from, p.santa) < Infinity) return p.santa
    let best = Infinity
    let target: string | undefined
    for (const santa of game.santas) {
      if (santa.job !== p.home.wish) continue
      const cost = distance(from, santa.id) * legTicks.letter + (jobs.get(santa.id) ?? 0) * prepareTicks
      if (cost < best) {
        best = cost
        target = santa.id
      }
    }
    return target
  }

  // A Santa prepares one present at a time. Each lane is shared by both directions.
  for (const p of pending) {
    if (preparing(p)) {
      const busy = packets.some(q => preparing(q) && q.santa === p.santa && q.progress)
      packets.push(busy ? p : { ...p, progress: 1 })
      continue
    }
    let at = p.at
    let target = assign(p, at)
    if (!target || distance(at, target) === Infinity) {
      // A broken route may strand traffic at a relay. Retry from the original endpoint.
      const origin = sender(p)
      const retry = assign(p, origin)
      if (!retry || distance(origin, retry) === Infinity) {
        packets.push({ ...p, via: undefined })
        continue
      }
      at = origin
      target = retry
    }
    const santa = p.kind === 'letter' ? target : p.santa
    if (santa && santa !== p.santa) {
      if (p.santa) jobs.set(p.santa, jobs.get(p.santa)! - 1)
      jobs.set(santa, (jobs.get(santa) ?? 0) + 1)
    }
    const hops = game.links.filter(l => l.connected && (l.source === at || l.target === at)
      && distance(otherEnd(l, at), target) === distance(at, target) - 1)
    const load = (l: Link) => packets.filter(q => q.via === l.id).length / l.lanes
    const best = Math.min(...hops.map(load))
    const choices = hops.filter(l => load(l) === best)
    const turn = Math.floor((p.home.number - 1) / areas.length) + areas.indexOf(p.home.area)
    const route = choices[turn % choices.length]
    const lane = [0, 1].find(i => i < route.lanes &&
      !packets.some(q => q.via === route.id && q.progress && q.lane === i))
    packets.push({ ...p, at, santa, via: route.id, lane: lane ?? 0, progress: lane === undefined ? 0 : 1 })
  }
}

export function tick(game: Game): Game {
  if (!game.running || !game.reputation) return game
  const elapsed = game.elapsed + 1
  const packets: Packet[] = []
  const waiting: Packet[] = []
  const arrivals: Packet[] = []
  const completed: string[] = []
  for (const p of game.packets) {
    if (isLocal(p)) {
      if (p.progress < localTicks) packets.push({ ...p, progress: p.progress + 1 })
      else if (p.kind === 'letter') arrivals.push({ ...p, at: p.home.area, progress: 0 })
      else completed.push(p.home.id)
    } else if (!p.progress) {
      waiting.push(p)
    } else if (preparing(p)) {
      if (p.progress < prepareTicks) packets.push({ ...p, progress: p.progress + 1 })
      else arrivals.push({ ...p, kind: 'gift', progress: 0 })
    } else if (p.progress < legTicks[p.kind]) {
      packets.push({ ...p, progress: p.progress + 1 })
    } else {
      const route = game.links.find(l => l.id === p.via)!
      const arrived = { ...p, at: otherEnd(route, p.at), via: undefined, progress: 0 }
      if (isLocal(arrived)) packets.push(arrived)
      else arrivals.push(arrived)
    }
  }
  if (waiting.length || arrivals.length) dispatch(game, [...waiting, ...arrivals], packets)
  let next: Game = { ...game, elapsed, packets }
  if (completed.length) {
    const delivered = completed.length
    const earned = reward * delivered
    const recent = [...game.recent, ...completed].slice(-4)
    next = grow({ ...next, recent, points: next.points + earned })
    if (!next.notice?.warning || next.notice.until <= elapsed) {
      next = notify(next, `${delivered}件 配達完了　+${earned} pt`)
    }
  }
  const late = packets.filter(p => (elapsed - p.sentAt) % deadline === 0).length
  if (late) {
    next = penalize({ ...next, delays: next.delays + late }, 5 * late, '配送遅延 ' + late + '件')
  }
  if (elapsed % incidentInterval === 0 && next.reputation) {
    const { level } = nextThreat(game)
    if (game.security < level) {
      next = penalize({ ...next, incidents: next.incidents + 1 }, 12, 'セキュリティ不足　必要 Lv.' + level)
    }
  }
  return next
}
