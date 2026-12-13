// Confessions, dating disasters and couple memories.
// everyone: any number of players (cards about the group are found by their words and wait for three or more). duo: exactly two.
// No dare here goes through a phone, posts online, or involves people who aren't playing.
const everyone = {
  easy: {
    truth: `
fu What have you searched for online recently that you'd struggle to explain?
fu Which message did you send to exactly the wrong person?
fu What's the worst thing autocorrect has ever done to your love life?
fu What excuse did you invent to escape a terrible date?
fu Which song in your recent plays would ruin your image?
fu What's the silliest thing you've bought because someone attractive was selling it?
fu What's the dumbest fight you've had with someone you were dating?
co What's the most embarrassing thing you've done to get somebody's attention?
co Have you ever made a fake account, or borrowed a friend's, to check on someone?
co Have you ever ghosted someone and then run straight into them?
co What's the pettiest reason you've stopped replying to somebody?
co Which app on your phone would you least like this group to open?
co What's the biggest lie you've put on a dating profile, or would put on one?
ro Have you ever loved somebody who didn't love you back? How did you find out?
ro When did you last get butterflies, and who caused them?
fl What odd little thing do you find attractive that your friends would never understand?
fl Who in this game has the most dangerous smile?`,
    dare: `
fu Do an impression of another player. Everyone has to guess who it is.
fu Show how you walk when you know someone attractive is watching.
fu Speak in an accent of your choice until your next turn.
fu Narrate what everyone in this game is doing for thirty seconds, like a wildlife film.
fl Show your best “I'm interested” look and hold it for ten seconds.
fl Leave a voicemail, out loud, for someone who stood you up. Stay charming for as long as you can.
ro Describe your ideal kiss without using the words “lips”, “tongue” or “mouth”.
ro Say your favourite romantic film line to a player of your choice as if you wrote it.`,
  },
  medium: {
    truth: `
co What's the boldest first move you've ever made, and did it land?
co Who was the worst kisser you've ever met? No names, plenty of detail.
co Have you ever dated two people at once? Did either of them know?
co Have you ever given someone a false name on a night out? Who were you?
co Have you ever been in a secret relationship? Why did it have to be a secret?
co Have you ever gone through someone's phone? What did you find?
co Have you ever hooked up with someone from work? How was the next morning?
co What's the boldest private message you've ever sent to someone you barely knew?
co What's the most scandalous thing in your camera roll? A description will do.
co What have you done purely to make someone jealous?
co What red flag did you ignore because the person was too hot?
co What would you only ever admit after three drinks?
fu What's the most embarrassing thing you've said in the heat of the moment?
fu Who walked in on you at the worst possible time, and what did they see?
bo Which relationship rule does everyone follow that you think is nonsense?
fl If you had to kiss someone in this game, who would it be?
fl Which player in this game is hotter than they think they are?`,
    dare: `
fu Act out the most awkward morning after imaginable, without speaking.
fu Tell the story of your most embarrassing date as if it were breaking news.
fl Do a slow-motion catwalk. The group holds up scores.
fl Do your best body roll. No warming up and no apologising.
fl Give a player of your choice a compliment so specific it can't be an accident.
co Finish this honestly: “The worst thing I ever did for a hookup was…”
bo Let the group ask you quick questions for sixty seconds. Answer each one in three words or fewer.
fa Hold eye contact with a player of your choice for thirty seconds while everyone else tries to make you laugh.`,
  },
  hard: {
    truth: `
co Who in this group do you think would be the best in bed, and why?
co What's the most inappropriate thought you've had about someone in this game?
co Have you ever lied about being single to get someone into bed?
co Have you ever slept with someone you regretted before you'd even got dressed?
co What's the most questionable thing you've ever done for sex?
co What's the filthiest message you've got saved right now? Share the idea, not the sender.
co What's the spiciest thing anyone has ever asked you to do? What did you say?
co Which of your hookups would shock the people who know you best?
fa If everyone here agreed and nobody ever spoke of it again, who in this group would you spend the night with?
bo Who here do you think has the wildest private life? What gave it away?`,
    dare: `
bo Do a forty-five second seductive dance for the group. Clothes stay on, eye contact is required.
bo Say the most scandalous sentence you can to each player in turn, without repeating yourself.
fa Describe seven minutes in a dark cupboard with a player of your choice. Keep it to words.
co Give a play-by-play of your most embarrassing moment in bed. The group may ask three questions.
fl Hold an ice cube in your mouth until it melts while describing what you're thinking about.`,
  },
};
const duo = {
  easy: {
    truth: `
ro What did you get completely wrong about the other player when you first met?
ro What's the first thing about the other player you'd miss if they moved away?
ro Which small habit of the other player do you find adorable but never mention?
fl When is the other player at their most irresistible?
ro If the two of you could disappear anywhere for a week, where would you go?
co Have you ever been jealous of one of the other player's friends?
co What have you pretended not to notice about the other player?`,
    dare: `
ro Name three things you like about the other player. Only one may be about looks.
ro Say something to the other player that you've thought but never said out loud.
fl Look into the other player's eyes for sixty seconds without speaking. Smiling is allowed.
fu Choose tomorrow's outfit for the other player and explain your reasons.`,
  },
  medium: {
    truth: `
ro What moment between the two of you do you replay the most?
co What does the other player do that drives you crazy in the best way?
co Have you ever had an inappropriate thought about the other player at a completely wrong time?
bo What's the boldest thing you wish the other player would do?
fa What would you like the two of you to do more of, if you could ask for anything?
co Which side of yourself hasn't the other player seen yet?`,
    dare: `
ro Describe your first kiss with the other player, or how it would happen if you haven't had one.
fa Tell the other player what would happen in your seven minutes in heaven together.
fl Say what you want to do later tonight, slowly, as if it were a secret.`,
  },
  hard: {
    truth: `
co Which fantasy have you been too nervous to mention to the other player?
co What's the filthiest thing you've ever thought while looking at the other player?
fa The bedroom door locks and your phones are off until morning. What do you suggest first?
bo What would the other player have to whisper to get you into bed within five minutes?`,
    dare: `
bo Tell the other player three things you'd do to them, two true and one false. They guess the lie.
fa Describe the hottest way this evening could end. The other player may change one detail.`,
  },
  extreme: {
    truth: `
bo Where haven't you been kissed yet that you'd like to be?
co What do you want tonight that you've been too shy to ask for?
fa What should the other player wear, or not wear, the next time they open the door to you?
bo What's one thing the two of you did, or nearly did, that you want again but slower?`,
    dare: `
ro Act out your first kiss with the other player, or invent one right now.
ro Slow dance with the other player for a whole song, as close as you can get.
ro Write one word on the other player's skin with your fingertip. They guess it, and you keep going until they do.
ro Kiss the other player somewhere you've never kissed them before.
fl Give the other player a drink without either of you using your hands.
fl Eat something from between the other player's lips.
fl Feed the other player something tasty while their eyes are closed. Check for allergies first.
bo Lick something sweet off the other player's finger without breaking eye contact.
bo Drink a sip of something from the other player's collarbone or belly button.
fa Lead the other player to the bedroom by the hand and show them where you'd start.
fa Spend three minutes in the darkest spot in the house together. Set a timer.
bo Take off one piece of clothing and leave it off until the game ends.`,
  },
};
module.exports = { everyone, duo };
