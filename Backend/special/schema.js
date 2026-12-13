// What can be edited, with starter words. The admin editor draws its forms from this, and the server uses the
// same description to check what is saved. In any text, {her}, {me}, {nick} and {mynick} become the names from Settings.
// Field: { k, label, t, d }   t: text | long | num | bool | choice | photo | music | list
const text = (k, label, d, hint) => ({ k, label, t: "text", d, hint });
const long = (k, label, d, hint) => ({ k, label, t: "long", d, hint });
const num = (k, label, d, min, max, hint) => ({ k, label, t: "num", d, min, max, hint });
const photo = (k, label) => ({ k, label, t: "photo", d: "" });
const list = (k, label, one, of, d, min = 1, max = 20) => ({ k, label, t: "list", one, of, d, min, max });
const choice = (k, label, options, d) => ({ k, label, t: "choice", options, d });
const act = (k, label, fields) => ({ k, label, activity: true, fields });
const part = (k, label, fields) => ({ k, label, fields });

const look = part("general", "General", [
  choice("difficulty", "Game difficulty", ["easy", "normal", "hard"], "easy"),
  { k: "music", label: "Background music", t: "music", d: "", hint: "Leave empty for the built-in music box. It only plays after she turns it on." },
  list("funny", "Random funny messages", "Message", [text("text", "Message", "")], [], 0),
]);
const withFunny = (lines) => ({ ...look, fields: look.fields.map((f) => (f.k === "funny" ? { ...f, d: lines.map((t) => ({ text: t })) } : f)) });

const options = (n) => list("options", "Answers", "Answer", [text("text", "Answer", ""), text("reaction", "Reaction", "")], [], 2, n || 5);

const settings = [
  part("people", "Names and date", [
    text("her", "Her name", ""), text("nick", "Her nickname", ""), text("me", "Your name", ""), text("mynick", "Your nickname", ""),
    { k: "birthday", label: "Her birthday", t: "date", d: "" },
  ]),
  part("links", "Links", [
    choice("defaultExpiry", "Default link expiry", ["5m", "15m", "30m", "1h", "3h", "6h", "12h", "24h", "2d", "7d", "30d"], "24h"),
    num("sessionHours", "Hours one visit stays open in her browser", 168, 1, 720, "Refreshing in this time is not a new visit. It never outlives the link."),
  ]),
];

