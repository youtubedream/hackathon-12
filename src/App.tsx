import { createContext, memo, useContext, useEffect, useId, useMemo, useState } from 'react'
import {
  Background, BackgroundVariant, BaseEdge, Controls, Handle, Position, ReactFlow,
  useNodesState, useReactFlow, useViewport,
  type EdgeProps, type NodeProps,
} from '@xyflow/react'
import { Building, Gift, Sleigh } from './Art'
import Grove from './Grove'
import { initial, routes, tick } from './game'

const GameContext = createContext(initial())
const portrait = window.matchMedia('(max-aspect-ratio: 1/1)')
const cellSize = 32
const snapGrid: [number, number] = [cellSize, cellSize]

// Coordinates are in grass tiles, independent of the sprite pixel size.
const places = [
  { id: 'factory', label: 'サンタの工房', wide: [0, 4], tall: [4, 0] },
  { id: 'hub', label: '仕分け所', wide: [14, 4], tall: [4, 12] },
  { id: 'red', label: '赤の家', wide: [28, 0], tall: [0, 22] },
  { id: 'green', label: '緑の家', wide: [28, 8], tall: [8, 22] },
]

function layout(tall: boolean) {
  return places.map(place => {
    const [column, row] = tall ? place.tall : place.wide
    return {
      id: place.id, type: 'place', deletable: false,
      position: { x: column * cellSize, y: row * cellSize },
      data: { label: place.label },
      sourcePosition: tall ? Position.Bottom : Position.Right,
      targetPosition: tall ? Position.Top : Position.Left,
    }
  })
}

const wideLayout = layout(false)
const tallLayout = layout(true)

function Place({ id, data, sourcePosition, targetPosition }: NodeProps) {
  const game = useContext(GameContext)
  const home = id === 'red' || id === 'green'
  const waiting = game.deliveries.filter(p => p.progress === 0 &&
    (p.leg === 'outbound' ? id === 'factory' : id === 'hub') &&
    !game.routes.some(r => r.id === p.leg)).length
  return (
    <div className={'place ' + id}>
      {id !== 'factory' && <Handle type="target" position={targetPosition ?? Position.Left} />}
      <Building id={id} />
      <span>{String(data.label)}{home && <strong>{game.totals[id]}個</strong>}</span>
      {waiting > 0 && <b>待機 {waiting}個</b>}
      {!home && <Handle type="source" position={sourcePosition ?? Position.Right} />}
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

function Trail({ id, sourceX: x, sourceY: y, targetX: endX, targetY: endY, selected }: EdgeProps) {
  const game = useContext(GameContext)
  const dx = endX - x
  const dy = endY - y
  const line = useMemo(() => rope(x, y, dx, dy), [x, y, dx, dy])
  const angle = Math.atan2(dy, dx) * 180 / Math.PI
  const length = Math.hypot(dx, dy)
  const clip = useId()
  return (
    <>
      <BaseEdge path={line} interactionWidth={32} style={{ stroke: '#30212b', strokeWidth: 12 }} />
      <g pointerEvents="none">
        <path d={line} fill="none" stroke={selected ? '#ff9631' : '#ffda91'} strokeWidth="4" />
        <g transform={`translate(${x + pixel(dx / 2)} ${y + pixel(dy / 2)})`}>
          <path fill="#30212b" d="M-6 -10h12v4h4V6H6v4H-6V6h-4V-6h4z" />
          <path fill="#e88a35" d="M-6 -6H6V6H-6z" />
          <path fill="#ffec93" d="M-6 -6h8v4h-8z" />
        </g>
      </g>
      <g pointerEvents="none" transform={`translate(${x} ${y}) rotate(${angle})`}>
        <clipPath id={clip}>
          <rect x="-4" y="-40" width={length + 8} height="80" />
        </clipPath>
        <g clipPath={`url(#${clip})`}>
          {game.deliveries.filter(p => p.leg === id && p.progress > 0).map(p => {
            // The 144px sled enters and leaves through the two ports.
            const offset = pixel((length + 144) * p.progress / 60) - 72
            return (
              <g key={p.id} transform={`translate(${offset} 0)`}>
                <Sleigh green={p.color === 'green'} frame={Math.floor((p.progress - 1) / 4)} />
              </g>
            )
          })}
        </g>
      </g>
    </>
  )
}

// Leave room for the controls and the queue above the workshop in portrait mode.
const framing = { padding: { x: .09, top: '96px', bottom: '64px' }, maxZoom: 1 } as const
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
      <Grove />
    </>
  )
})

