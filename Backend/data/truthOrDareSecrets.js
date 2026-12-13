// True-or-false confessions and "which do you prefer" questions. Same layout and rules as truthOrDareMore.js.
const everyone = {
  easy: {
    truth: `
bo Face, body or voice: which one gets you first?
co True or false: you've been skinny dipping. If it's true, who was there?
co True or false: you've kissed someone because of a dare. Was it worth it?
co Have you ever let someone else take the blame for something you did?
fu What's your grossest habit, and when do you admit it to someone you're dating?
fu If you had to earn your money doing something illegal, what would you be best at?
fu Which film title describes your love life?
bo Sex on a first date: yes, no or depends? On what?
co Have you ever had a crush on someone in this group?`,
    dare: `
fu Pull your best duck face and hold it until somebody laughs.
fu Sing the chorus of your favourite song as if you're seducing the microphone.
bo Describe what you're wearing in the most seductive way you can.
fl Rate your own looks from one to ninety-nine, then argue for five points more.
fu Describe each player with the title of a film.`,
  },
  medium: {
    truth: `
bo What time of day do you want sex the most?
bo What's an instant turn-off for you in bed?
bo Smooth, trimmed or natural: what do you prefer on yourself, and on others?
co What's the dirtiest thought you've ever had at work or in a lecture?
co True or false: you've cheated on someone. Explain as much as you dare.
co True or false: you've had cybersex, or got very close to it.
co True or false: you've had sex outdoors. Where was it?
co True or false: you've had sex that lasted over an hour. What took so long?
co As an adult, have you ever been with someone much older? What was different about it?
co How happy are you with your sex life right now, from one to ten?
fa Could you ever have an open relationship? What would be your first rule?
fa Would you say yes to a sugar daddy or a sugar mummy? What would be your price?
fu Have you ever got the giggles during sex? What set you off?
fu Does any part of your body have a nickname? Introduce it.
fl Which part of the body do you look at most on the people you fancy?
bo Who here would you pick as your partner in crime for a very bad night?`,
    dare: `
fu Make your best “it's happening” face and hold it for five seconds.
fu Pick up the nearest household object and present it as if it were the sexiest thing ever made.
fa Describe your dirtiest dream to the group, as far as you're willing to go.
fa Dance seductively in the dark, or with your eyes closed, for twenty seconds.
co Make three “never have I ever” statements. Everyone who has done it must own up.`,
  },
  hard: {
    truth: `
co True or false: you've had a threesome. If not, how close did you come?
co True or false: you've used a toy that belonged to someone else.
co True or false: you've hurt yourself during sex or on your own. How did you explain it?
co True or false: you've slept with someone because of a dare or a bet.
co True or false: you've tasted yourself. What did you think?
co How often do you take care of yourself in a normal week?
co Have you ever done it in front of a mirror? Did you enjoy the view?
co Have you ever had sex in water? Did it live up to the idea?
co Have you ever had sex in a public toilet, a changing room or somewhere just as risky?
co True or false: you've screamed during sex and somebody heard. Who was it?
bo Do you have a fetish? Name it, or describe it if it has no name.
bo BDSM: not for you, curious or experienced? What draws the line?
bo What's completely off limits for you during sex?
fa Would you ever go to a swingers' party? Would you join in or only watch?
bo Hands or mouth: which one do you want, and which are you better with?
fa Who in this group would you trust with your strangest fantasy?`,
    dare: `
fa Describe a fantasy that involves a player of your choice, if they say yes to hearing it.
bo Moan the name of a player of your choice, as convincingly as you can.
co Confess one thing you've done in bed that nobody in this group would guess.
fu Play a doctor explaining to the group how somebody got this injury during sex.`,
  },
};
const duo = {
  easy: {
    truth: `
fl What do you like most about the other player's personality?
fl How would you rate the other player's looks from one to ninety-nine? Explain the missing points.
ro If the other player turned up at your door right now, what would you say first?`,
    dare: `
fl Call the other player, or pretend to, and flirt with nothing but your voice for thirty seconds.
fu Describe the other player using only the title of a film. Then justify it.`,
  },
  medium: {
    truth: `
fl What do you want the other player to do the next time you two are alone?
fl Which part of the other player's body gets you going fastest?
bo What's the biggest turn-on the other player could use against you?
co Have you ever had a dirty dream about the other player? How did it end?`,
    dare: `
fa Leave the other player a pretend voicemail that would make them drop everything and come over.
fu Pick a number from one to ten. The other player invents a question that dirty, and you answer it.
bo Say “true” or “false” to five quick guesses the other player makes about your sex life.`,
  },
  hard: {
    truth: `
fa The other player is standing at your door with nothing on under their coat. What happens next?
bo How should the other player go about getting you there the first time they try?
bo Would you rather be in charge of the other player for a night or at their mercy?
fa Would you watch the other player touch themselves, or rather be watched?
co What have you done alone while thinking about someone you shouldn't have?
bo Have you ever come more than once in a row? What did it take?`,
    dare: `
bo Turn the other player on using only your voice. You have one minute.
fa Choose a toy for the other player, describe how you'd use it and let them say yes or no.
co Tell the other player your best solo session, from the first thought to the last second.`,
  },
  extreme: {
    truth: `
bo Where do you want the other player to finish, or where do you want to?
bo How hard is too hard? Tell the other player exactly where the line is.
bo Squirting: myth, goal or been there? Tell the truth.
bo Have you ever explored prostate play, on yourself or with someone? Would you?
bo Shaved or natural: what would you like to find on the other player?
fa Which position haven't you tried that you'd like to try with the other player first?
fa Would you let the other player watch you in front of a mirror? What would they see?`,
    dare: `
bo Sit with your back against the other player and guide their hands where you want them for thirty seconds.
fa Stand in front of a mirror together and tell the other player what you'd do to them there.
fl Write your name on the other player's skin with a washable pen, somewhere only they would see.
bo Show the other player how hard you like it, using only your grip on their hand.
fa Pick up something from the room and tease the other player with it for thirty seconds. Nothing sharp, hot or breakable.
bo Point to three places on your body. The other player kisses one, touches one and skips one.
ro Go outside the door, knock, and come in as the person you'd be if this were your first night together.`,
  },
};
module.exports = { everyone, duo };
