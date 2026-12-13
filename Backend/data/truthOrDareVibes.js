// The cards for the party vibes. Which cards each vibe uses is in models/TruthDare.js (VIBES).
// chill, unhinged, outdoor, pregame and cyber are not sexual. No drinking, no strangers, nobody else's phone, nothing posted online.
const everyone = {
  chill: {
    truth: `
fu What small thing instantly puts you in a good mood?
fu Which food could you eat every day without getting bored?
fu What's the most useless talent you're proud of?
fu Which film have you watched far too many times?
fu What did you believe for an embarrassingly long time?
fu What would your friends say is your catchphrase?
fu Which chore do you secretly enjoy?
fu What's the strangest thing you've ever eaten on purpose?
co What's the best compliment you've ever been given?
co What are you better at now than you were a year ago?
co Which decision are you most glad you made?
co What always makes you homesick?
co What's something small that somebody did for you and you never forgot?
co What do people often get wrong about you?
co When did you last laugh until it hurt?
ro What does a perfect lazy Sunday look like for you?
ro Which place would you go back to tomorrow if you could?
bo What's a popular thing that you just don't get?
bo If you had to teach a class tomorrow, what would it be on?
fa You win a free year off. What do you do in the first week?
fu Who in this group would survive longest on a desert island?
fu Which player would you trust to choose the music for a long drive?`,
    dare: `
fu Tell a two-sentence story that includes a penguin, a wedding and a mistake.
fu Talk like a film trailer narrator until your next turn.
fu Do your best impression of a cartoon character.
fu Invent a new handshake with the person nearest to you.
fu Balance something on your head for thirty seconds.
fu Sing the next thing you say.
fu Make up a four-line poem about the last thing you ate.
fu Say the alphabet backwards as far as you can.
fu Act out your morning routine in twenty seconds.
fu Explain a film you love as badly as you can until somebody guesses it.
fu Give a weather report for your current mood.
fu Show the room your best victory dance.
co Name five things you're grateful for in fifteen seconds.
ro Give someone playing a sincere compliment.
bo Strike a superhero pose and announce your power.
bo Give a one-minute speech on why your favourite snack should run the country.
fa Describe your dream house in thirty seconds without using the word “big”.
fu Pretend to be a tour guide showing everyone around this room.
fu Keep a straight face for thirty seconds while the other players try to break you.`,
  },
  unhinged: {
    truth: `
fu What's the pettiest revenge you've ever taken?
fu What's the worst thing you've done and then blamed on someone else?
fu Which lie got so big that you had to keep living it?
fu What would you be arrested for if people knew everything?
fu What's the most chaotic thing you've done on no sleep?
fu What's the dumbest way you've ever hurt yourself?
fu What's the most unhinged thing you've ever said in an argument?
fu Which of your opinions would get you thrown out of a dinner party?
fu What have you stolen, however small, and why?
fu If you had to start a cult, what would its three rules be?
fu What's the worst present you've given, and did you know it was bad?
co Who have you stalked online for the silliest reason?
co What's the most dramatic exit you've ever made?
co What grudge are you still holding that nobody else remembers?
co When did you last pretend to know what you were talking about?
bo What would you do for a million, and what wouldn't you do for ten?
bo Which fictional villain was completely right?
bo What's the worst advice you've given that somebody followed?
fu Who in this group would be the first to snap in a zombie film?
fu Which player would make the best criminal partner, and what's the crime?
fu Who here would you least want to share a flat with?`,
    dare: `
fu Have a furious argument with a chair. Lose it.
fu Give a tearful award speech for “Most Likely to Ruin a Wedding”.
fu Scream silently for ten seconds.
fu Sell the nearest object to everyone as if your rent depends on it.
fu Walk like a runway model whose shoes are on fire.
fu Speak only in questions until your next turn.
fu Explain why the moon is lying to us. Sound convincing.
fu Make the noise of your phone's alarm until someone begs you to stop.
fu Do ten seconds of interpretive dance about your bank balance.
fu Confess to a crime you didn't commit, in full detail.
fu Announce your candidacy for president and promise three terrible things.
fu Laugh like a villain for fifteen seconds and then go completely calm.
fu Act out your own funeral. Include one unexpected guest.
fu Break up with an imaginary partner in the most ridiculous way possible.
bo Perform the last thirty seconds of a horror film by yourself.
bo Put as many pieces of clothing on your head as you can in thirty seconds.
fu Insult every player using only vegetables.
fu Roast the person whose turn came before yours for thirty seconds. Keep it funny, not cruel, for the group.
fu Let the group give you a new name. Answer only to that until your next turn.`,
  },
  outdoor: {
    truth: `
fu What's the worst weather you've ever been caught in?
fu Which animal would you least like to meet on this spot?
fu What's the longest you've ever been lost?
fu Could you put up a tent in the dark? What makes you so sure?
fu What's the worst thing you've ever stepped in?
fu Which sport are you terrible at but still love?
fu What's the furthest you've walked because you refused to pay for a ride?
fu What's the most ridiculous thing you've packed for a trip?
co What's the bravest thing you've ever done outdoors?
co Have you ever been somewhere you weren't allowed to be? How did you get out?
co What's the best sky you've ever seen, and who were you with?
co Are you scared of the dark when you're outside alone?
ro Where would you watch a sunset if you could be anywhere this evening?
ro Beach, mountains or forest: where would you take someone you like?
bo What's the highest thing you've climbed or jumped from?
bo How many days would you last in the wild with only what you have on you now?
fa Design your perfect day outside, from breakfast to midnight.
fu Who in this group would get us lost the fastest?
fu Which player would a bear choose first?`,
    dare: `
fu Find the strangest-looking leaf or stone around you in thirty seconds and give it a name.
fu Walk twenty steps as if you're on the moon.
fu Make up a nature documentary about the nearest tree.
fu Stand on one leg with your eyes closed for as long as you can. Choose flat ground.
fu Do your best bird call. Wait politely for an answer.
fu Race the shadow of the nearest thing that moves.
fu Hug a tree, a post or a wall and thank it for its service.
fu Build the tallest tower you can in one minute from whatever is lying around.
fu Do five star jumps while shouting the name of a fruit each time.
fu Pretend the ground is lava for the next minute.
fu Walk backwards in a small circle while humming a wedding march.
fu Point at a cloud, or the darkest bit of sky, and explain what it looks like.
bo Lead everyone in a thirty-second stretching class.
bo Shout something kind as loudly as is polite where you are.
bo Hold a plank or a squat for twenty seconds.
ro Pick something from the ground and present it to a player as if it were a ring.
fa Name the group's imaginary camp, invent its one rule and make everyone here swear to it.
fu Mime being blown away by a storm until another player rescues you.`,
  },
  pregame: {
    truth: `
fu What's your signature dance move, and who taught you it?
fu Which song gets you on the floor no matter what?
fu What's the worst outfit you've ever worn on a night out?
fu What's the strangest place you've woken up?
fu What's your excuse when you want to leave a party early?
fu What's the weirdest thing you've brought home from a night out?
fu Which snack saves your life at three in the morning?
fu What's the longest you've queued for something that wasn't worth it?
co What's the best night out you've ever had? Give us the highlights.
co When did you last cry in a public place?
co Which night out do you only remember from other people's photos?
co What do you always regret the next morning?
fl What's your opening line when you see someone gorgeous at a party?
fl Have you ever left a party with someone you'd only just met?
fl What do you wear when you want to be noticed?
bo What's your number one rule for a good night?
bo Have you ever gatecrashed something? How far did you get?
fu Who in this group will be the last one standing tonight?
fu Which player is most likely to lose their phone tonight?
fu Who here starts the party, and who ends it?`,
    dare: `
fu Show the dance move you'd use to clear the floor.
fu Introduce yourself as if a thousand people were waiting for you to come on stage.
fu Do a thirty-second set as a DJ using only your mouth.
fu Dance with no music for twenty seconds. Commit to it.
fu Give your best bouncer speech to somebody who isn't on the list.
fu Show everyone how you order when the bar is far too loud.
fu Do the walk of someone pretending to be completely fine.
fu Freeze in your best party photo pose for ten seconds.
fu Teach everyone a three-step dance. They have to try it.
fu Choose a song and lip-sync the chorus as if it won you an award.
fu Do a slow-motion entrance into this room.
bo Make a toast to tonight in under twenty seconds.
bo Get everyone to chant your name three times. Use any method you like.
fl Show the look you give someone across a dance floor.
fl Chat up a lamp, a plant or a cushion until it gives you its number.
fu Predict how tonight ends for every player.
fu Choose a player. You both dance until one of you laughs.
fu Start a wave. If it doesn't go round the whole group, try again.
fu Pick two players to act out your last big night out while you narrate.`,
  },
  cyber: {
    truth: `
fu What's just outside your camera that you don't want anyone to see?
fu How many tabs do you have open, and which is the most embarrassing?
fu What are you wearing below the camera?
fu What's the worst thing that ever happened to you on a video call?
fu Which emoji do you use far too much?
fu What's the oldest email address you've had? Describe it, without giving it out.
fu How long did you look at yourself on this call so far?
fu What was your last online purchase you didn't need?
fu Which video have you watched more than ten times?
co What's your real daily screen time? Guess first, then admit it.
co Have you ever pretended your connection was bad to get out of a call?
co When did you last type a long message and delete it?
co Have you ever muted someone on purpose because they wouldn't stop talking?
co Who was the first friend you made online?
ro Who do you miss most when you're far from home?
ro What would you do first if everyone on this call lived on the same street?
fl Have you ever fallen for someone through a screen?
bo What would you delete from the internet if you could delete one thing?
fu Who on this call is most likely doing something else right now? Ask the group.
fu Which player has the best background, and which player should change theirs?`,
    dare: `
fu Show us the nearest object on your left and explain why you own it.
fu Freeze as if your connection has died. Hold it for fifteen seconds.
fu Give a thirty-second tour of the room without showing the messiest part.
fu Find something red and get it on camera within twenty seconds.
fu Present the news from your chair, with today's most boring headline.
fu Turn your camera upside down, or yourself, for one minute.
fu Act out an emoji until somebody guesses it.
fu Make the best hat you can from things within reach. You have forty seconds.
fu Read out the ingredients of something in your kitchen like a love letter.
fu Do a ventriloquist act with the nearest object.
fu Become your own pet, plant or lamp for twenty seconds.
fu Introduce the person above you on the screen as tonight's special guest.
fu Draw someone on this call in thirty seconds and hold it up.
fu Whisper everything you say until your next turn.
bo Do ten seconds of your gym workout in frame.
bo Sing happy birthday as slowly as the call can stand.
fl Give the camera your best smoulder for ten seconds.
fa Design a virtual background for a player using only words.
fu Type with your elbows in the chat, if you have one, until somebody can read it. Otherwise spell your name with your arms.
fu Swap voices with another player until your next turn.`,
  },
  taboo: {
    truth: `
co What's a secret you've promised yourself never to tell? Give one honest hint.
co What have you wanted that you were ashamed of wanting?
co Who would be hurt if they knew what you did? You don't have to name them.
co Have you ever enjoyed being the bad one in a relationship?
co What's a line you crossed and would cross again?
co When did you last lie to somebody's face about who you were with?
co Have you ever used sex to win an argument or get something you wanted?
co Have you ever wanted two people who knew each other? What did you do?
co Which ex could still ruin your life with one message?
co What's the cruellest thing you've done to somebody who loved you?
fa What would you do with one night and a guarantee that nobody would ever find out?
fa Power, danger or secrecy: which of them turns you on the most?
fa Which forbidden type of person do you always fall for?
bo Is there anyone you'd leave everything for tonight?
bo What's something most people call wrong that you think is fine between adults?
bo Would you rather be desired or respected? Answer fast.
co Whose secret in this group do you think is the biggest?`,
    dare: `
co Confess something you've never said out loud. It can be one sentence.
co Tell a true story about somebody you shouldn't have wanted. Change the names.
fa Describe a forbidden meeting in three sentences. The last one has to make people gasp.
fa Play someone caught leaving the wrong bedroom. Talk your way out of it.
bo Say the thing you'd tell your ex if there were no consequences.
bo Look at each person in turn and say what you think they're hiding.
bo Make the case for a sin of your choice in thirty seconds.
fl Say “we shouldn't” in three ways, until it sounds like “please”.
co Write your confession in the air with one finger. Read it aloud only if somebody guesses a word.
fa Describe your most dangerous crush as if you were giving evidence in court.
bo Tell everyone here two dark secrets, one true and one invented. The group votes.
fa Narrate a secret affair between two pieces of furniture in this room.`,
  },
};
const duo = {
  couples: {
    truth: `
ro When did you first notice the other player properly?
ro What's a tiny thing the other player does that makes your day better?
ro Which song makes you think of the other player?
ro What would you put in a time capsule about the two of you?
ro What do you hope never changes between you?
ro When do you feel closest to the other player?
ro How do you most like to be looked after when you've had a bad day?
fl What did you tell your friends about the other player at the start?
fl Which outfit of the other player's should never leave the wardrobe, and which should never go back in?
fl What does the other player do that makes you want to kiss them immediately?
co What did you worry about at the beginning that seems silly now?
co What would you like to be braver about with the other player?
fa You have a surprise weekend and a full tank. Where are you taking the other player?
fu What's the funniest thing the two of you have ever argued about?`,
    dare: `
ro Finish this without stopping: “I like you most when…”
ro Thank the other player for something they think you never noticed.
ro Make up a toast to the two of you and say it as if the whole room were listening.
ro Plan your next date out loud in thirty seconds. It has to cost almost nothing.
ro Say sorry for one small thing, beautifully.
fl Flirt with the other player as if you'd never met and had one minute before your train.
fl Tell the other player what they're wearing and why it works, like a fashion critic.
fl Say their name, then one word that describes how they make you feel. Do it three times.
fu Do an impression of the other player when they're tired or hungry.
fu Act out how the two of you met. Play both parts.
fa Describe the two of you in twenty years, down to what's for breakfast.
co Tell the other player one thing you'd like more of. Ask for it nicely.`,
  },
  nsfw: {
    truth: `
fl What would you be doing to the other player right now if there were no distance between you?
fl What are you wearing, and what would you rather be wearing?
fl What does the other player's voice do to you when it drops low?
co Have you ever had phone sex? What worked, and what was awkward?
co Have you ever got turned on by a message in a place where you had to hide it?
co What do you do when you miss someone's body?
fa What should be the first thing that happens when you two are next in the same room?
fa Describe the hottest call you can imagine with the other player, from hello to hanging up.
bo Which words do you want to hear when you're close?
bo What do you like to be called when it gets dirty?
bo Do you want to be told what to do tonight, or to do the telling?
bo Would you rather hear the other player or see their face when they can't hold back?
bo How long could you listen to the other player before you had to do something about it?
co What's the dirtiest thing you've ever typed?`,
    dare: `
fl Type the other player a message that would make them put their phone face down. Read it aloud first.
fl Say good night to the other player in a way that guarantees they won't sleep.
fl Describe your lips, hands and voice to the other player as if they had to fall for you blind.
fa Start a filthy story with one sentence. Take turns adding to it until somebody gives in.
fa Guide the other player through what you'd do to them, using only “slower”, “there” and “more” between sentences.
fa Tell the other player what's happening in the next room of an imaginary hotel. Leave the door open.
fa Give the other player a fantasy with three blanks in it. They fill in the blanks.
bo Breathe into the microphone as if you're trying to stay quiet. Ten seconds.
bo Tell the other player exactly how you'd want to be woken up tomorrow. Spare no detail.
bo Give the other player one rule for tonight. They may accept it or bargain.
bo Count slowly to ten and describe a new place you'd kiss with every number.
bo Say the filthiest true sentence you can in under ten words.
co Read the other player the message you'd have sent them last night if you'd been brave.
co Describe the last time you were properly turned on. Stop one sentence too early.
fu Use your most serious phone voice to book an appointment for something completely obscene.`,
  },
};
module.exports = { everyone, duo };
