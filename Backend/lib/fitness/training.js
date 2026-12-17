// Training plans for Hiicrow Fitness (Phase D): fixed week-by-week templates written here, not "AI coaching".
// They are general plans for healthy adults, built on the usual ideas (build slowly, an easier week every few
// weeks, rest before a race). Each session: { d: day of the week (0 = Monday), sport, kind, title, text,
// timeSec or distanceM }. A session counts as done when an activity of that sport on that day reaches 80% of it.
const M = 60, KM = 1000;
const s = (d, sport, kind, title, text, target) => ({ d, sport, kind, title, text, ...target });
const mins = (n) => ({ timeSec: Math.round(n * M) });
const kms = (n) => ({ distanceM: Math.round(n * KM) });
const fmtMin = (x) => (x % 1 ? Math.floor(x) + " min " + Math.round((x % 1) * 60) + " s" : x + " min");

// 1. From nothing to 30 minutes of running: run/walk sessions that grow each week
function startRunning() {
  const steps = [[1, 1.5, 8], [1.5, 2, 6], [3, 1.5, 4], [5, 2.5, 3], [8, 3, 2], [10, 3, 2], [20, 0, 1], [25, 0, 1]];
  return steps.map(([run, walk, reps], w) => [1, 3, 5].map((d, i) => {
    if (w === 7 && i === 2) return s(d, "Run", "goal", "Run 30 minutes", "The goal of the plan: 5 minutes of brisk walking, then run for 30 minutes without stopping, at a pace where you could still talk. Walk 5 minutes to cool down.", mins(40));
    const main = walk ? `run ${fmtMin(run)}, walk ${fmtMin(walk)}, ${reps} times` : `run ${fmtMin(run)} without stopping`;
    return s(d, "Run", "run-walk", walk ? `Run ${fmtMin(run)} / walk ${fmtMin(walk)} ×${reps}` : `Run ${fmtMin(run)}`,
      `Walk briskly for 5 minutes to warm up, then ${main}. Walk 5 minutes to cool down. Run slowly enough to talk.`, mins(10 + (run + walk) * reps));
  }));
}

// 2. Faster 5 km, for people who can already run 5 km: intervals, an easy run and a longer run each week
function faster5k() {
  const reps = ["6 × 400 m fast, 2 min easy jog between", "8 × 400 m fast, 90 s easy jog between", "5 × 800 m fast, 2 min easy jog between", "4 × 400 m, relaxed (an easier week)", "4 × 1 km at 5 km race pace, 2 min easy jog between", "4 × 200 m quick, full rest between (rest before the race)"];
  const easy = [30, 30, 35, 25, 35, 20], long = [6, 7, 8, 5, 8, null];
  return reps.map((r, w) => [
    s(1, "Run", "intervals", "Intervals", `10 minutes easy to warm up, then ${r}. 10 minutes easy to finish.`, mins(w === 5 ? 30 : 40)),
    s(3, "Run", "easy", `Easy run ${easy[w]} min`, "Slow and comfortable, at a pace where you can talk in full sentences.", mins(easy[w])),
    w === 5 ? s(5, "Run", "goal", "5 km time trial", "Warm up for 10 minutes, then run 5 km as fast as you can hold. Compare it with your best 5 km in your records.", kms(5))
      : s(6, "Run", "long", `Long run ${long[w]} km`, "Steady and easy. It's about time on your feet, not speed.", kms(long[w])),
  ]);
}

// 3. 10 km in 8 weeks, for people who can run 5 km: 4 runs a week, the long run grows, an easier week 4, rest in week 8
function tenK() {
  const long = [6, 7, 8, 6, 9, 10, 11, 0], easy = [30, 30, 35, 30, 35, 40, 40, 25];
  const q = ["6 × 2 min faster, 2 min easy", "20 min steady (comfortably hard)", "5 × 3 min faster, 2 min easy", "15 min steady (easier week)", "3 × 8 min at 10 km pace, 3 min easy", "25 min steady", "4 × 1 km at 10 km pace, 2 min easy", "10 min steady, nothing hard"];
  return long.map((l, w) => [
    s(1, "Run", "easy", `Easy run ${easy[w]} min`, "Slow and comfortable.", mins(easy[w])),
    s(3, "Run", "tempo", "Faster run", `10 minutes easy, then ${q[w]}, then 10 minutes easy.`, mins(w === 7 ? 30 : 40)),
    s(5, "Run", "easy", `Easy run ${Math.min(easy[w], 30)} min`, w === 7 ? "Very easy, just to stay loose before the race." : "Slow and comfortable.", mins(Math.min(easy[w], 30))),
    w === 7 ? s(6, "Run", "goal", "10 km", "Race day, or your own 10 km. Start slower than you think, and speed up in the last 3 km if you feel good.", kms(10))
      : s(6, "Run", "long", `Long run ${l} km`, "Easy pace the whole way. Walk for a minute if you need to.", kms(l)),
  ]);
}

