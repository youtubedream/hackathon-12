import { createContext, memo, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  Background, BackgroundVariant, BaseEdge, Controls, Handle, Position, ReactFlow, ViewportPortal,
  useInternalNode, useNodesInitialized, useNodesState, useReactFlow, useViewport,
  type EdgeProps, type Node, type NodeProps,
} from '@xyflow/react'
import { Building, Gift, Icon, Letter, Sleigh, sleighWidth } from './Art'
import {
  areas, canConnect, canSwitchJob, connect, deadline, disconnect, initial, isLocal, label,
  legTicks, localTicks, prepareTicks, preparing, prices, removeRouter, restore,
  switchJob, tick, tickMs, upgrade, wishes, type Area, type Game, type Home, type Link,
} from './game'
import { GamePanel, Toolbar, type Panel } from './Panels'
import { cellSize, equipmentPosition, homePosition, homeSize } from './layout'

const start = initial()
const GameContext = createContext(start)
const portrait = window.matchMedia('(max-aspect-ratio: 1/1)')
const snapGrid: [number, number] = [cellSize, cellSize]
type MapNode = Node<{ home?: Home; area?: Area }, 'place'>

function layout(tall: boolean, game: Game, previous: MapNode[] = []) {
  const old = new Map(previous.map(n => [n.id, n]))
  const node = (id: string, x: number, y: number): MapNode => ({
    id, type: 'place', deletable: false,
    position: { x: (tall ? y : x) * cellSize, y: (tall ? x : y) * cellSize },
    data: {}, sourcePosition: tall ? Position.Bottom : Position.Right,
    targetPosition: tall ? Position.Top : Position.Left,
  })
  const nodes: MapNode[] = []
  const occupied = previous.filter(n => !n.parentId).map(n => ({
    ...n.position, width: n.width, height: n.height,
  }))
  function equipment(id: string, type: 'santa' | 'router') {
    const existing = old.get(id)
    if (existing) return existing
    const position = equipmentPosition(tall, type, occupied)
    occupied.push({ ...position, width: undefined, height: undefined })
    return { ...node(id, 0, 0), position }
  }
  for (const santa of game.santas) nodes.push(equipment(santa.id, 'santa'))
  for (const id of game.routers) nodes.push(equipment(id, 'router'))
  // Keep all outstanding deliveries visible, and recycle slots of older completed houses.
  const active = new Set(game.packets.map(p => p.home.id))
  const visible = game.homes.filter(h => active.has(h.id) || h.number > game.homes.length - 12
    || game.recent.includes(h.id))
  for (const [index, area] of areas.entries()) {
    const parent = old.get(area) ?? node(area, 34, index * 12)
    const children: MapNode[] = []
    for (const home of visible) {
      if (home.area !== area) continue
      const child = old.get(home.id) ?? {
        ...node(home.id, 0, 0), parentId: area, data: { home }, width: homeSize, height: homeSize,
        position: homePosition(tall, children.map(n => n.position)),
      }
      children.push(child)
    }
    const width = Math.max(parent.width ?? 0, ...children.map(n => n.position.x + homeSize + cellSize))
    const height = Math.max(parent.height ?? 0, ...children.map(n => n.position.y + homeSize + cellSize))
    nodes.push({ ...parent, data: { area }, width, height })
    for (const child of children) {
      nodes.push({ ...child, extent: [[cellSize, 2 * cellSize], [width - cellSize, height - cellSize]] })
    }
  }
  return nodes
}

function House({ home, tall }: { home: Home; tall: boolean }) {
  const game = useContext(GameContext)
  const node = useInternalNode(home.id)
  const area = useInternalNode(home.area)
  const packet = game.packets.find(p => p.home.id === home.id)
  const age = packet ? game.elapsed - packet.sentAt : 0
  const urgent = age >= deadline * 0.75
  const local = packet && isLocal(packet)
  const fraction = local ? packet.progress / localTicks : 0
  const distance = packet?.kind === 'gift' ? 1 - fraction : fraction
  const portX = tall ? (area?.width ?? 0) / 2 : -12
  const portY = tall ? -12 : (area?.height ?? 0) / 2
  const dx = portX - (node?.position.x ?? 0) - homeSize / 2
  const dy = portY - (node?.position.y ?? 0) - homeSize / 2
  const status = !packet ? '配達済み' : preparing(packet) ? '準備中' : packet.kind === 'letter' ? '手紙を送信中' : '配送中'
  return (
    <div className={urgent ? 'house urgent' : 'house'} title={home.number + '番の家　' + wishes[home.wish] + '・' + status}>
      <Building id={home.color} />
      {packet && <div className="wish" role="img" aria-label={wishes[home.wish] + 'が欲しい'}>
        <Icon name={home.wish} />
      </div>}
      <span>{home.number}番の家{urgent && ' ' + Math.floor(age * tickMs / 1000) + '秒'}{!packet && <strong aria-label="配達済み">✓</strong>}</span>
      {local && <div className="local-packet" style={{ transform: `translate(${pixel(dx * distance)}px, ${pixel(dy * distance)}px)` }}>
        {packet.kind === 'gift' ? <Gift green={home.color === 'green'} /> : <Letter green={home.color === 'green'} />}
      </div>}
    </div>
  )
}

