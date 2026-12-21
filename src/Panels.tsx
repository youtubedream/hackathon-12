import { useEffect, useRef, useState } from 'react'
import { Building, Gift, Icon, Letter } from './Art'
import {
  addRouter, addSanta, areas, buyProtection, counts, deadline, demand, label, nextThreat,
  prices, protections, reward, tickMs, wishes, type Area, type Game, type Wish,
} from './game'

export type Panel = 'shop' | 'security' | 'menu' | 'end'
type Props = {
  game: Game
  panel: Panel
  close: () => void
  apply: (game: Game, selected?: string) => void
  reset: () => void
}

export function Toolbar({ game, open }: { game: Game; open: (panel: Panel) => void }) {
  const { received, delivered } = counts(game)
  const threat = nextThreat(game)
  const atRisk = game.security < threat.level && threat.seconds <= 15
  return (
    <header>
      <h1 className="sr-only">サンタの配送マップ</h1>
      <button onClick={() => open('shop')} aria-label="設備を購入">
        <Icon name="shop" />設備<span>を購入</span>
      </button>
      <button aria-label={'セキュリティ Lv.' + game.security} className={atRisk ? 'risk' : ''}
        onClick={() => open('security')}>
        <Icon name="shield" /><span>セキュリティ</span>Lv.{game.security}
      </button>
      <div className="score">
        <Icon name="coin" /><b>{game.points} pt</b>
        <Icon name="heart" /><span>評判</span><b className={game.reputation <= 30 ? 'critical' : ''}>{game.reputation}</b>
        <Letter /><span>手紙受信</span><b>{received} 通</b>
        <Gift /><span>配達済み</span><b>{delivered} 個</b>
      </div>
      <button aria-label={game.running ? 'メニュー' : '停止中 メニュー'}
        aria-haspopup="dialog" aria-keyshortcuts="Escape" onClick={() => open('menu')}>
        {!game.running && '停止中'}
        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
          <path d="M0 1h16v3H0zM0 7h16v3H0zM0 13h16v3H0z" />
        </svg>
        <kbd>Esc</kbd>
      </button>
      <div className="alerts">
        {atRisk && <button className="risk" onClick={() => open('security')}>
          あと{threat.seconds}秒で防御判定　必要 Lv.{threat.level}
        </button>}
        <div role="status">
          {game.notice && game.notice.until > game.elapsed &&
            <strong className={game.notice.warning ? 'warning' : ''}>{game.notice.text}</strong>}
        </div>
      </div>
    </header>
  )
}

function Shop({ game, apply }: Pick<Props, 'game' | 'apply'>) {
  const [router, setRouter] = useState(game.routers[0])
  const buyRouter = (targets: readonly Area[]) => apply(addRouter(game, targets), 'router-' + game.nextRouter)
  const buySanta = (job: Wish) => apply(addSanta(game, job, router), 'santa-' + (game.santas.length + 1))
  return (
    <>
      <p>配達1件で +{reward} pt。購入した設備はドラッグで移動できます。</p>
      <h3>専門サンタ <small>1人 {prices.santa} pt</small></h3>
      <div className="products">
        {(['console', 'toy'] as const).map(job => (
          <button key={job} disabled={game.points < prices.santa} onClick={() => buySanta(job)}>
            <Icon name={job} /><strong>{wishes[job]}サンタ</strong>
            <small>稼働 {game.santas.filter(s => s.job === job).length}人 ・
              需要 {game.packets.filter(p => p.home.wish === job).length}件</small>
          </button>
        ))}
      </div>
      <label>サンタの接続先
        <select value={router} onChange={e => setRouter(e.target.value)}>
          {game.routers.map(id => <option key={id} value={id}>{label(id)}</option>)}
        </select>
      </label>
      <h3><Building id="hub" />ルーター <small>1台 {prices.router} pt</small></h3>
      <p>全サンタから選んだエリアへの経路を追加します。</p>
      <div className="products routers">
        {areas.map(area => <button key={area} disabled={game.points < prices.router}
          onClick={() => buyRouter([area])}>{label(area)}</button>)}
        <button disabled={game.points < prices.router} onClick={() => buyRouter(areas)}>両方</button>
        <button disabled={game.points < prices.router} onClick={() => buyRouter([])}>手動配線</button>
      </div>
      <p>マップの回線を選ぶと、{prices.lane} ptで同時に運べる数を2倍にできます。</p>
    </>
  )
}