// 4. Half marathon in 12 weeks, for people who can run 10 km: easier weeks 4 and 8, rest in weeks 11 and 12
function half() {
  const long = [8, 10, 11, 8, 12, 14, 15, 11, 16, 18, 12, 0], easy = [35, 35, 40, 30, 40, 40, 45, 35, 45, 45, 35, 25];
  return long.map((l, w) => [
    s(1, "Run", "easy", `Easy run ${easy[w]} min`, "Slow and comfortable.", mins(easy[w])),
    s(3, "Run", "tempo", w % 2 ? "Steady run" : "Intervals", w % 2 ? `10 minutes easy, ${15 + w} minutes at about half-marathon pace, 10 minutes easy.` : `10 minutes easy, ${4 + Math.min(4, w >> 1)} × 1 km a little faster than half-marathon pace with 2 min easy between, 10 minutes easy.`, mins(w >= 10 ? 35 : 45 + Math.min(w, 8))),
    s(5, "Run", "easy", "Easy run 30 min", w === 11 ? "Very easy, 20 to 30 minutes, the day before." : "Slow and comfortable.", mins(w === 11 ? 20 : 30)),
    w === 11 ? s(6, "Run", "goal", "Half marathon", "21.1 km. Eat and drink as you practised on long runs. Start easy; the second half is where it counts.", kms(21.1))
      : s(6, "Run", "long", `Long run ${l} km`, "Easy pace. Practise drinking and eating on runs over 90 minutes.", kms(l)),
  ]);
}

// 5. Walk more: 5 walks a week for 4 weeks, from 20 to 40 minutes
function walkMore() {
  return [20, 25, 30, 40].map((m, w) => [0, 1, 2, 3, 4].map((d) => s(d, "Walk", "walk", `Walk ${m} min`, w === 3 ? "Brisk enough to breathe a little harder, but still able to talk." : "At a brisk, comfortable pace. Any time of day counts.", mins(m))));
}

// 6. Ride 50 km in 6 weeks: two shorter rides and one longer one a week, an easier week 4
function ride50() {
  const long = [20, 25, 30, 25, 40, 50];
  return long.map((l, w) => [
    s(1, "Ride", "easy", `Easy ride ${45 + (w > 3 ? 15 : 0)} min`, "Spin easily on flat roads.", mins(45 + (w > 3 ? 15 : 0))),
    s(3, "Ride", "tempo", "Ride with efforts", `Ride easily for 15 minutes, then ${w === 3 ? "3" : 4 + Math.min(w, 2)} × 4 minutes harder with 4 minutes easy between, then ride home easily.`, mins(50)),
    s(5, "Ride", w === 5 ? "goal" : "long", `${w === 5 ? "Your 50 km" : "Long ride " + l + " km"}`, w === 5 ? "Take food and water, start easy, and stop for a break whenever you like." : "Steady and easy. Take water and a snack.", kms(l)),
  ]);
}

const PLANS = [
  { id: "start-running", name: "Start running", sport: "Run", level: "Beginner", about: "From walking to running 30 minutes without stopping. Three run/walk sessions a week for 8 weeks.", for: "No running needed to start. Able to walk briskly for 30 minutes.", weeks: startRunning() },
  { id: "faster-5k", name: "Faster 5 km", sport: "Run", level: "Improver", about: "Six weeks of intervals, easy runs and long runs, ending with a 5 km time trial.", for: "You can already run 5 km.", weeks: faster5k() },
  { id: "10k", name: "10 km in 8 weeks", sport: "Run", level: "Improver", about: "Four runs a week. The long run grows from 6 to 11 km, with an easier week 4 and rest before the 10 km.", for: "You can run 5 km.", weeks: tenK() },
  { id: "half-marathon", name: "Half marathon in 12 weeks", sport: "Run", level: "Intermediate", about: "Four runs a week, long runs up to 18 km, easier weeks 4 and 8, two lighter weeks before race day.", for: "You can run 10 km.", weeks: half() },
  { id: "walk-more", name: "Walk more", sport: "Walk", level: "Everyone", about: "Five walks a week for 4 weeks, from 20 to 40 minutes.", for: "Anyone.", weeks: walkMore() },
  { id: "ride-50", name: "Ride 50 km", sport: "Ride", level: "Beginner", about: "Three rides a week for 6 weeks, building the long ride from 20 to 50 km.", for: "You can ride for 45 minutes.", weeks: ride50() },
];
const byId = (id) => PLANS.find((p) => p.id === id) || null;
const summary = (p) => ({ id: p.id, name: p.name, sport: p.sport, level: p.level, about: p.about, for: p.for, weeks: p.weeks.length, perWeek: Math.max(...p.weeks.map((w) => w.length)) });
// sports that count for a session (a hike counts as a walk)
const counts = (planSport, sport) => sport === planSport || (planSport === "Walk" && (sport === "Hike" || sport === "Trek"));
const NOTE = "General plans for healthy adults, not medical advice. Stop if something hurts, and ask a doctor first if you have a health condition.";
module.exports = { PLANS, byId, summary, counts, NOTE };