const proposal = [
  withFunny(["Professional heart thief detected.", "Warning: smiling may occur.", "Someone is nervous. Hint: it's {me}.", "You're doing amazing, by the way."]),
  part("opening", "Opening screen", [
    text("title", "Title", "Hey You! 👀"),
    long("text", "Text", "I have something really important to ask you…\n\nBut first, you need to complete a few little missions."),
    text("button", "Button", "Start Journey"),
  ]),
  act("quiz", "Mission 1: How well do you know me?", [
    text("title", "Title", "How well do you know me?"),
    list("questions", "Questions", "Question", [
      text("q", "Question", ""),
      list("options", "Answers", "Answer", [text("text", "Answer", ""), { k: "right", label: "Right answer", t: "bool", d: false }, text("reaction", "Reaction", "")], [], 2, 5),
    ], [
      { q: "Who is more dramatic?", options: [{ text: "Me, obviously", right: true, reaction: "Finally, some honesty." }, { text: "You", right: false, reaction: "Excuse me? I have never been dramatic in my ENTIRE LIFE." }] },
      { q: "Who gets angry first?", options: [{ text: "Me", right: true, reaction: "Correct. And still cute while doing it." }, { text: "You", right: false, reaction: "I'm calm. I'm so calm. Try again." }] },
      { q: "Who falls asleep while chatting?", options: [{ text: "You, mid-sentence", right: false, reaction: "I was resting my eyes. For eight hours." }, { text: "Me, every time", right: true, reaction: "“I'm not sleepy”, she said. And was never heard from again." }] },
      { q: "Who is the bigger troublemaker?", options: [{ text: "Me", right: true, reaction: "Proud of it too, I see." }, { text: "You", right: false, reaction: "I learnt from the best." }] },
      { q: "Who misses the other person more?", options: [{ text: "Me", right: false, reaction: "Sweet. But no. Nobody beats me at this." }, { text: "You", right: true, reaction: "Yes. By a lot. It's not even close." }] },
    ]),
    text("reward", "Reward message", "You know me scarily well."),
  ]),
  act("hearts", "Mission 2: Collect the hearts", [
    text("title", "Title", "Catch my heart"), num("target", "Hearts to collect", 5, 3, 20), num("seconds", "Seconds", 20, 8, 90),
    list("fails", "Messages when time runs out", "Message", [text("text", "Message", "")], [{ text: "The hearts were faster. Rude of them." }, { text: "So close! They're just playing hard to get." }, { text: "Even your misses are cute. Again?" }]),
    text("reward", "Reward message", "You already had my heart. Now you have five."),
  ]),
  act("box", "Mission 3: Mystery box", [
    text("title", "Title", "The mystery box"),
    long("riddle", "Riddle", "I'm yours, but other people use me far more than you do.\nWhat am I?"),
    text("answer", "Accepted answers, separated by commas", "name, my name, your name"),
    text("hint", "Hint", "It's the first word I say when I'm happy to see you."),
    long("reward", "Message inside", "Your name is my favourite word, {her}. I smile every time it lights up my phone."),
  ]),
  act("letter", "Mission 4: Secret letter", [
    text("title", "Title", "A secret letter"),
    long("text", "Letter", "Dear {her},\n\nI've started this letter about a hundred times.\n\nEvery version ends the same way: my days are better with you in them. You make ordinary things feel like something worth remembering.\n\nKeep going. There's one more puzzle, and then there's something I need to ask."),
    text("sign", "Signature", "Yours, {me}"),
  ]),
  act("puzzle", "Mission 5: Heart puzzle", [
    text("title", "Title", "Put my heart back together"), photo("photo", "Photo inside the heart (optional)"),
    long("reward", "Hidden message", "See? It only makes sense when you put it together."),
  ]),
  part("final", "The proposal", [
    long("before", "Before the question", "Okay… enough missions.\n\nThere's just one thing left to ask you…"),
    text("question", "The question", "WILL YOU BE MINE? ❤️"), text("yes", "Yes button", "YES ❤️"), text("no", "No button", "NO 🙈"),
    num("dodges", "Times NO playfully dodges", 4, 0, 8, "After this the button stays still and works."),
    list("teases", "What it says while dodging", "Line", [text("text", "Line", "")], [{ text: "Oops, slippery button!" }, { text: "It's shy, give it a second." }, { text: "Are you sure your finger didn't slip?" }, { text: "Okay, okay. It'll stand still now. Be honest." }]),
    text("yesTitle", "After YES", "You said YES!"),
    long("letter", "Final letter", "{her},\n\nI'm smiling like an idiot right now and I'm not even sorry.\n\nThank you for the missions, the laughs, and for saying yes. I promise bad jokes, good food, and being on your side, always."),
    text("sign", "Signature", "Forever yours, {me}"),
    text("noTitle", "After NO", "Thank you for being honest."),
    long("noText", "Message after NO", "That took courage, and it changes nothing about how much I respect you. No pressure, no awkwardness. You still get to keep all the hearts."),
  ]),
];

