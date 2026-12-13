/* Haldwani Drive: what there is to eat on campus and where. Prices are made up for the game, not real canteen prices.
   hunger: how much of the hunger bar it fills. health, stamina: a little extra. way: how you take it. */
(function () {
  "use strict";
  var D = window.HDcampus; if (!D) return;
  var ITEMS = {
    samosa: { n: "Samosa", p: 20, hunger: 15, way: "eat" },
    sandwich: { n: "Sandwich", p: 50, hunger: 35, way: "eat" },
    burger: { n: "Burger", p: 60, hunger: 40, way: "eat" },
    maggi: { n: "Maggi", p: 40, hunger: 30, way: "eat" },
    momos: { n: "Momos", p: 60, hunger: 38, way: "eat" },
    thali: { n: "Thali", p: 100, hunger: 70, health: 10, way: "eat" },
    patty: { n: "Veg patty", p: 25, hunger: 18, way: "eat" },
    cake: { n: "Cake slice", p: 45, hunger: 22, stamina: 20, way: "eat" },
    tea: { n: "Tea", p: 15, hunger: 10, stamina: 15, way: "drink" },
    coffee: { n: "Coffee", p: 25, hunger: 10, stamina: 35, way: "drink" },
    cold: { n: "Cold drink", p: 40, hunger: 12, stamina: 30, way: "drink" },
    water: { n: "Drinking water", p: 0, hunger: 2, stamina: 10, way: "drink" }
  };
  var A = D.A, L = D.L, FULL = ["samosa", "sandwich", "burger", "maggi", "momos", "thali", "tea", "coffee", "cold", "water"];
  // at: where you stand, a: which way you face, r: how close is close enough
  var COUNTERS = [];
  function counter(id, n, p, a, items) { COUNTERS.push({ id: id, n: n, x: p[0], y: p[1], z: 0, a: a, items: items }); }
  [104, 110.5, 117].forEach(function (y, i) { counter("canteen" + i, "Canteen", L(16.35, y), A, FULL); });
  counter("kitchen", "Canteen kitchen", L(3.5, 123.95), A + Math.PI / 2, ["thali", "maggi", "momos", "samosa", "tea", "water"]);
  counter("cafe", "Cafe", L(5, 161.2), A + Math.PI / 2, ["sandwich", "burger", "patty", "cake", "tea", "coffee", "cold", "water"]);
  counter("nescafe", "Nescafe", [364.4, 10564.2], -Math.PI / 2, ["coffee", "tea", "cold", "maggi", "sandwich"]);
  counter("tuck", "Tuck shop", [270.4, 10655], Math.PI, ["samosa", "patty", "cold", "tea", "water"]);
  counter("bakery", "Bakery", [714.5, 10577.3], 0, ["patty", "cake", "sandwich", "burger", "coffee", "cold"]);
  window.HDfood = { items: ITEMS, counters: COUNTERS };
})();
