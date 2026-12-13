/* Opening animation: sunrise behind the hills, then the hills part to show the page (styles in intro.css).
   Used by index.html and login.html: load it as the FIRST thing in <body>, without defer, so the page never flashes first.
   - plays once per visit on each page; any tap, key or scroll skips it; add ?intro to the address to see it again
   - skipped for "reduce motion", for links to a section (#admissions), and on the home page when arriving from another page of the site
   - <script src="intro.js" data-speed="1.4"> plays it faster (the login page does: people are there to sign in) */
(function () {
  var me = document.currentScript, root = document.documentElement;
  var speed = parseFloat(me.getAttribute("data-speed")) || 1, login = me.hasAttribute("data-login");
  var key = login ? "gehu-intro-login" : "gehu-intro", again = /[?&]intro\b/.test(location.search), play = false;
  try {
    play = again || (!sessionStorage.getItem(key) && !location.hash && (login || !root.classList.contains("entering")));
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) play = false;
    sessionStorage.setItem(key, "1");
    if (play) sessionStorage.removeItem("gehu-nav");
  } catch (e) { play = false; }
  if (!play) return;
  root.classList.remove("entering");               // the hills take the place of the page-change curtain
  root.classList.add("intro-on");
  root.style.setProperty("--in-open", 2.1 / speed + "s");

  var box = document.createElement("div"), ended = false, EV = ["pointerdown", "keydown", "wheel", "touchmove"];
  box.className = "intro"; box.id = "intro"; box.setAttribute("aria-hidden", "true");
  box.innerHTML = [
    '<div class="in-sky"></div><div class="in-sun"></div>',
    '<svg class="in-hill in-far" viewBox="0 0 1600 400" preserveAspectRatio="none"><path d="M0 96L47 130L94 150L141 141L188 162L235 157L282 125L329 127L376 110L424 120L471 122L518 147L565 144L612 143L659 153L706 144L753 145L800 166L847 159L894 183L941 214L988 240L1035 227L1082 237L1129 218L1176 197L1224 183L1271 164L1318 171L1365 157L1412 164L1459 145L1506 134L1553 140L1600 121L1600 400L0 400Z"/><path class="in-line" pathLength="1" d="M0 96L47 130L94 150L141 141L188 162L235 157L282 125L329 127L376 110L424 120L471 122L518 147L565 144L612 143L659 153L706 144L753 145L800 166L847 159L894 183L941 214L988 240L1035 227L1082 237L1129 218L1176 197L1224 183L1271 164L1318 171L1365 157L1412 164L1459 145L1506 134L1553 140L1600 121"/></svg>',
    '<svg class="in-hill in-mid" viewBox="0 0 1600 400" preserveAspectRatio="none"><path d="M0 128L62 130L123 144L185 179L246 190L308 196L369 199L431 185L492 174L554 176L615 175L677 183L738 174L800 163L862 145L923 134L985 144L1046 154L1108 169L1169 164L1231 163L1292 145L1354 127L1415 121L1477 125L1538 130L1600 122L1600 400L0 400Z"/></svg>',
    '<svg class="in-hill in-near" viewBox="0 0 1600 400" preserveAspectRatio="none"><path d="M0 152L73 149L145 139L218 128L291 122L364 126L436 134L509 136L582 134L655 138L727 143L800 163L873 180L945 189L1018 179L1091 171L1164 164L1236 165L1309 169L1382 164L1455 153L1527 146L1600 140L1600 400L0 400Z"/></svg>',
    '<div class="in-copy">',
    '<img src="img/logo-96.png" alt="" width="84" height="84">',
    '<p class="in-name"><span style="--i:0">G</span><span style="--i:1">E</span><span style="--i:2">H</span><span style="--i:3">U</span></p>',
    '<p class="in-sub">Unofficial student portal</p>',
    '<p class="in-places"><span>Dehradun</span><span>Bhimtal</span><span>Haldwani</span></p>',
    '</div>',
    '<div class="in-dev"><img src="img/hiicrow.jpg" alt="" width="52" height="52"><span>Developed by<b>Hiicrow</b></span></div>',
    '<span class="in-skip">Tap to skip</span>'
  ].join("");
  me.parentNode.insertBefore(box, me);
  if (speed !== 1 && box.getAnimations) box.getAnimations({ subtree: true }).forEach(function (a) { a.playbackRate = speed; });

  function end() {
    if (ended) return; ended = true;
    root.classList.remove("intro-on", "intro-skip"); box.remove();
    EV.forEach(function (n) { removeEventListener(n, skip); });
  }
  function skip() { root.classList.add("intro-skip"); setTimeout(end, 300); }
  EV.forEach(function (n) { addEventListener(n, skip, { passive: true }); });
  box.addEventListener("animationend", function (e) { if (e.target === box) end(); });
  setTimeout(end, 4000);                           // whatever happens, the page is never left covered
})();