const birthday = [
  withFunny(["Calories don't count today. It's the law.", "You're not older. You're a limited edition.", "The balloons asked me to say hi.", "Party rule: no sad faces."]),
  part("opening", "Opening screen", [
    text("title", "Title", "Someone very special has a birthday today… 🎀"), long("text", "Text", "And guess who has a surprise waiting?"), text("button", "Button", "Open Your Surprise"),
  ]),
  act("unwrap", "1: Unwrap your gift", [text("title", "Title", "Unwrap your gift"), long("reward", "What's inside", "One year's supply of hugs.\nNon-refundable. No expiry date.")]),
  act("quiz", "2: Birthday quiz", [
    text("title", "Title", "The birthday interview"),
    list("questions", "Questions", "Question", [text("q", "Question", ""), options(5)], [
      { q: "What is your favourite birthday treat?", options: [{ text: "Chocolate cake", reaction: "A person of culture." }, { text: "Ice cream", reaction: "Brain freeze is a small price to pay." }, { text: "All of it", reaction: "Correct. This was the only right answer." }] },
      { q: "Shopping or travelling?", options: [{ text: "Shopping", reaction: "My wallet just felt a chill." }, { text: "Travelling", reaction: "Window seat is yours. I'll carry the bags." }, { text: "Shopping while travelling", reaction: "Okay, genius." }] },
      { q: "How many birthday surprises do you deserve?", options: [{ text: "One is enough", reaction: "Too modest. Adding nine more." }, { text: "At least ten", reaction: "Reasonable. Approved." }, { text: "Unlimited", reaction: "The committee (me) says yes." }] },
      { q: "What is your biggest birthday wish?", options: [{ text: "I can't tell, it won't come true", reaction: "Smart. I'll just guess then." }, { text: "More cake", reaction: "Wish granted in about two minutes." }, { text: "Time with you", reaction: "Oh. Now I'm blushing." }] },
    ]),
    text("reward", "Reward message", "Interview passed. You're officially the birthday queen."),
  ]),
  act("catch", "3: Catch the gifts", [
    text("title", "Title", "It's raining gifts"), num("target", "Gifts to catch", 12, 4, 40), num("seconds", "Seconds", 30, 10, 120),
    list("fails", "Messages when time runs out", "Message", [text("text", "Message", "")], [{ text: "The gifts are shy. Try once more." }, { text: "Gravity 1, birthday girl 0. Rematch?" }]),
    text("reward", "Reward message", "All of them are for you. I checked the labels."),
  ]),
  act("cake", "4: Birthday cake", [
    text("title", "Title", "Make a wish"), num("candles", "Candles", 5, 1, 12), { k: "mic", label: "Offer to blow into the microphone", t: "bool", d: true },
    text("reward", "After cutting the cake", "First slice goes to you. The second one too."),
  ]),
  act("scratch", "5: Scratch and reveal", [text("title", "Title", "Scratch for your wish"), long("reward", "Hidden wish", "May this year give you every reason to smile that you've given me.")]),
  act("boxes", "6: Choose your gift", [
    text("title", "Title", "Pick a box, any box"),
    list("gifts", "Boxes", "Box", [text("title", "Gift", ""), long("text", "Message", "")], [
      { title: "One free argument win", text: "Use it wisely. I will say “you're right” and mean it." },
      { title: "A dinner date", text: "You pick the place. I pick the dessert." },
      { title: "A day of yes", text: "For one whole day, the answer is yes." },
    ], 3, 6),
  ]),
  act("photo", "7: Birthday memory", [text("title", "Title", "Something behind the balloons"), photo("photo", "Photo"), text("caption", "Caption", "My favourite view.")]),
  part("final", "Final celebration", [
    text("title", "Title", "HAPPY BIRTHDAY, BEAUTIFUL! 🎂❤️"), long("text", "Birthday message", "Today the world got its best person. I'm just lucky I know her."),
    long("letter", "Birthday letter", "Dear {her},\n\nHappy birthday.\n\nI hope today is loud and silly and full of cake. I hope you feel how many people are glad you exist, and I hope you know I'm at the front of that line."), text("sign", "Signature", "With love, {me}"),
  ]),
];