function Place({ id, data, sourcePosition, targetPosition }: NodeProps<MapNode>) {
  const game = useContext(GameContext)
  if (data.home) return <House home={data.home} tall={targetPosition === Position.Top} />
  const waiting = game.packets.filter(p => !p.progress && !isLocal(p) && p.at === id)
  const santa = game.santas.find(s => s.id === id)
  const working = santa && game.packets.find(p => p.at === id && preparing(p) && p.progress)
  const offline = waiting.some(p => !p.via && !preparing(p))
  const letters = waiting.filter(p => p.kind === 'letter').length
  const gifts = waiting.length - letters
  const queue = [letters && `手紙 ${letters}通`, gifts && `荷物 ${gifts}個`].filter(Boolean).join('・')
  return (
    <div className={data.area ? 'place area area-' + data.area : 'place'}>
      {!santa && <Handle type="target" position={targetPosition ?? Position.Left} />}
      {data.area ? (
        <span>{label(id)} <strong>{game.packets.filter(p => p.home.area === data.area).length}件待ち</strong></span>
      ) : (
        <>
          <Building id={santa ? 'factory' : 'hub'} />
          {santa && <div className="specialty"><Icon name={santa.job} /></div>}
          {working && <div className="craft" title={working.home.number + '番の家のプレゼントを準備中'}>
            <i style={{ width: working.progress * 100 / prepareTicks + '%' }} />
          </div>}
          <span>{santa ? wishes[santa.job] + label(id) : label(id)}</span>
          <Handle type="source" position={sourcePosition ?? Position.Right} />
        </>
      )}
      {queue && <b className={offline ? 'offline' : ''}>{offline ? '未接続' : '混雑'}　{queue}</b>}
    </div>
  )
}

// Square steps keep the rope and its border on the same grid as the sprites.
const pixel = (value: number) => Math.round(value / 4) * 4

function rope(x: number, y: number, dx: number, dy: number) {
  const count = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 4))
  let path = `M${x} ${y}`
  for (let i = 1; i <= count; i++) {
    path += `H${x + pixel(dx * i / count)}V${y + pixel(dy * i / count)}`
  }
  return path
}

function Trail({ id, source, sourceX: x, sourceY: y, targetX: endX, targetY: endY, selected }: EdgeProps) {
  const game = useContext(GameContext)
  const dx = endX - x
  const dy = endY - y
  const line = useMemo(() => rope(x, y, dx, dy), [x, y, dx, dy])
  const angle = Math.atan2(dy, dx) * 180 / Math.PI
  const length = Math.hypot(dx, dy)
  const packets = game.packets.filter(p => p.via === id)
  const busy = packets.some(p => !p.progress)
  const double = game.links.find(l => l.id === id)?.lanes === 2
  const color = selected ? '#ffad30' : busy ? '#ff684d' : '#ffda91'
  const travel = Math.max(0, length - sleighWidth)
  const laneOffset = (lane: number) => double ? (lane ? 1 : -1) * 12 : 0
  const radians = Math.atan2(dy, dx)
  return (
    <>
      <BaseEdge path={line} interactionWidth={double ? 48 : 32} style={{ stroke: 'transparent' }} />
      <g pointerEvents="none">
        {(double ? [0, 1] : [0]).map(lane => (
          <g key={lane} transform={`translate(${pixel(-Math.sin(radians) * laneOffset(lane))} ${pixel(Math.cos(radians) * laneOffset(lane))})`}>
            <path d={line} fill="none" stroke="#30212b" strokeWidth="12" />
            <path d={line} fill="none" stroke={color} strokeWidth="4" />
          </g>
        ))}
        <g transform={`translate(${x + pixel(dx / 2)} ${y + pixel(dy / 2)})`}>
          <path fill="#30212b" d="M-6 -10h12v4h4V6H6v4H-6V6h-4V-6h4z" />
          <path fill={busy ? '#f54336' : '#e88a35'} d="M-6 -6H6V6H-6z" />
          <path fill="#ffec93" d="M-6 -6h8v4h-8z" />
        </g>
      </g>
      {packets.length > 0 && (
        <ViewportPortal>
          <svg className="traffic" width="1" height="1">
            <g transform={`translate(${x} ${y}) rotate(${angle})`}>
              {packets.map(p => {
                if (!p.progress) return null
                const forward = p.at === source
                const progress = (p.progress - 1) / (legTicks[p.kind] - 1)
                const t = forward ? progress : 1 - progress
                const lane = laneOffset(p.lane)
                const lift = double ? pixel(lane * 3 * Math.sin(Math.PI * t)) : 0
                if (p.kind === 'letter') {
                  return (
                    <g key={p.home.id} transform={`translate(${pixel(length * t)} ${lane + lift})`}
                      role="img" aria-label={`${p.home.number}番の家からサンタへの手紙`}>
                      <path transform={forward ? 'scale(-1 1)' : undefined} d="M32 -4h16v4H32zM36 4h8v4h-8z" fill="#fff6da" />
                      <g transform={`rotate(${-angle}) translate(-28 -20)`}>
                        <Letter green={p.home.color === 'green'} />
                      </g>
                    </g>
                  )
                }
                const offset = pixel(sleighWidth / 2 + travel * t)
                return (
                  <g key={p.home.id} transform={`translate(${offset} ${lane + lift}) rotate(${forward ? 0 : 180})`}
                    role="img" aria-label={`${p.home.number}番の家への${wishes[p.home.wish]}`}>
                    <Sleigh green={p.home.color === 'green'} frame={Math.floor((p.progress - 1) / 4)} />
                  </g>
                )
              })}
            </g>
          </svg>
        </ViewportPortal>
      )}
    </>
  )
}

