import pine from './sprites/pine.png'
import holly from './sprites/holly.png'
import frost from './sprites/frost.png'

const trees = { pine, holly, frost }
type Plant = [keyof typeof trees, number, number]

const groups: Plant[][] = [
  [['pine', 12, -12], ['holly', 152, 4], ['frost', 80, 0], ['holly', -8, 48], ['pine', 36, 44]],
  [['holly', 0, 8], ['pine', 44, -12], ['frost', 112, 4], ['holly', 72, 48]],
  [['pine', 56, 8], ['holly', 16, 36], ['frost', 116, 28], ['pine', 64, 68], ['holly', 172, 60]],
  [['holly', 0, 56], ['pine', 48, 20], ['holly', 108, 44], ['frost', 144, 4], ['pine', 88, 80]],
]

export default function Grove() {
  return (
    <div className="groves" aria-hidden>
      {groups.map((group, i) =>
        <div key={i} className="grove">
          {group.map(([kind, left, top]) =>
            <img key={left} src={trees[kind]} alt="" style={{ left, top, width: kind === 'holly' ? 64 : 88 }} />
          )}
        </div>
      )}
    </div>
  )
}