const surprise = [
  withFunny(["Shh. The moon is listening.", "You weren't supposed to find this so fast.", "Curiosity looks good on you.", "A star just winked. Probably at you."]),
  part("opening", "Opening screen", [
    text("title", "Title", "Well, well, well…"), long("text", "Text", "Someone has discovered a secret place. 👀\n\nAre you ready to discover what's waiting for you?"), text("button", "Button", "I'm ready"),
  ]),
  act("mood", "1: Choose your mood", [
    text("title", "Title", "How are you feeling?"),
    list("moods", "Moods", "Mood", [text("emoji", "Emoji", ""), text("name", "Mood", ""), long("text", "Message", "")], [
      { emoji: "😊", name: "Happy", text: "Good. Stay there. Happiness suits you more than anything in your wardrobe." },
      { emoji: "😤", name: "Angry", text: "Who was it? Give me a name. Also: you're allowed to be angry. I'm on your side." },
      { emoji: "🥱", name: "Bored", text: "Not for long. You have five secrets to find and I hid them well." },
      { emoji: "🥺", name: "Sad", text: "Come here. Nothing to fix right now. Just sit with me for a bit." },
      { emoji: "👀", name: "Curious", text: "I knew it. That's exactly how you ended up here." },
    ], 2, 8),
  ]),
  act("letters", "2: Unlock the letters", [
    text("title", "Title", "Four locked letters"),
    list("letters", "Letters", "Letter", [
      text("title", "Name on the envelope", ""), choice("lock", "How it unlocks", ["hold", "pattern", "question", "shake"], "hold"),
      text("q", "Question (only for “question”)", ""), text("answer", "Accepted answers, separated by commas", ""), long("text", "Letter", ""),
    ], [
      { title: "Something sweet", lock: "hold", q: "", answer: "", text: "You make people feel safe without even trying. I noticed the first week I knew you." },
      { title: "Something funny", lock: "shake", q: "", answer: "", text: "Confession: I reread our chats and laugh at my own jokes. Yours are fine too." },
      { title: "Something romantic", lock: "pattern", q: "", answer: "", text: "If I had to find you in a crowd, I'd just look for where the light is doing something different." },
      { title: "Something true", lock: "question", q: "What has hands but can't hold yours?", answer: "clock, a clock, watch, a watch", text: "You work harder than you admit and you're kinder than you know. I'm proud of you." },
    ], 1, 8),
  ]),
  act("hunt", "3: Treasure hunt", [
    text("title", "Title", "Five hearts in the dark"), list("secrets", "Secret messages, one for each heart", "Secret", [text("text", "Message", "")],
      [{ text: "I save your voice notes." }, { text: "I practised this joke before telling you." }, { text: "I look for you first in every room." }, { text: "Your laugh fixes most things." }, { text: "I'd do this hunt forever if you were at the end." }], 5, 5),
  ]),
  act("questions", "4: Mystery questions", [
    text("title", "Title", "Very serious questions"),
    list("questions", "Questions", "Question", [text("q", "Question", ""), options(5)], [
      { q: "A penguin offers you a job. What do you do?", options: [{ text: "Ask about the salary", reaction: "It's fish. The salary is fish." }, { text: "Accept at once", reaction: "Your uniform is already black and white. Perfect." }, { text: "Offer the penguin a job", reaction: "Power move." }] },
      { q: "Who ate the last slice of pizza?", options: [{ text: "You", reaction: "I'd like to speak to my lawyer." }, { text: "Me", reaction: "I knew it. I forgive you. Barely." }, { text: "A ghost", reaction: "The ghost had your exact lipstick shade." }] },
      { q: "What's the best time to text me?", options: [{ text: "Morning", reaction: "A good start to my day, then." }, { text: "3 a.m.", reaction: "I'll be up. Suspiciously fast reply." }, { text: "Right now", reaction: "I'm already looking at my phone." }] },
    ]),
    text("reward", "Reward message", "Your answers have been sent to nobody. They're safe here."),
  ]),
  act("when", "5: Open when…", [
    text("title", "Title", "Open when…"), num("need", "How many she has to open", 2, 1, 10, "The rest stay there if she wants them."),
    list("letters", "Letters", "Letter", [text("title", "Open when…", ""), long("text", "Letter", "")], [
      { title: "you're sad", text: "It won't feel like this forever. Drink some water, put on that one song, and text me. Even just a dot." },
      { title: "you're angry", text: "Scream into a pillow first. Then tell me everything. I'll say “unbelievable” at all the right moments." },
      { title: "you're missing someone", text: "If it's me: I'm probably missing you right now too. Check your phone in five minutes." },
      { title: "you need a smile", text: "Remember your own face when the food arrives. That one. That's my favourite." },
      { title: "you want a surprise", text: "You're worth one coffee and one long walk. Redeemable any day, no notice needed." },
    ], 2, 10),
  ]),
  part("final", "6: Mystery gift", [
    text("title", "Title", "One last thing"), num("taps", "Taps to open it", 8, 3, 25),
    long("text", "The ultimate message", "{her}, this whole place exists because you do.\n\nThank you for being curious, for playing along, and for being exactly who you are."), text("sign", "Signature", "{me}"),
  ]),
];

