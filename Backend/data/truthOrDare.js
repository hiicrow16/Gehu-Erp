// The starter cards for Truth or Dare: 30 truths and 25 dares for each level, added to the database once.
// After that they are edited at /admin/truth-or-dare, not here.
// Every dare can be done on a call or in one room, and none needs touching, undressing or sharing private pictures.
const CATS = { fl: "flirty", ro: "romantic", co: "confessions", fa: "fantasy", fu: "funny", bo: "bold" };

const CARDS = {
  easy: {
    truth: `
fl What's the smoothest thing anyone has ever said to flirt with you?
fl Which of your features do you quietly know gets attention?
fl What's the first thing you notice when someone attractive walks in?
fl Have you ever dressed up for a completely ordinary day because one person would be there?
fl What's your most reliable flirting move, and how often does it actually work?
fl Which accent makes you instantly more interested in what someone is saying?
fl Would you rather be called cute, hot or dangerous, and who should be saying it?
fl What kind of text makes you smile at your phone like an idiot?
ro What's the most romantic thing you've ever done that nobody found out about?
ro Describe your perfect first date, from the first message to the goodnight.
ro Which song makes you think of someone you once had feelings for?
ro What tiny gesture makes you fall for someone faster than it should?
ro Do you fall fast, fall slowly, or pretend you never fell at all?
ro What's the sweetest lie you've told to spare a date's feelings?
co Who was the last person you had a crush on, and did they ever find out?
co Have you ever pretended to like something just to get closer to someone?
co How far back have you scrolled on a crush's profile, and did you like an old photo by accident?
co Have you ever had a dream about someone in this room that you kept to yourself?
co What's the longest you've waited before replying, just to look less keen?
co Have you ever had feelings for a friend's ex?
co What's the most embarrassing nickname you've had for someone you were dating?
fu What's the worst kiss you've ever had, and whose fault was it?
fu What's the strangest place you've ever been flirted with?
fu Describe your dating history as a film title.
fu What's the most ridiculous reason you've lost interest in someone?
fu What's the worst pick-up line that has ever worked on you?
fa You can have one dinner with any celebrity and the flirting is guaranteed to be mutual. Who is it?
fa You're stuck in a lift for three hours with your type. What do you hope happens in hour two?
bo Who here do you think is the biggest flirt, and what's your evidence?
bo Who in this group would you trust to choose your next date?`,
    dare: `
fl Give the player of your choice your best pick-up line, and stay in character for ten seconds after.
fl Hold eye contact with someone until one of you laughs. If you laugh first, pay them a compliment.
fl Read out the last message you sent in the voice you'd use to seduce someone.
fl Say the word “hello” five times, each one flirtier than the last.
fl Compliment every player on something that isn't their looks, and make it sound like flirting.
fl Order an imaginary coffee in the most seductive voice you have.
ro Propose to the nearest object as if you've been in love with it for years.
ro Make up a four-line love poem about the person whose turn was before yours.
ro Give a one-minute wedding speech for two players who you've just decided are getting married.
ro Sing one line of a love song directly to a player of your choice.
ro Describe someone in this game as if you're introducing the love interest in a film.
co Show everyone the last emoji you used and explain who you would send it to if you were braver.
co Let the group choose one question about your dating life. Answer it in exactly five words.
co Tell the group your actual type in three words, with no jokes and no escape.
fu Do your best catwalk and finish with a pose you hold for ten seconds.
fu Act out your worst date ever without using any words until someone guesses what went wrong.
fu Talk like the narrator of a steamy romance novel until your next turn.
fu Do an impression of how you behave when your crush walks in.
fu Slow dance with a pillow, a chair or thin air for thirty seconds.
fu Describe your last meal as though it were a passionate love affair.
fa Pretend you're on a first date with the player of your choice and ask them three questions.
fa Pitch yourself as a contestant on a dating show in thirty seconds.
bo Let the group write a one-line dating bio for you. Read it out proudly.
bo Rank your three best qualities as a partner, then let the group reorder them.
bo Wink at someone before your next turn. If nobody catches it, you win a compliment.`,
  },
  medium: {
    truth: `
fl What's the boldest thing you've ever texted someone after midnight?
fl Where do you most like to be kissed, apart from your lips?
fl What can someone wear that makes it hard for you to concentrate?
fl What's the most turned on you've ever been by something completely innocent?
fl Which is more dangerous for you: a slow whisper, a long look, or a hand on your back?
fl What's the quickest way for someone to make you blush properly?
ro What's the most intimate moment you've had with someone that had nothing to do with sex?
ro Who do you still compare people to, even though you shouldn't?
ro Have you ever said “I love you” without meaning it? What happened next?
ro What do you need from a partner that you find hard to ask for?
ro What's the most romantic night you've ever had, leaving out only the names?
co What's the closest you've come to being caught somewhere you shouldn't have been with someone?
co Have you ever been attracted to a colleague, a boss or someone's partner? How did you deal with it?
co What's the biggest secret you've kept from someone you were dating?
co Have you ever gone back to an ex purely because the chemistry was that good?
co Have you ever sent a risky message to the wrong person? How did you recover?
co What's something you've only ever admitted to liking after a drink?
co Have you ever faked being asleep, busy or ill to get out of a date or a night together?
co What's the most jealous you've ever been, and what did you do about it?
fa You get one night in any city with someone you've just met. Where, and how does it begin?
fa What's a fantasy of yours that's all about the setting rather than the person?
fa Uniform, suit or just-out-of-bed: which one wins for you, and why?
fa If someone planned an evening purely around your weaknesses, what would be on the list?
fu What's the funniest thing that's ever ruined the mood for you?
fu What's the worst excuse you've given for a mark on your neck?
fu What's the most awkward morning after you've ever had to survive?
bo What's a turn-off that other people seem to love?
bo What's your honest view on friends with benefits: genius, disaster or both?
bo Who in this game do you think is secretly the wildest, and what gives it away?
bo What's something you're much better at than people would guess from looking at you?`,
    dare: `
fl Whisper something into your microphone, or across the room, that would make a first date choke on their drink.
fl Describe the most attractive person in your contacts without giving any clue to who it is.
fl Bite your lip, raise one eyebrow and deliver the line “I was hoping you'd say that” as convincingly as you can.
fl Read any takeaway menu or ingredients list aloud as if it's a very private message.
fl Give a player of your choice a thirty-second flirting lesson, with a demonstration on thin air.
fl Let the group pick a word. Make it sound as filthy as possible without changing it.
ro Leave the group a voicemail from the night you realised you were in love. Make it up, but make us believe it.
ro Tell a player of your choice what would make them a dangerously good partner.
ro Describe your ideal slow evening in, hour by hour, until someone says they're jealous.
ro Recite the apology you would give the one that got away.
co Confess one small thing you've done to impress someone that you've never told this group.
co Let each player ask you one yes-or-no question about your love life. You have three seconds for each.
co Play two truths and a lie about your dating life. If anyone guesses the lie, tell the story behind one truth.
co Reveal your most-used pet name and say it to everyone here in turn.
fa Set the scene for a steamy film starring two players of your choice. Stop just before it gets interesting.
fa Act out meeting a mysterious stranger at a hotel bar. The group decides who plays the stranger.
fa Describe your dream evening using only the five senses, one sentence for each.
fu Perform a dramatic break-up with someone in the room over something completely stupid.
fu Do your most seductive walk to the door and back, then explain where you learnt it.
fu Demonstrate three kissing styles on the back of your own hand and name each one.
fu Narrate what the player before you is doing right now, as a nature documentary about mating season.
bo Let the group give you a flirty alter ego. Use that name and personality until your next turn.
bo Rate your own flirting, kissing and confidence out of ten. The group may object.
bo Dance as if the last song of the night just came on and they're watching you. Thirty seconds.
bo Tell the group the most daring thing you'd say yes to this year if somebody asked.`,
  },
  hard: {
    truth: `
fl What's something you can do to someone with words alone?
fl What's the filthiest compliment you've ever been given, and did you secretly love it?
fl What's the most effective way to seduce you, step by step, up to the moment you give in?
fl Do you prefer to be teased or to do the teasing, and how long can you really last?
ro What does somebody have to do before you completely let go with them?
ro When did sex stop being just sex and become something more for you?
ro What do you want straight afterwards: to talk, be held, eat or be left alone?
ro Have you ever been in love with one person while wanting someone else?
co What's the most adventurous place you've ever been intimate with someone?
co What's something you tried once in the bedroom and would never do again?
co What's something you've wanted to ask for in bed but haven't been brave enough to?
co Have you ever faked it? How good was the performance, and did they ever know?
co What's the biggest risk you've taken for a night with someone?
co What's the most you've ever regretted a hook-up, and why?
co When was the last time you had a thought that made you put your phone down and go for a walk?
co What's your longest dry spell, and how did it finally end?
co Have you ever spent the night with someone you couldn't stand? What was the appeal?
fa What fantasy do you return to most often? Give us the opening scene.
fa Would you rather be in charge or be told what to do, and does that match how you are in daily life?
fa If there were no judgement and no consequences, what would you try with a willing partner?
fa Have you ever role-played? If so, who were you? If not, who would you be?
fa Would you ever share a partner, or be shared? What would your rules be?
fu What's the most embarrassing sound, injury or interruption you've ever had during sex?
fu What's the strangest thing that has ever unexpectedly turned you on?
fu What's the worst thing anyone has ever said to you in bed?
bo How many people have you slept with: more or fewer than this group would guess? Let them guess first.
bo What's your most controversial opinion about sex?
bo Lights on or off, loud or quiet, morning or midnight? Defend every answer.
bo What's a green flag in bed that people never talk about?
bo If your last partner reviewed you honestly, what would the one-star part say?`,
    dare: `
fl Describe how you'd seduce someone in this room, talking only about the first five minutes.
fl Say “come here” in three different ways: sweet, impatient and impossible to refuse.
fl Give the group your best late-night voice and talk us through taking off a wristwatch. Only the wristwatch.
fl Deliver the most outrageous compliment you can think of to the player of your choice without breaking eye contact.
fl Peel or eat a piece of fruit, or an imaginary one, as slowly and shamelessly as you can.
ro Tell us exactly how you'd like to be kissed, as if you're giving someone directions.
ro Make up a love letter to someone you want badly and can't have. Read it like you mean it.
ro Describe the best kiss of your life so well that the group can feel it. No names.
co Finish this sentence three times, each more honest than the last: “I'm weak for people who…”
co Let the group ask you three intimate questions. You must answer two and you choose which.
co Tell the story of your boldest night in sixty seconds. Change the names, keep the details you're happy to share.
co Admit to the group which rule you always break when you're attracted to someone.
co Give us your three biggest turn-ons in order, as though you're accepting an award for each.
fa Write the first three lines of an erotic novel about a strictly fictional you, and perform them.
fa Create the rules of a game for two consenting adults. You have one minute and at least three rules.
fa Plan a forbidden weekend for two fictional strangers. The group picks the place and you supply the tension.
fa Pick a role: boss, stranger or rival. Improvise the moment the tension finally snaps, using only words.
fu Do a dramatic reading of any product review as if you're extremely satisfied. Extremely.
fu Act out the most awkward interruption possible, playing all the parts yourself.
fu Sell the group an imaginary bedroom gadget in forty-five seconds. Include a warning label.
fu Give a serious news report on your own love life, with a headline, a weather forecast and a correction.
bo Give a player of your choice a lap dance, except the player is an empty chair across the room.
bo Teach a one-minute masterclass called “What nobody tells you about pleasing a partner”.
bo Let the group vote on your most dangerous quality in a relationship, then argue that it's a good thing.
bo State one clear boundary and one clear desire, both without apologising or laughing.`,
  },
};

