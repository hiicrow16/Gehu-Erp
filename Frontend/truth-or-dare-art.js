// Truth or Dare: avatars, logo, small icons and sounds. Everything is drawn or made here, nothing is downloaded.
(function () {
  "use strict";
  // twelve night-out characters: [name, backdrop, backdrop 2, fur, inner, ears, eyes, mouth, extra]
  var WHO = [
    ["Fox", "#5b2a86", "#2a1740", "#f0803c", "#fff1e2", "point", "sly", "smirk", "bow"],
    ["Cat", "#8f2f5d", "#3b1430", "#5d5478", "#a195bd", "point", "green", "smirk", "choker"],
    ["Wolf", "#2d3f73", "#171d3a", "#8b93a8", "#e9ecf4", "point", "shades", "fang", "collar"],
    ["Bunny", "#7a2d6d", "#341335", "#f6dfe6", "#ffffff", "long", "lash", "smile", "bow"],
    ["Bear", "#6b3a2a", "#2c1715", "#9c6440", "#e3bd93", "round", "wink", "smile", "collar"],
    ["Tiger", "#234b52", "#10252b", "#f3a03a", "#fff3df", "round", "sly", "fang", "stripes"],
    ["Panda", "#4a2f7c", "#1f1538", "#f5f3f7", "#ffffff", "round", "panda", "tongue", "bow"],
    ["Owl", "#314a3b", "#14221b", "#8a6a50", "#e8d6bd", "tuft", "owl", "beak", "collar"],
    ["Devil", "#7e1d35", "#2f0b18", "#d93b52", "#ef6b78", "horn", "sly", "fang", "collar"],
    ["Angel", "#8a5a86", "#3b2542", "#f3cfae", "#f9dfc6", "halo", "lash", "smile", "curls"],
    ["Raven", "#3c3f66", "#181a30", "#4d4f78", "#7478a6", "tuft", "green", "beak", "monocle"],
    ["Koala", "#2c5570", "#132836", "#9aa3ad", "#d9dee3", "round", "shades", "smirk", "choker"]
  ];
  var n = 0;
  function avatar(i) {
    var w = WHO[i] || WHO[0], bg = w[1], bg2 = w[2], f = w[3], c = w[4], id = "av" + (++n), dark = "#1b1620", s = "";
    var ear = {
      point: '<path d="M22 46 23 17q1-3 4-1l20 16zM78 46 77 17q-1-3-4-1L53 32z" fill="' + f + '"/><path d="M27 38 28 23l11 9zM73 38 72 23l-11 9z" fill="#00000038"/>',
      long: '<path d="M34 40C24 18 27 4 34 4s11 14 10 34zM66 40C76 18 73 4 66 4S55 18 56 38z" fill="' + f + '"/><path d="M36 34c-5-13-4-23-1-23s6 10 5 22zM64 34c5-13 4-23 1-23s-6 10-5 22z" fill="#e79ab2"/>',
      round: '<circle cx="27" cy="30" r="13" fill="' + (w[0] === "Panda" ? dark : f) + '"/><circle cx="73" cy="30" r="13" fill="' + (w[0] === "Panda" ? dark : f) + '"/><circle cx="27" cy="31" r="6.500" fill="#00000030"/><circle cx="73" cy="31" r="6.500" fill="#00000030"/>',
      tuft: '<path d="M22 40Q18 24 22 16q10 4 20 14zM78 40q4-16 0-24-10 4-20 14z" fill="' + f + '"/>',
      horn: '<path d="M29 34C18 27 18 14 24 9c0 9 8 13 17 17zM71 34C82 27 82 14 76 9c0 9-8 13-17 17z" fill="#f4d9b0"/>',
      halo: '<ellipse cx="50" cy="13" rx="20" ry="5.500" fill="none" stroke="#ffd978" stroke-width="3.500"/>'
    }[w[5]];
    s += ear + '<path d="M50 24c20 0 31 13 31 29S69 82 50 82 19 69 19 53s11-29 31-29z" fill="' + f + '"/>';
    if (w[8] === "curls") s += '<path d="M19 55c-6-22 10-36 31-36s37 14 31 36c-3-10-8-17-15-19-9 4-25 4-33-1-7 4-12 10-14 20z" fill="#f2c45a"/><circle cx="20" cy="58" r="6" fill="#f2c45a"/><circle cx="80" cy="58" r="6" fill="#f2c45a"/>';
    if (w[8] === "stripes") s += '<path d="M50 25v12M41 27l2 9M59 27l-2 9M20 52l10 2M20 60l9 0M80 52l-10 2M80 60l-9 0" stroke="#4a2410" stroke-width="3.500" stroke-linecap="round"/>';
    if (w[5] !== "halo") s += w[6] === "owl" ? "" : '<path d="M50 52c13 0 20 8 20 16S62 81 50 81 30 76 30 68s7-16 20-16z" fill="' + c + '"/>';
    var eye = {
      sly: '<path d="M28 50q8-7 16 1-8 5-16-1zM72 50q-8-7-16 1 8 5 16-1z" fill="#fff"/><circle cx="37" cy="50.500" r="3.600" fill="' + dark + '"/><circle cx="63" cy="50.500" r="3.600" fill="' + dark + '"/><path d="M26 44q9-5 19 2M74 44q-9-5-19 2" stroke="' + dark + '" stroke-width="3" fill="none" stroke-linecap="round"/>',
      green: '<path d="M28 50q8-8 16 1-8 6-16-1zM72 50q-8-8-16 1 8 6 16-1z" fill="#b9e769"/><ellipse cx="37" cy="50.500" rx="1.800" ry="4" fill="' + dark + '"/><ellipse cx="63" cy="50.500" rx="1.800" ry="4" fill="' + dark + '"/>',
      shades: '<path d="M25 43h22l-2 11q-1 4-5 4h-7q-4 0-5-4zM53 43h22l-3 11q-1 4-5 4h-7q-4 0-5-4z" fill="#15121a"/><path d="M45 45h10" stroke="#15121a" stroke-width="3"/><path d="M31 46l7 8M59 46l7 8" stroke="#ffffff55" stroke-width="2.500" stroke-linecap="round"/>',
      lash: '<circle cx="37" cy="50" r="5" fill="' + dark + '"/><circle cx="63" cy="50" r="5" fill="' + dark + '"/><circle cx="38.800" cy="48" r="1.700" fill="#fff"/><circle cx="64.800" cy="48" r="1.700" fill="#fff"/><path d="M31 47l-5-4M32 44l-3-5M69 47l5-4M68 44l3-5" stroke="' + dark + '" stroke-width="2.200" stroke-linecap="round"/>',
      wink: '<circle cx="37" cy="49" r="4.600" fill="' + dark + '"/><circle cx="38.600" cy="47.300" r="1.500" fill="#fff"/><path d="M56 50q7-5 14 0" stroke="' + dark + '" stroke-width="3.400" fill="none" stroke-linecap="round"/><path d="M30 41q6-5 13-2" stroke="' + dark + '" stroke-width="2.600" fill="none" stroke-linecap="round"/>',
      panda: '<ellipse cx="35" cy="50" rx="9" ry="10" fill="' + dark + '" transform="rotate(20 35 50)"/><ellipse cx="65" cy="50" rx="9" ry="10" fill="' + dark + '" transform="rotate(-20 65 50)"/><circle cx="37" cy="49" r="3.600" fill="#fff"/><circle cx="63" cy="49" r="3.600" fill="#fff"/><circle cx="37.800" cy="49" r="1.900" fill="#000"/><circle cx="63.800" cy="49" r="1.900" fill="#000"/>',
      owl: '<circle cx="36" cy="49" r="13" fill="' + c + '"/><circle cx="64" cy="49" r="13" fill="' + c + '"/><circle cx="36" cy="49" r="7.500" fill="#f5b83d"/><circle cx="64" cy="49" r="7.500" fill="#f5b83d"/><circle cx="36" cy="49" r="4" fill="' + dark + '"/><circle cx="64" cy="49" r="4" fill="' + dark + '"/><path d="M23 39l22 5M77 39l-22 5" stroke="#4e3a2b" stroke-width="3.500" stroke-linecap="round"/>'
    }[w[6]];
    var nose = '<path d="M45 60h10q0 5-5 6-5-1-5-6z" fill="' + dark + '"/>', m = 'stroke="' + dark + '" stroke-width="2.600" fill="none" stroke-linecap="round"';
    var mouth = {
      smirk: nose + '<path d="M43 72q9 4 17-4" ' + m + "/>",
      smile: (w[5] === "halo" ? '<path d="M48 60h4" ' + m + "/>" : nose) + '<path d="M41 69q9 8 18 0" ' + m + "/>",
      fang: nose + '<path d="M40 70q10 6 20 0" ' + m + '/><path d="M44 71.500l2 5 2.200-4.200z" fill="#fff"/>',
      tongue: nose + '<path d="M41 69q9 7 18 0" ' + m + '/><path d="M50 72h7v4a3.500 3.500 0 0 1-7 0z" fill="#f0688b"/>',
      beak: '<path d="M43 57h14l-7 14z" fill="#f0a63c"/><path d="M45 62h10" stroke="#00000030" stroke-width="1.500"/>'
    }[w[7]];
    var extra = {
      bow: '<path d="M50 88 35 80v16zM50 88l15-8v16z" fill="#f0568f"/><circle cx="50" cy="88" r="4" fill="#c93a70"/>',
      collar: '<path d="M30 82l20 12 20-12 8 18H22z" fill="#f4f0f6"/><path d="M46 92h8l3 8H43z" fill="#1c1822"/>',
      choker: '<path d="M30 80q20 12 40 0l1 6q-21 12-42 0z" fill="#15121a"/><path d="M50 98s-6-4-6-7.500 4.500-4 6-1c1.500-3 6-2.500 6 1S50 98 50 98z" fill="#f0568f"/>',
      monocle: '<circle cx="63" cy="50" r="10" fill="none" stroke="#ffd978" stroke-width="2.500"/><path d="M72 55q4 14 0 26" stroke="#ffd978" stroke-width="1.600" fill="none"/>'
    }[w[8]] || "";
    return '<svg class="av" viewBox="0 0 100 100" role="img" aria-label="' + w[0] + '"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1"><stop stop-color="' + bg + '"/><stop offset="1" stop-color="' + bg2 + '"/></linearGradient><clipPath id="' + id + 'c"><circle cx="50" cy="50" r="50"/></clipPath></defs><g clip-path="url(#' + id + 'c)"><rect width="100" height="100" fill="url(#' + id + ')"/><path d="M14 104q3-24 36-24t36 24z" fill="' + f + '"/><path d="M14 104q3-24 36-24t36 24z" fill="#00000030"/>' + s + eye + mouth + extra + "</g></svg>";
  }
  var H = "M12 21S3 15.500 3 8.700C3 5.500 5.300 3.500 7.700 3.500c1.900 0 3.400 1.100 4.300 2.700.9-1.600 2.400-2.700 4.300-2.700 2.400 0 4.700 2 4.700 5.200C21 15.500 12 21 12 21z";
  var ic = function (p, x) { return '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"' + (x || "") + ">" + p + "</svg>"; };
  var ICON = {
    heart: '<svg class="ht" viewBox="0 0 24 24" aria-hidden="true"><path d="' + H + '"/></svg>',
    sound: ic('<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>'), mute: ic('<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5"/>'),
    out: ic('<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 8l-4 4 4 4M6 12h9"/>'), x: ic('<path d="M6 6l12 12M18 6 6 18"/>'), back: ic('<path d="M15 5l-7 7 7 7"/>'),
    gear: ic('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.200"/><circle cx="9" cy="17" r="2.200"/>'), lock: ic('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
    copy: ic('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4V5a1 1 0 0 1 1-1h10v1"/>'), share: ic('<path d="M12 15V4M8 7.500 12 3.500l4 4M6 11H5v9h14v-9h-1"/>'), flag: ic('<path d="M6 21V4h11l-2 4 2 4H6"/>'),
    plus: ic('<path d="M12 5v14M5 12h14"/>'), cards: ic('<rect x="8" y="4" width="11" height="15" rx="2"/><path d="M5 7.500 4 18a2 2 0 0 0 1.800 2.200l7 .6"/>'), crown: '<svg class="cr" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7l5 4 4-7 4 7 5-4-2 12H5z"/></svg>'
  };
  var LOGO = '<svg class="logo" viewBox="0 0 132 96" role="img" aria-label="HIICROW Truth or Dare"><defs><linearGradient id="lgA" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#a77bff"/><stop offset="1" stop-color="#5d2fb0"/></linearGradient><linearGradient id="lgB" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ff7aa8"/><stop offset="1" stop-color="#c32d58"/></linearGradient></defs>' +
    '<g transform="rotate(-11 46 52)"><rect x="17" y="12" width="54" height="74" rx="9" fill="url(#lgA)"/><rect x="21.500" y="16.500" width="45" height="65" rx="6" fill="none" stroke="#fff" stroke-opacity=".35"/><text x="44" y="64" text-anchor="middle" font-family="Newsreader,Georgia,serif" font-weight="600" font-size="42" fill="#fff">T</text></g>' +
    '<g transform="rotate(11 88 52)"><rect x="61" y="12" width="54" height="74" rx="9" fill="url(#lgB)"/><rect x="65.500" y="16.500" width="45" height="65" rx="6" fill="none" stroke="#fff" stroke-opacity=".35"/><text x="88" y="64" text-anchor="middle" font-family="Newsreader,Georgia,serif" font-weight="600" font-size="42" fill="#fff">D</text></g>' +
    '<path transform="translate(52 60) scale(1.200)" d="' + H + '" fill="#fff"/></svg>';

  /* ---- sounds: short soft notes, made on the spot ---- */
  var ctx = null, on = true; try { on = localStorage.getItem("tod:mute") !== "1"; } catch (e) { /* fine */ }
  function wake() { if (!on) return null; try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state !== "running") ctx.resume(); } catch (e) { return null; } return ctx.state === "running" ? ctx : null; }
  function tone(f, t, d, v, type, to) { var c = ctx, o = c.createOscillator(), g = c.createGain(), a = c.currentTime + t; o.type = type || "sine"; o.frequency.setValueAtTime(f, a); if (to) o.frequency.exponentialRampToValueAtTime(to, a + d); g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(v, a + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, a + d); o.connect(g).connect(c.destination); o.start(a); o.stop(a + d + 0.03); }
  var TUNE = {
    tick: function () { tone(1150, 0, 0.035, 0.05, "triangle"); }, pick: function () { [392, 523, 659, 784].forEach(function (f, i) { tone(f, i * 0.075, 0.38, 0.09, "triangle"); }); },
    flip: function () { tone(260, 0, 0.16, 0.07, "triangle", 620); tone(880, 0.14, 0.4, 0.05); }, done: function () { tone(659, 0, 0.25, 0.08, "triangle"); tone(988, 0.1, 0.5, 0.08, "triangle"); },
    heart: function () { tone(330, 0, 0.5, 0.11, "triangle", 110); tone(90, 0.06, 0.45, 0.14); }, join: function () { tone(587, 0, 0.18, 0.05); tone(880, 0.09, 0.3, 0.05); }, leave: function () { tone(587, 0, 0.18, 0.04); tone(392, 0.1, 0.3, 0.04); },
    start: function () { [262, 330, 392, 523].forEach(function (f, i) { tone(f, i * 0.1, 0.7, 0.08, "triangle"); }); }, turn: function () { tone(784, 0, 0.2, 0.08, "triangle"); tone(1047, 0.14, 0.45, 0.08, "triangle"); }
  };
  window.TOD = { avatar: avatar, names: WHO.map(function (w) { return w[0]; }), tint: WHO.map(function (w) { return w[1]; }), ICON: ICON, LOGO: LOGO, play: function (k) { if (wake()) TUNE[k](); }, wake: wake, get sound() { return on; }, set sound(v) { on = v; try { localStorage.setItem("tod:mute", v ? "0" : "1"); } catch (e) { /* fine */ } if (v) wake(); } };
})();