const memories = [
  withFunny(["We really did that, huh.", "Evidence. All of it.", "This one still makes me laugh.", "Careful, nostalgia is contagious."]),
  part("opening", "Opening screen", [
    long("text", "Text", "Every picture has a story.\n\nEvery moment has a memory.\n\nLet's unlock a few…"), text("button", "Button", "Open the scrapbook"),
  ]),
  act("guess", "1: Guess the memory", [
    text("title", "Title", "Guess the memory"),
    list("rounds", "Pictures", "Picture", [photo("photo", "Photo"), text("q", "Question", "What was happening here?"),
      list("options", "Answers", "Answer", [text("text", "Answer", ""), { k: "right", label: "Right answer", t: "bool", d: false }], [], 2, 4), long("reveal", "Message when she's right", "")], [
      { photo: "", q: "What was happening here?", options: [{ text: "The day we met", right: true }, { text: "A very boring Tuesday", right: false }, { text: "We were lost", right: false }], reveal: "The day we met. I acted normal. I was not normal." },
      { photo: "", q: "And this one?", options: [{ text: "Our first trip", right: true }, { text: "A film set", right: false }, { text: "Somebody's wedding", right: false }], reveal: "Our first trip. You navigated. We saw a lot of extra places." },
    ], 1, 10),
  ]),
  act("cards", "2: Flip the cards", [
    text("title", "Title", "Turn them over"),
    list("cards", "Cards", "Card", [photo("photo", "Photo"), text("date", "Date (optional)", ""), text("caption", "Caption", ""), long("text", "Message on the back", "")], [
      { photo: "", date: "", caption: "That evening", text: "I didn't want it to end, so I walked slower." },
      { photo: "", date: "", caption: "The rain day", text: "One umbrella. Two very wet people. Worth it." },
      { photo: "", date: "", caption: "The long call", text: "We said “okay bye” eleven times." },
      { photo: "", date: "", caption: "Just us", text: "Nothing happened that day. It was perfect." },
    ], 2, 12),
  ]),
  act("puzzle", "3: Memory puzzle", [text("title", "Title", "Put this one back together"), photo("photo", "Photo"), long("reward", "Message when it's finished", "There it is. My favourite picture, with my favourite person.")]),
  act("timeline", "4: Memory timeline", [
    text("title", "Title", "How we got here"),
    list("items", "Moments", "Moment", [text("date", "When", ""), text("title", "Title", ""), long("text", "Story", ""), photo("photo", "Photo (optional)")], [
      { date: "Day one", title: "Hello", text: "One small hello. I had no idea.", photo: "" },
      { date: "A little later", title: "The first long talk", text: "It was supposed to be five minutes.", photo: "" },
      { date: "Then", title: "The inside jokes began", text: "Nobody else understands them. Good.", photo: "" },
      { date: "Today", title: "You, reading this", text: "Still one of my favourite moments.", photo: "" },
    ], 2, 20),
  ]),
  act("book", "5: Secret scrapbook", [
    text("title", "Title", "The secret pages"),
    list("pages", "Pages", "Page", [photo("photo", "Photo"), text("caption", "Caption", ""), long("secret", "Message hidden under the sticker", "")], [
      { photo: "", caption: "Page one, obviously", secret: "I've kept this one the longest." },
      { photo: "", caption: "You said no photos. I took one anyway.", secret: "Sorry. Not sorry." },
      { photo: "", caption: "The last page (for now)", secret: "I left room for more." },
    ], 2, 14),
  ]),
  part("final", "Final memory", [
    long("text", "Closing words", "Some memories are captured in pictures.\n\nSome are saved forever in the heart."), photo("photo", "Last photo (optional)"),
    long("letter", "Final message", "{her}, thank you for every one of these. Let's go and make some more."), text("sign", "Signature", "{me}"),
  ]),
];

