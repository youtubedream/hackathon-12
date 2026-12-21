import assert from 'node:assert/strict'
import test from 'node:test'
import {
  addRouter, addSanta, areas, buyProtection, canConnect, canSwitchJob, connect, counts, deadline,
  demand, disconnect, incidentInterval, initial, isLocal, localTicks, nextThreat, preparing, prices,
  protections, removeRouter, restore, reward, switchJob, tick, tickMs, upgrade,
} from '../src/game.ts'
import { cellSize, equipmentPosition, homePosition, homeSize } from '../src/layout.ts'

const funded = () => ({ ...initial(), points: 1000 })
const packet = (game, number) => game.packets.find(p => p.home.number === number)
const seconds = n => n * 1000 / tickMs

function advance(game, steps) {
  for (let i = 0; i < steps; i++) game = tick(game)
  return game
}

function until(game, predicate) {
  for (let i = 0; i < seconds(120); i++) {
    if (predicate(game)) return game
    game = tick(game)
  }
  assert.fail('Expected game state was never reached')
}

test('each request reaches the right specialist and only earns points at the doorstep', () => {
  const start = initial()
  const journey = []
  const before = until(start, g => {
    const p = packet(g, 1)
    assert.equal(p.home, start.homes[0])
    if (p.at !== journey.at(-1)) journey.push(p.at)
    if (preparing(p)) assert.ok(counts(g).received >= 1)
    if (isLocal(p)) assert.equal(p.via, undefined)
    assert.equal(g.points, start.points)
    return p.kind === 'gift' && isLocal(p) && p.progress === localTicks
  })
  assert.deepEqual(journey, ['home-1', 'A', 'router-1', 'santa-1', 'router-1', 'A'])
  const after = tick(before)
  assert.equal(packet(after, 1), undefined)
  assert.ok(after.recent.includes('home-1'))
  assert.equal(after.points, start.points + counts(after).delivered * reward)
  assert.equal(after.homes.length, demand(counts(after).delivered, 0))
})

test('one letter per house, both wishes per area, no links per house and no duplicate deliveries', () => {
  let game = initial()
  const start = game
  const senders = new Set()
  for (const area of areas) {
    assert.deepEqual(new Set(game.homes.filter(h => h.area === area).map(h => h.wish)), new Set(['console', 'toy']))
  }
  for (let i = 0; i < seconds(100); i++) {
    const ids = new Set()
    const busy = new Set()
    for (const p of game.packets) {
      assert.ok(!ids.has(p.home.id))
      ids.add(p.home.id)
      if (p.kind === 'letter' && isLocal(p) && p.progress === 0) {
        assert.ok(!senders.has(p.home.id))
        senders.add(p.home.id)
      }
      if (p.santa) assert.equal(game.santas.find(s => s.id === p.santa).job, p.home.wish)
      if (preparing(p) && p.progress) {
        assert.ok(!busy.has(p.santa))
        busy.add(p.santa)
      }
    }
    assert.equal(game.links, start.links)
    assert.equal(game.homes.length, senders.size)
    assert.equal(game.points, start.points + counts(game).delivered * reward)
    game = tick(game)
  }
  assert.ok(counts(game).delivered > 20)
})

test('time alone cannot spawn houses or award points when delivery is impossible', () => {
  const g = initial()
  const blocked = advance(disconnect(disconnect(g, 'router-1:A'), 'router-1:B'), deadline)
  assert.deepEqual(blocked.homes, g.homes)
  assert.equal(blocked.points, g.points)
  assert.equal(blocked.delays, g.homes.length)
  assert.equal(blocked.reputation, 100 - g.homes.length * 5)
  const resumed = advance(restore(blocked), seconds(25))
  assert.ok(g.homes.every(h => !packet(resumed, h.number)))
  assert.ok(resumed.homes.length > g.homes.length)
})