function Security({ game, apply }: Pick<Props, 'game' | 'apply'>) {
  const threat = nextThreat(game)
  const item = protections[game.security]
  const added = demand(counts(game).delivered, game.security + 1) - game.homes.length
  return (
    <>
      <p>全サンタ共通の防御レベルです。強化すると依頼が増えます。</p>
      <div className="protection">
        {protections.map((step, i) => (
          <div key={step.name} className={i === game.security ? 'current' : ''}>
            <b>{i + 1}</b>
            <div>
              <strong>{step.name}</strong> <small>{step.reference}</small>
              <p>{step.detail}</p>
            </div>
            <strong>{i < game.security ? '導入済' : step.cost + ' pt'}</strong>
          </div>
        ))}
      </div>
      <p>次の防御判定まで {threat.seconds}秒。Lv.{threat.level} 未満なら評判が12下がります。</p>
      {item ? <button className="primary" disabled={game.points < item.cost}
        onClick={() => apply(buyProtection(game))}>
        Lv.{game.security + 1} に強化　{item.cost} pt（家 +{added}軒）
      </button> : <strong>すべての対策を導入しました。</strong>}
    </>
  )
}

export function GamePanel(props: Props) {
  const { game, panel, close, apply, reset } = props
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  const title = { shop: '設備を購入', security: 'セキュリティ', menu: 'メニュー', end: 'ゲームオーバー' }[panel]
  return (
    <dialog className="game-menu" ref={dialog} aria-labelledby="panel-title"
      onCancel={e => { e.preventDefault(); if (panel !== 'end') close() }}
      onClick={e => { if (panel !== 'end' && e.target === e.currentTarget) close() }}>
      <div className="panel-body">
        <h2 id="panel-title">
          {panel === 'shop' ? <Icon name="shop" /> : panel === 'security' ? <Icon name="shield" /> : <Gift />}
          {title}
          {(panel === 'shop' || panel === 'security') && <small><Icon name="coin" />{game.points} pt</small>}
          {panel !== 'end' && <button className="close" aria-label="閉じる" onClick={close}>×</button>}
        </h2>
        {panel === 'shop' && <Shop {...props} />}
        {panel === 'security' && <Security {...props} />}
        {panel === 'menu' && <>
          <p>家の吹き出しが欲しい品です。手紙（リクエスト）を受け取った専門サンタ（サーバー）が、プレゼント（パケット）を1件ずつ用意します。</p>
          <p>赤い回線は混雑中。設備を増やし、端子をドラッグして経路をつなぎましょう。配達実績と防御レベルに応じて家が増えます。</p>
          <p>赤い家名は遅延の警告です。依頼から{deadline * tickMs / 1000}秒経過するごとに評判 −5、通信中の切断で1件につき −6、防御不足で −12。評判が0になると終了です。</p>
          <button className="primary" onClick={() => apply({ ...game, running: !game.running })}>
            {game.running ? '停止' : '再開'}
          </button>
        </>}
        {panel === 'end' && <>
          <p>評判が0になり、配送を終了しました。</p>
          <h3>配達完了 {counts(game).delivered}件　獲得 {counts(game).delivered * reward} pt</h3>
          <p>配送遅延 {game.delays}件 ・ パケットロス {game.losses}件 ・ 防御失敗 {game.incidents}回</p>
          <p>{game.notice?.text}</p>
        </>}
        {(panel === 'menu' || panel === 'end') && <button onClick={reset}>やり直す</button>}
      </div>
    </dialog>
  )
}
