"use strict";
// The numbers a player reads. PPS is presents delivered per second of game
// time, yen is the balance that pays for everything. Both grow by steps of 1,000.
const Units = (() => {
  const steps = ["", "k", "M", "G", "T"];
  function scale(n, digits = 2, floor = false) {
    let v = Math.max(0, n),
      i = 0;
    while (v >= 1000 && i < steps.length - 1) (v /= 1000), i++;
    const k = 10 ** digits;
    v = (floor ? Math.floor(v * k + 1e-6) : Math.round(v * k)) / k;
    // 999.999 rounds up into the next unit, never to "1,000 PPS".
    if (v >= 1000 && i < steps.length - 1) (v /= 1000), i++;
    return [v.toLocaleString("en-US", { maximumFractionDigits: digits }), steps[i]];
  }
  const text = (unit, floor) => (n, digits) => {
    const [v, step] = scale(n, digits, floor);
    return v + " " + step + unit;
  };
  // A balance is rounded down, so that it never promises more than there is.
  const plain = (floor) => (n) => scale(n, 2, floor).join("");
  const amount = plain(false),
    held = plain(true);
  // As a tag for prices on the screen, in words for labels read aloud.
  const yen = (n, sign = "") => `<span class="yen">${sign}${amount(n)} <abbr>yen</abbr></span>`;
  return { scale, pps: text("PPS"), bits: text("bps"), amount, held, yen, words: (n) => amount(n) + " yen" };
})();
if (typeof module !== "undefined") module.exports = Units;