test('security is global, costs points in order, and increases demand at the same delivery count', () => {
  let game = advance(funded(), seconds(30))
  const delivered = counts(game).delivered
  for (const [index, step] of protections.entries()) {
    const next = buyProtection(game)
    assert.equal(next.points, game.points - step.cost)
    assert.equal(next.security, index + 1)
    assert.equal(counts(next).delivered, delivered)
    assert.ok(next.homes.length > game.homes.length)
    assert.equal(next.homes.length, demand(delivered, next.security))
    assert.equal(next.links, game.links)
    assert.deepEqual(next.packets.slice(0, game.packets.length), game.packets)
    game = next
  }
  assert.equal(buyProtection(game), game)
})

test('security checks are predictable and upgraded networks avoid the penalty', () => {
  const g = initial()
  assert.equal(nextThreat(g).level, 1)
  const missed = advance(g, incidentInterval)
  assert.equal(missed.incidents, 1)
  assert.equal(missed.reputation, 88)
  assert.equal(nextThreat(missed).level, 2)
  const protectedGame = advance(buyProtection(g), incidentInterval)
  assert.equal(protectedGame.incidents, 0)
  assert.equal(protectedGame.reputation, 100)
})

test('purchases enforce the balance, valid connections and one-time lane costs', () => {
  const broke = { ...initial(), points: 0 }
  assert.equal(buyProtection(broke), broke)
  assert.equal(addSanta(broke, 'toy', 'router-1'), broke)
  assert.equal(addRouter(broke, areas), broke)
  assert.equal(upgrade(broke, 'router-1:A'), broke)
  const g = funded()
  assert.equal(addSanta(g, 'toy', 'home-1'), g)
  const r = addRouter(g, ['A'])
  const s = addSanta(r, 'toy', 'router-2')
  const upgraded = upgrade(s, 'santa-3:router-2')
  assert.equal(upgraded.points, g.points - prices.router - prices.santa - prices.lane)
  assert.equal(upgrade(upgraded, 'santa-3:router-2'), upgraded)
  const cut = disconnect(upgraded, 'santa-3:router-2')
  assert.equal(upgrade(cut, 'santa-3:router-2'), cut)
  assert.deepEqual(connect(cut, 'santa-3', 'router-2').links, upgraded.links)
})

test('a Santa can change jobs only when idle and another specialist covers the same wish', () => {
  const g = funded()
  assert.equal(switchJob(g, 'santa-1'), g)
  const withExtra = addSanta(g, 'console', 'router-1')
  const changed = switchJob(withExtra, 'santa-3')
  assert.equal(changed.santas[2].job, 'toy')
  const active = until(changed, g => g.packets.some(p => p.santa === 'santa-3' && preparing(p)))
  assert.ok(!canSwitchJob(active, 'santa-3'))
  assert.equal(switchJob(active, 'santa-3'), active)
})

test('a disconnected specialist cannot be replaced by the wrong job', () => {
  const blocked = advance(disconnect(funded(), 'santa-1:router-1'), seconds(20))
  assert.ok(!packet(blocked, 2))
  assert.equal(packet(blocked, 1).kind, 'letter')
  assert.equal(packet(blocked, 1).santa, undefined)
  const resumed = addSanta(blocked, 'console', 'router-1')
  const active = until(resumed, g => packet(g, 1)?.kind === 'gift')
  assert.equal(packet(active, 1).santa, 'santa-3')
  assert.ok(!packet(advance(active, seconds(12)), 1))
})

test('under heavy demand more specialists and parallel links increase throughput within lane limits', () => {
  const busy = protections.slice(0, 4).reduce(g => buyProtection(g), funded())
  const staff = addSanta(addSanta(busy, 'console', 'router-1'), 'toy', 'router-1')
  const extra = addRouter(staff, areas)
  let upgraded = staff.links.reduce((g, l) => upgrade(g, l.id), staff)
  const steps = seconds(80)
  let usedBoth = false
  for (let i = 0; i < steps; i++) {
    upgraded = tick(upgraded)
    for (const link of upgraded.links) {
      const moving = upgraded.packets.filter(p => p.via === link.id && p.progress)
      assert.ok(moving.every(p => p.lane >= 0 && p.lane < link.lanes))
      assert.equal(new Set(moving.map(p => p.lane)).size, moving.length)
      if (moving.length === 2) usedBoth = true
    }
  }
  const staffed = counts(advance(staff, steps)).delivered
  assert.ok(staffed > counts(advance(busy, steps)).delivered)
  assert.ok(usedBoth && counts(upgraded).delivered > staffed)
  assert.ok(counts(advance(extra, steps)).delivered > staffed)
})

