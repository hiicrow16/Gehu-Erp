// Hiicrow Fitness Phase C on the activity page: charts of speed, heart rate, power and cadence (one cursor
// across all of them, by mouse, touch or arrow keys), time in zones, best power and per-km splits.
// The numbers all come from the server (GET /activities/:id/analysis); this only draws them.
(function () {
  "use strict";
  var F = window.Fit; if (!F || !F.fmt) return;
  var $ = F.$, esc = F.esc, fmt = F.fmt;
  var CH = [
    { k: "speed", name: "Speed", unit: "km/h", mul: 3.6, cls: "c-speed" },
    { k: "hr", name: "Heart rate", unit: "bpm", cls: "c-hr" },
    { k: "watts", name: "Power", unit: "W", cls: "c-watts" },
    { k: "cad", name: "Cadence", unit: "", cls: "c-cad" },
  ];
  var W = 640, H = 96, PL = 40, PR = 8;
  var HR_NAMES = ["Easy", "Endurance", "Tempo", "Threshold", "Maximum"];
  var PW_NAMES = ["Recovery", "Endurance", "Tempo", "Threshold", "VO2 max", "Anaerobic", "Sprint"];
  var BEST_NAMES = { 5: "5 seconds", 60: "1 minute", 300: "5 minutes", 1200: "20 minutes", 3600: "1 hour" };

  F.analysis = function (a) {
    var box = $("[data-analysis]"); if (!box || a.archived) return;
    if (!a.track && !a.sensors) return; // added by hand: nothing to chart
    F.api("GET", "/activities/" + a.id + "/analysis").then(function (d) {
      if (!box.isConnected || !d.success) return;
      var x = d.analysis, html = "";
      if (x.series && CH.some(function (c) { return x.series[c.k]; })) html += charts(a, x);
      if (x.zones) html += zones(a, x);
      if (x.powerBests) html += bests(x.powerBests);
      if (x.splits && x.splits.length > 1) html += splits(a, x.splits);
      if (x.hidden) html += '<div class="card flat small muted">' + esc(F.nameOf(a.owner)) + " keeps heart rate and power private.</div>";
      box.innerHTML = html;
      if (x.series) wire(box, a, x);
    });
  };

  /* ---------------- charts ---------------- */
  function pathOf(vals, lo, hi, n) {
    var s = "", pen = false;
    vals.forEach(function (v, i) {
      if (v === null || v === undefined) { pen = false; return; }
      var X = PL + (i / Math.max(1, n - 1)) * (W - PL - PR), Y = 6 + (1 - (v - lo) / (hi - lo || 1)) * (H - 14);
      s += (pen ? "L" : "M") + X.toFixed(1) + " " + Y.toFixed(1); pen = true;
    });
    return s;
  }
  function charts(a, x) {
    var s = x.series, n = s.t.length, out = "";
    CH.forEach(function (c) {
      var v = s[c.k]; if (!v) return;
      var vals = v.map(function (y) { return y === null ? null : y * (c.mul || 1); }), real = vals.filter(function (y) { return y !== null; });
      if (real.length < 2) return;
      var lo = Math.min.apply(0, real), hi = Math.max.apply(0, real);
      if (c.k === "speed" || c.k === "watts" || c.k === "cad") lo = 0;
      if (hi - lo < 5) hi = lo + 5;
      var unit = c.k === "cad" ? (a.sensors && a.sensors.cad && a.sensors.cad.unit) || "" : c.unit;
      out += '<div class="an-chart ' + c.cls + '" data-ch="' + c.k + '"><div class="an-head"><b>' + c.name + '</b> <span class="faint small">' + esc(unit) + '</span><span class="an-val" data-val="' + c.k + '"></span></div>' +
        '<svg viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" aria-hidden="true"><path class="ln" d="' + pathOf(vals, lo, hi, n) + '"/>' +
        '<line class="cur" x1="-10" x2="-10" y1="0" y2="' + H + '"/></svg>' +
        '<span class="an-ax an-hi">' + Math.round(hi) + '</span><span class="an-ax an-lo">' + Math.round(lo) + "</span></div>";
    });
    if (!out) return "";
    var end = s.d ? fmt.dist(s.d[n - 1]) : "";
    return '<div class="card an-card"><div class="spread"><h2 style="margin:0">Analysis</h2><span class="small faint" data-anpos>Move over a chart to read it</span></div>' +
      '<div class="an-wrap" tabindex="0" role="group" aria-label="Charts over time. Use the arrow keys to move along.">' + out +
      '<div class="an-foot small faint"><span>0:00</span><span>' + esc(fmt.dur(s.t[n - 1])) + (end ? " · " + esc(end) : "") + "</span></div></div>" +
      (a.source === "gps" ? '<p class="small faint" style="margin:8px 0 0">Speed is from the GPS, smoothed over a few seconds.</p>' : "") + "</div>";
  }
  function wire(box, a, x) {
    var wrap = $(".an-wrap", box); if (!wrap) return;
    var s = x.series, n = s.t.length, at = -1, pos = $("[data-anpos]", box);
    var show = function (i) {
      at = Math.max(0, Math.min(n - 1, i));
      var X = PL + (at / Math.max(1, n - 1)) * (W - PL - PR);
      box.querySelectorAll(".an-chart line.cur").forEach(function (l) { l.setAttribute("x1", X); l.setAttribute("x2", X); });
      CH.forEach(function (c) {
        var el = $('[data-val="' + c.k + '"]', box); if (!el || !s[c.k]) return;
        var v = s[c.k][at];
        el.textContent = v === null ? "–" : c.k === "speed" ? (fmt.PACE[a.sport] ? fmt.pace(v) : fmt.kmh(v)) : v + (c.k === "hr" ? " bpm" : c.k === "watts" ? " W" : "");
      });
      pos.textContent = fmt.dur(s.t[at]) + (s.d ? " · " + fmt.dist(s.d[at]) : "");
    };
    var fromEvent = function (e) {
      var svg = $("svg", wrap), r = svg.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * W;
      show(Math.round(((px - PL) / (W - PL - PR)) * (n - 1)));
    };
    wrap.addEventListener("pointermove", fromEvent);
    wrap.addEventListener("pointerdown", fromEvent);
    wrap.addEventListener("keydown", function (e) {
      var step = e.shiftKey ? 10 : 1;
      if (e.key === "ArrowRight") { e.preventDefault(); show(at < 0 ? 0 : at + step); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); show(at < 0 ? n - 1 : at - step); }
      else if (e.key === "Home") { e.preventDefault(); show(0); }
      else if (e.key === "End") { e.preventDefault(); show(n - 1); }
    });
  }

  /* ---------------- zones and best power ---------------- */
  function bars(list, names, unit) {
    var total = list.reduce(function (t, z) { return t + z.sec; }, 0) || 1;
    return '<div class="zones">' + list.map(function (z, i) {
      var pc = Math.round((z.sec / total) * 100);
      return '<div class="zone z' + (i + 1) + '"><span class="zn">Z' + z.zone + " " + names[i] + '<span class="faint"> ' + (z.to === null ? z.from + "+" : z.from + "–" + z.to) + " " + unit + '</span></span><span class="zb"><i style="width:' + pc + '%"></i></span><span class="zt">' + esc(fmt.dur(z.sec)) + ' <span class="faint">' + pc + "%</span></span></div>";
    }).join("") + "</div>";
  }
  function zones(a, x) {
    var z = x.zones, sn = a.sensors || {}, out = "";
    if (sn.hr) {
      if (z.hr && z.hr.list) out += "<h3>Heart-rate zones</h3>" + bars(z.hr.list, HR_NAMES, "bpm") +
        '<p class="small faint">From a max heart rate of ' + z.hr.max + " bpm" + (z.hr.estimated ? ", estimated from your birth year (220 − age). Set your real one in Settings for better zones." : ", from your settings.") + "</p>";
      else out += '<p class="small muted">Add your max heart rate or birth year in <a href="/fitness/settings?tab=fitness" data-link>Settings</a> to see time in heart-rate zones.</p>';
    }
    if (sn.watts) {
      if (z.power && z.power.list) out += "<h3>Power zones</h3>" + bars(z.power.list, PW_NAMES, "W") + '<p class="small faint">From your FTP of ' + z.power.ftp + " W.</p>";
      else out += '<p class="small muted">Add your FTP in <a href="/fitness/settings?tab=fitness" data-link>Settings</a> to see time in power zones.</p>';
    }
    return out ? '<div class="card an-zones"><h2 style="margin-top:0">Zones</h2>' + out + "</div>" : "";
  }
  function bests(b) {
    return '<div class="card"><h2 style="margin-top:0">Best power</h2><div class="stat-grid">' + Object.keys(b).map(function (k) { return "<div><span>" + BEST_NAMES[k] + "</span><b>" + b[k] + " W</b></div>"; }).join("") + "</div></div>";
  }

  /* ---------------- splits ---------------- */
  function splits(a, list) {
    var pace = fmt.PACE[a.sport], has = function (k) { return list.some(function (s) { return s[k] !== null && s[k] !== undefined; }); };
    var cols = [["hr", "HR"], ["watts", "Power"], ["cad", "Cadence"]].filter(function (c) { return has(c[0]); });
    var speeds = list.map(function (s) { return s.movingSec ? s.distanceM / s.movingSec : 0; }), top = Math.max.apply(0, speeds) || 1;
    var fastest = list.length > 2 ? speeds.indexOf(Math.max.apply(0, speeds.filter(function (v, i) { return list[i].distanceM >= 900; }))) : -1;
    return '<div class="card"><h2 style="margin-top:0">Splits</h2><div class="tbl-scroll"><table class="split-table"><thead><tr><th>Km</th><th>' + (pace ? "Pace" : "Speed") + '</th><th class="sbar-h"></th><th>Climb</th>' +
      cols.map(function (c) { return "<th>" + c[1] + "</th>"; }).join("") + "</tr></thead><tbody>" +
      list.map(function (s, i) {
        var sp = speeds[i];
        return "<tr" + (i === fastest ? ' class="best"' : "") + "><td>" + (s.distanceM < 990 ? (s.distanceM / 1000).toFixed(2) : s.n) + "</td><td><b>" + esc(sp ? (pace ? fmt.pace(sp) : fmt.kmh(sp)) : "–") + "</b></td>" +
          '<td class="sbar"><i style="width:' + Math.round((sp / top) * 100) + '%"></i></td><td>' + (s.elevM === null ? "–" : (s.elevM > 0 ? "+" : "") + s.elevM + " m") + "</td>" +
          cols.map(function (c) { return "<td>" + (s[c[0]] === null ? "–" : s[c[0]]) + "</td>"; }).join("") + "</tr>";
      }).join("") + "</tbody></table></div>" + (fastest >= 0 ? '<p class="small faint" style="margin:8px 0 0">Highlighted: the fastest full kilometre. Times are moving time.</p>' : "") + "</div>";
  }
})();