// Keep houses clear of the queue and the zoom controls on narrow screens.
function framing() {
  const narrow = window.innerWidth <= 760
  const bottom = narrow ? '136px' : '88px'
  const top = narrow ? '144px' : '112px'
  return { padding: { x: .1, top, bottom }, maxZoom: 1 } as const
}
const nodeTypes = { place: Place }
const edgeTypes = { trail: Trail }

const Ground = memo(function Ground() {
  const { x, y, zoom } = useViewport()
  const size = cellSize * zoom
  return (
    <>
      {/* grass.svg repeats every 12 columns and 8 rows. */}
      <div className="grass" aria-hidden style={{
        backgroundPosition: `${x}px ${y}px`,
        backgroundSize: `${12 * size}px ${8 * size}px`,
      }} />
      <Background className="grid-lines" variant={BackgroundVariant.Lines}
        gap={cellSize} color="#355f36" />
    </>
  )
})

function FitOnResize({ count, autoFit }: { count: number; autoFit: { current: boolean } }) {
  const { fitView } = useReactFlow()
  const ready = useNodesInitialized()
  useEffect(() => {
    if (!ready || !autoFit.current) return
    const frame = requestAnimationFrame(() => {
      if (autoFit.current) void fitView({ ...framing(), duration: 300 })
    })
    return () => cancelAnimationFrame(frame)
  }, [count, ready, fitView, autoFit])
  useEffect(() => {
    let frame = 0
    function resize() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => void fitView(framing()))
    }
    window.addEventListener('resize', resize)
    return () => {
      window.removeEventListener('resize', resize)
      cancelAnimationFrame(frame)
    }
  }, [fitView])
  return null
}

const wideLayout = layout(false, start)
const tallLayout = layout(true, start)