test('a broken last hop costs reputation but retries the same gift through an alternate route', () => {
  const g = until(addRouter(funded(), areas), g => {
    const p = packet(g, 1)
    return p?.kind === 'gift' && p.at.startsWith('router-') && p.progress > 0
  })
  const trip = packet(g, 1)
  const cut = disconnect(g, trip.via)
  assert.equal(cut.losses, 1)
  assert.equal(cut.reputation, g.reputation - 6)
  const retry = tick(cut)
  assert.equal(packet(retry, 1).kind, 'gift')
  assert.equal(packet(retry, 1).sentAt, trip.sentAt)
  assert.notEqual(packet(retry, 1).via, trip.via)
  const end = advance(retry, seconds(25))
  assert.equal(packet(end, 1), undefined)
  assert.equal(end.points, g.points + (counts(end).delivered - counts(g).delivered) * reward)
})

test('manual wiring supports router chains, reconnection and safe removal', () => {
  const manual = addRouter(disconnect(funded(), 'router-1:A'), [])
  assert.equal(manual.links.length, 4)
  assert.ok(!canConnect(manual, 'santa-1', 'A'))
  assert.ok(!canConnect(manual, 'router-2', 'home-1'))
  assert.ok(!canConnect(manual, 'router-2', 'router-2'))
  const linked = connect(connect(manual, 'router-1', 'router-2'), 'router-2', 'A')
  assert.equal(connect(linked, 'router-2', 'router-1'), linked)
  const mid = until(linked, g => packet(g, 1)?.at === 'router-2')
  assert.equal(packet(mid, 1).via, 'router-1:router-2')
  assert.ok(!packet(advance(mid, seconds(30)), 1))
  const removed = removeRouter(mid, 'router-2')
  assert.deepEqual(removed.routers, ['router-1'])
  assert.equal(removeRouter(removed, 'router-1'), removed)
  assert.equal(removed.links.length, 4)
  assert.equal(packet(removed, 1).at, 'A')
  assert.ok(!packet(advance(restore(removed), seconds(30)), 1))
})

test('pause, game over and restart preserve simulation boundaries', () => {
  const paused = { ...advance(initial(), 50), running: false }
  assert.equal(advance(paused, seconds(100)), paused)
  const blocked = disconnect(disconnect(funded(), 'router-1:A'), 'router-1:B')
  const end = advance(blocked, seconds(250))
  assert.equal(end.reputation, 0)
  assert.equal(end.running, false)
  assert.equal(tick(end), end)
  assert.equal(buyProtection(end), end)
  assert.equal(restore(end), end)
  assert.equal(addRouter(end, areas), end)
  const reset = initial()
  assert.equal(reset.reputation, 100)
  assert.equal(reset.security, 0)
  assert.deepEqual(counts(reset), { received: 0, delivered: 0 })
})

test('new houses and routers use free grid slots in both screen orientations', () => {
  for (const tall of [false, true]) {
    const occupied = [{ x: 2 * cellSize, y: 2 * cellSize }]
    for (let i = 0; i < 50; i++) {
      const p = homePosition(tall, occupied)
      assert.ok(p.x % cellSize === 0 && p.y % cellSize === 0)
      assert.ok(occupied.every(q => Math.abs(p.x - q.x) >= homeSize || Math.abs(p.y - q.y) >= homeSize))
      occupied.push(p)
    }
    for (const type of ['santa', 'router']) {
      const first = equipmentPosition(tall, type, [])
      const moved = { ...first, x: first.x + cellSize }
      const buildings = [moved]
      for (let i = 0; i < 6; i++) {
        const p = equipmentPosition(tall, type, buildings)
        assert.ok(p.x % cellSize === 0 && p.y % cellSize === 0)
        assert.ok(buildings.every(q => Math.abs(p.x - q.x) >= 7 * cellSize || Math.abs(p.y - q.y) >= 8 * cellSize))
        buildings.push(p)
      }
    }
  }
})
