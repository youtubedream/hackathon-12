// Plays the world the way the advice on the screen leads: mend what is broken,
// then what holds the orders up, then the next place, then the night.
const W = require("../world.js");

function player(net) {
  const s = net.s;
  const cure = () => {
    const cut = s.lines.find((l) => l.cut && !l.cut.call);
    if (cut && net.repair(cut.id)) return "repair";
    const known = net.towns.filter((t) => net.pop(t.id) || s.first["t" + t.id]);
    const sick = known.map((t) => ({ t, d: net.diagnose(t.id) }))
      .filter(({ t, d }) => (d.ok ? !s.tech.auto && ["make", "full"].includes(d.code) && net.pending(t.id).all > 30 + (s.act[t.id] || 0) * 1.5 : true))
      .sort((a, b) => Number(a.d.ok) - Number(b.d.ok) || (s.act[b.t.id] || 0) - (s.act[a.t.id] || 0));
    for (const { t, d } of sick) {
      const way = net.remedy(d);
      if (way) return way.go() ? "cure " + d.code + " " + t.name : "saving for " + way.text;
    }
    return null;
  };
  const learn = () => {
    const g = net.gates().find((v) => v.open && !v.done && net.can(v.price * 1.2));
    return g && net.buyTech(g.id) ? "research " + g.id : null;
  };
  const grow = () => {
    const next = net.goal();
    if (!next?.way.next) return null;
    return net.advance(next.way, next.town.id) ? "toward " + next.town.name : null;
  };
  // Enough of everything for nine o'clock, and a second way for big regions.
  const arm = () => {
    if (net.prepare().some((v) => !v.stuck)) return net.equip() ? "equip" : "saving";
    const way = net.detour(), step = way?.steps.find((v) => !v.done);
    if (!way || (way.weak && way.weak.homes <= W.SMALL)) return "ready";
    return step && !step.error && step.go() ? "second way" : "laying";
  };
  return () => cure() || learn() || (net.coverage().full ? arm() : grow());
}

// From the first town to the morning of the 25th.
function voyage(seed, { limit = 3000 } = {}) {
  const net = W.create(seed), act = player(net), marks = {};
  let said = "", sec = 0, night = false;
  for (; sec < limit && !s(net).done; sec += 2) {
    for (let i = 0; i < 2 / W.DT; i++) net.tick();
    said = act();
    const homes = Object.values(net.s.act).reduce((a, b) => a + b, 0);
    for (const n of [64, 512, 4096, 32768, 262144]) if (homes >= n * 0.98) marks[n] ??= sec;
    if (net.coverage().full) marks.cover ??= sec;
    if (said === "ready" && !night) {
      marks.eve = sec;
      night = !!net.begin();
    }
  }
  return { net, marks, sec, said };
}
const s = (net) => net.s.event || {};
module.exports = { player, voyage };