// seats: "duo" = only with exactly two players, "group" = only with three or more, "any" = always
const GROUP = /\b(group|players|everyone|each player|every player|who here|in this game|in this room|someone in this|which player|(a|the) player of your choice|the player before|the person whose turn)\b/i;
// added: in which version of the starter cards they arrived, so an update only adds the new ones
const list = (cards, added, seats) => Object.entries(cards).flatMap(([level, kinds]) => Object.entries(kinds).flatMap(([kind, lines]) => lines.trim().split("\n").map((l) => { const text = l.slice(3).trim(); return { level, kind, category: CATS[l.slice(0, 2)], text, added, seats: seats || (GROUP.test(text) ? "group" : "any") }; })));
module.exports = [...list(CARDS, 1), ...list(require("./truthOrDareDuo"), 2, "duo"), ...list(require("./truthOrDareDuoMore"), 3, "duo"), ...list(require("./truthOrDareExtreme"), 4, "duo"), ...list(require("./truthOrDareMore").everyone, 5), ...list(require("./truthOrDareMore").duo, 5, "duo"), ...list(require("./truthOrDareSecrets").everyone, 6), ...list(require("./truthOrDareSecrets").duo, 6, "duo"), ...list(require("./truthOrDareVibes").everyone, 7), ...list(require("./truthOrDareVibes").duo, 7, "duo"), ...list(require("./truthOrDareVibesMore").everyone, 8), ...list(require("./truthOrDareVibesMore").duo, 8, "duo")];