function FitOnResize() {
  const { fitView } = useReactFlow()
  useEffect(() => {
    let frame = 0
    function resize() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => void fitView(framing))
    }
    window.addEventListener('resize', resize)
    return () => {
      window.removeEventListener('resize', resize)
      cancelAnimationFrame(frame)
    }
  }, [fitView])
  return null
}

export default function App() {
  const [game, setGame] = useState(initial)
  const [tall, setTall] = useState(portrait.matches)
  const [wideNodes, setWide, changeWide] = useNodesState(wideLayout)
  const [tallNodes, setTallNodes, changeTall] = useNodesState(tallLayout)
  const [selected, select] = useState('')
  useEffect(() => {
    const timer = window.setInterval(() => setGame(tick), 40)
    const resize = () => setTall(portrait.matches)
    portrait.addEventListener('change', resize)
    return () => {
      window.clearInterval(timer)
      portrait.removeEventListener('change', resize)
    }
  }, [])
  function disconnect(id: string) {
    setGame(g => ({ ...g, routes: g.routes.filter(r => r.id !== id) }))
    select('')
  }
  function reset() {
    setWide(wideLayout)
    setTallNodes(tallLayout)
    setGame(initial())
    select('')
  }
  const missing = routes.find(r => !game.routes.includes(r))
  const label = (id: string) => places.find(n => n.id === id)?.label
  return (
    <GameContext.Provider value={game}>
      <main>
        <header>
          <h1 className="sr-only">サンタの配送マップ</h1>
          <div className="score"><Gift />配達済み <b>{game.totals.red + game.totals.green} 個</b></div>
          <button onClick={() => setGame(g => ({ ...g, running: !g.running }))}>
            <i className={game.running ? 'pause' : 'play'} />{game.running ? '停止' : '再開'}
          </button>
          <button onClick={reset}>やり直す</button>
        </header>
        <section className="map">
          <ReactFlow key={tall ? 'tall' : 'wide'} snapToGrid snapGrid={snapGrid}
            nodes={tall ? tallNodes : wideNodes} onNodesChange={tall ? changeTall : changeWide} nodeTypes={nodeTypes}
            edges={game.routes.map(r => ({ ...r, type: 'trail', selected: selected === r.id }))}
            edgeTypes={edgeTypes} fitView fitViewOptions={framing} minZoom={.15}
            onEdgeClick={(_, edge) => select(edge.id)}
            onPaneClick={() => select('')}
            onEdgesDelete={edges => edges.forEach(e => disconnect(e.id))}
            isValidConnection={c => routes.some(r => r.source === c.source && r.target === c.target && !game.routes.includes(r))}
            onConnect={c => setGame(g => {
              const route = routes.find(r => r.source === c.source && r.target === c.target)
              return route && !g.routes.includes(route) ? { ...g, routes: [...g.routes, route] } : g
            })}>
            <Ground />
            <FitOnResize />
            <Controls orientation="horizontal" showInteractive={false} fitViewOptions={framing} />
          </ReactFlow>
        </section>
        {(selected || missing) && (
          <footer>
            {selected ? <button onClick={() => disconnect(selected)}>この航路を外す</button> :
              missing && <button onClick={() => setGame(g => ({ ...g, routes }))}>
                <span>{label(missing.source)} → {label(missing.target)} が未接続　</span>全航路を復旧
              </button>}
          </footer>
        )}
      </main>
    </GameContext.Provider>
  )
}