export default function App() {
  const [game, setGame] = useState(initial)
  const [tall, setTall] = useState(portrait.matches)
  const [wideNodes, setWide, changeWide] = useNodesState(wideLayout)
  const [tallNodes, setTallNodes, changeTall] = useNodesState(tallLayout)
  const [selected, select] = useState('')
  const [panel, setPanel] = useState<Panel | null>(null)
  const autoFit = useRef(true)
  const modal = game.reputation === 0 ? 'end' : panel
  const edges = useMemo(() => game.links.filter(l => l.connected)
    .map(l => ({ ...l, type: 'trail', selected: selected === l.id,
      ariaLabel: `${label(l.source)}と${label(l.target)}の回線 ${l.lanes}本` })), [game.links, selected])

  useEffect(() => {
    setWide(nodes => layout(false, game, nodes))
    setTallNodes(nodes => layout(true, game, nodes))
  }, [game.homes, game.santas, game.routers, setWide, setTallNodes])

  useEffect(() => {
    if (modal || !game.running) return
    const timer = window.setInterval(() => setGame(tick), tickMs)
    return () => window.clearInterval(timer)
  }, [modal, game.running])

  useEffect(() => {
    const resize = () => setTall(portrait.matches)
    function menu(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.repeat || e.isComposing || document.querySelector('dialog[open]')) return
      e.preventDefault()
      setPanel('menu')
    }
    window.addEventListener('keydown', menu)
    portrait.addEventListener('change', resize)
    return () => {
      window.removeEventListener('keydown', menu)
      portrait.removeEventListener('change', resize)
    }
  }, [])

  function reset() {
    autoFit.current = true
    setWide(wideLayout)
    setTallNodes(tallLayout)
    setGame(initial())
    setPanel(null)
    select('')
  }
  function apply(next: Game, id = '') {
    if (id) autoFit.current = true
    setGame(next)
    select(id)
    setPanel(null)
  }
  function cut(id: string) {
    setGame(g => disconnect(g, id))
    select('')
  }
  function expand(id: string) {
    setGame(g => upgrade(g, id))
    select('')
  }
  const nodes = tall ? tallNodes : wideNodes
  const selectedLink = game.links.find(l => l.id === selected && l.connected)
  const missing = game.links.find(l => !l.connected)
  const queued = (l: Link) => game.packets.filter(p => p.via === l.id && !p.progress).length
  const busy = game.links.find(l => l.connected && queued(l) > 0)
  const active = selectedLink ?? busy
  const selectedRouter = game.routers.includes(selected)
  const santa = game.santas.find(s => s.id === selected)
  const home = game.homes.find(h => h.id === selected)
  const request = home && game.packets.find(p => p.home.id === home.id)
  const assigned = game.packets.filter(p => p.kind === 'letter' && p.santa === selected).length
  function keepView() {
    autoFit.current = false
  }
  return (
    <GameContext.Provider value={game}>
      <main>
        <Toolbar game={game} open={setPanel} />
        {modal && <GamePanel game={game} panel={modal} close={() => setPanel(null)} apply={apply} reset={reset} />}
        <section className="map">
          <ReactFlow key={tall ? 'tall' : 'wide'} snapToGrid snapGrid={snapGrid}
            nodes={nodes} onNodesChange={tall ? changeTall : changeWide} nodeTypes={nodeTypes}
            edges={edges}
            edgeTypes={edgeTypes} fitView fitViewOptions={framing()} minZoom={.15}
            onEdgeClick={(_, edge) => select(edge.id)}
            onNodeClick={(_, n) => select(n.data.area ? '' : n.id)}
            onPaneClick={() => select('')}
            onEdgesDelete={edges => edges.forEach(e => cut(e.id))}
            onMoveStart={event => { if (event) keepView() }}
            isValidConnection={c => canConnect(game, c.source, c.target)}
            onConnect={c => {
              setGame(g => connect(g, c.source, c.target))
              select('')
            }}>
            <Ground />
            <FitOnResize count={nodes.length} autoFit={autoFit} />
            <Controls orientation="horizontal" showInteractive={false} fitViewOptions={framing()}
              onZoomIn={keepView} onZoomOut={keepView} onFitView={() => { autoFit.current = true }} />
          </ReactFlow>
        </section>
        <footer>
          {santa ? (
            <>
              <span>{wishes[santa.job]}{label(selected)}　準備・受付中 {assigned}件</span>
              <button disabled={!canSwitchJob(game, selected)} onClick={() => setGame(g => switchJob(g, selected))}
                title="同じ担当のサンタがほかにいて、未処理の依頼がないときに変更できます">
                {santa.job === 'console' ? 'おもちゃ' : 'ゲーム機'}担当に変更
              </button>
              <button onClick={() => select('')}>閉じる</button>
            </>
          ) : home ? (
            <>
              <span>{home.number}番の家　{wishes[home.wish]}　
                {!request ? '配達済み' : preparing(request) ? '準備中' : request.kind === 'letter' ? '手紙を送信中' : '配送中'}
                {request?.santa && '・' + label(request.santa)}
                {request && <b>　{Math.floor((game.elapsed - request.sentAt) * tickMs / 1000)}秒経過</b>}
              </span>
              <button onClick={() => select('')}>閉じる</button>
            </>
          ) : selectedRouter ? (
            <>
              <span>{label(selected)}　端子をドラッグして接続</span>
              {selected !== 'router-1' && <button onClick={() => {
                setGame(g => removeRouter(g, selected))
                select('')
              }}>撤去</button>}
              <button onClick={() => select('')}>閉じる</button>
            </>
          ) : missing && !selectedLink ? (
            <>
              <span>{label(missing.source)} ↔ {label(missing.target)} が未接続</span>
              <button onClick={() => setGame(restore)}>全回線を復旧</button>
            </>
          ) : active ? (
            <>
              <span>{label(active.source)} ↔ {label(active.target)}　{active.lanes}本
                {queued(active) > 0 && <b>　{queued(active)}件待ち</b>}
              </span>
              {active.lanes === 1 && <button disabled={game.points < prices.lane}
                onClick={() => expand(active.id)}>＋ 回線増設 {prices.lane} pt</button>}
              {selectedLink && <button onClick={() => cut(active.id)}>切断</button>}
            </>
          ) : (
            <span>配送待ち <b>{game.packets.length}件</b>　回線を選んで増設</span>
          )}
        </footer>
      </main>
    </GameContext.Provider>
  )
}