const SCHEMA = { settings, proposal, birthday, surprise, memories };

/* ---- reading what is stored, and checking what is sent ---- */
const LIMIT = { text: 200, long: 4000 };
const ID = /^[a-f0-9]{24}$/;

function cleanField(f, v) {
  const d = f.d === undefined ? "" : f.d;
  if (v === undefined || v === null) return f.t === "list" ? cleanField(f, d || []) : d;
  switch (f.t) {
    case "text": return String(v).slice(0, LIMIT.text);
    case "long": return String(v).slice(0, LIMIT.long);
    case "num": { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(f.max, Math.max(f.min, n)) : d; }
    case "bool": return v === true;
    case "choice": return f.options.includes(v) ? v : d;
    case "date": return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "";
    case "photo": case "music": return ID.test(v) ? v : "";
    case "list": return (Array.isArray(v) ? v : []).slice(0, f.max).map((row) => cleanRow(f.of, row && typeof row === "object" ? row : {}));
    default: return d;
  }
}
// inside a list, a missing value means empty, not the starter words
function cleanRow(of, row) { const o = {}; for (const f of of) o[f.k] = cleanField({ ...f, d: f.t === "list" ? [] : f.d }, row[f.k]); return o; }

function clean(key, data) {
  const out = {}, src = data && typeof data === "object" ? data : {};
  for (const s of SCHEMA[key]) {
    const from = src[s.k] && typeof src[s.k] === "object" ? src[s.k] : {}, o = (out[s.k] = {});
    if (s.activity) o.on = from.on !== false;
    for (const f of s.fields) o[f.k] = cleanField(f, from[f.k]);
  }
  return out;
}

// plain-words problems that would leave the visitor stuck
function problems(key, data) {
  const bad = [];
  const walk = (fields, o, where) => {
    for (const f of fields) if (f.t === "list") {
      const rows = o[f.k];
      if (rows.length < f.min) bad.push(`${where}: “${f.label}” needs at least ${f.min}.`);
      if (f.of.some((x) => x.k === "right") && rows.length && !rows.some((r) => r.right)) bad.push(`${where}: mark one answer as right.`);
      rows.forEach((r, i) => walk(f.of, r, `${where}, ${f.one.toLowerCase()} ${i + 1}`));
    }
  };
  for (const s of SCHEMA[key]) if (!s.activity || data[s.k].on) walk(s.fields, data[s.k], s.label);
  if (key === "proposal" && data.box.on && !data.box.answer.trim()) bad.push("Mystery box: the riddle needs an answer.");
  if (key === "surprise" && data.letters.on) data.letters.letters.forEach((l, i) => { if (l.lock === "question" && (!l.q.trim() || !l.answer.trim())) bad.push(`Letter ${i + 1}: write its question and answer.`); });
  if (key !== "settings" && !SCHEMA[key].some((s) => s.activity && data[s.k].on)) bad.push("Keep at least one activity switched on.");
  return bad;
}

function mediaIds(key, data) {
  const ids = new Set();
  const walk = (fields, o) => { for (const f of fields) { if (f.t === "photo" || f.t === "music") { if (o[f.k]) ids.add(o[f.k]); } else if (f.t === "list") o[f.k].forEach((r) => walk(f.of, r)); } };
  for (const s of SCHEMA[key]) if (!s.activity || data[s.k].on) walk(s.fields, data[s.k]);
  return ids;
}

// what a visitor gets: names filled in, switched-off activities left out
function forVisitor(key, data, names) {
  const fill = (v) => typeof v === "string" ? v.replace(/\{(her|me|nick|mynick)\}/g, (_, n) => names[n] || { her: "you", nick: names.her || "you", me: "me", mynick: names.me || "me" }[n])
    : Array.isArray(v) ? v.map(fill) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)])) : v;
  const out = {};
  for (const s of SCHEMA[key]) if (!s.activity || data[s.k].on) out[s.k] = fill(data[s.k]);
  return out;
}

module.exports = { SCHEMA, clean, problems, mediaIds, forVisitor };
