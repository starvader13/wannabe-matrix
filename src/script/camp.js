// The camp's words (camp design §2, §5, §6): the council's five issues, the consequences Iris walks into, the camp's
// own talk at the lamp, and what the camp's leaning adds to Lethe's cabinet and the end screen. Plain data only; the
// rules are in src/camp.js.
//
// A line is a list of takes, [speaker id, text], tried in turn: the first whose speaker is at the camp is said.
// Ids are the six's authored ids, 'charon', 'argus' (when he is at his desk), or '*' for anyone else out here.
// Text may name {tins}, {mouths}, {days}, {name}, {cot}, {who}, {iris}: src/camp.js fills them in.
import { Nm, poss } from '../names.js';

export const STANCES = ['ret', 'brk', 'kee'];
export const STANCE_NAME = { ret: Nm.goBack, brk: Nm.breakOut, kee: Nm.stayPut };
export const STANCE_TAG = { ret: Nm.tagBack, brk: Nm.tagOut, kee: Nm.tagStay };      // the HUD's short form
export const STANCE_WANTS = { ret: 'to go back in', brk: 'everyone out now', kee: 'slow and careful' };
export const SKILL_NAME = { forager: 'Forager', lookout: 'Lookout', fighter: 'Fighter', fixer: 'Fixer', medic: 'Medic', cook: 'Cook' };
export const RATION_NAME = { full: 'Full', half: 'Half', quarter: 'Quarter' };
export const PHASE_NAME = ['MORNING', 'AFTERNOON', 'EVENING', 'NIGHT'];

export const ABSTAIN = 'Abstain. Let the camp decide.';
export const ABSTAINED = 'You keep your mouth shut. The camp decides without you.';

// One issue a meeting. lines: the argument, page by page. options: what Iris can say; lean is the stance that wanted
// it. out: the one line that closes the meeting (ok / bad where the outcome can go either way).
export const ISSUES = {
  rations: {
    title: 'The tins',
    lines: [
      [['charon', 'Sit down, all of you. {tins} in the crate. {mouths} to feed. At a tin a day each, that is {days}.']],
      [['nico', 'I can stretch a tin. Water, salt, whatever the foragers bring. Half a tin is still a meal if somebody cooks it.'],
        ['*', 'Half a tin a day. Is that what we woke up for?']],
      [['bas', 'Somebody has to keep score out here. Quarter rations and we last twice as long. That is just maths.'],
        ['elias', 'Quarter rations. Every tin we keep is a tin for the next one out of a cot.'],
        ['argus', 'I have done quarter rations. You start counting your teeth. I am only saying.']],
      [['charon', 'Iris. You woke them. They will listen to you.']],
    ],
    options: [
      { key: 'full', lean: 'ret', label: 'Full rations. Nobody woke up to go hungry.', out: 'Full bowls tonight. Nobody says how many tins are left. Everybody knows.' },
      { key: 'half', lean: 'kee', label: 'Half rations, until the foragers catch up.', out: 'Half a tin each, hot. Nobody complains out loud.' },
      { key: 'quarter', lean: 'brk', label: 'Quarter rations. Save every tin for the next one out.', out: 'A quarter tin each. People eat slowly, to make it last, and look at the cots.' },
    ],
  },

  oldman: {
    title: 'The old man on cot {cot}',
    lines: [
      [['charon', '{name}, cot {cot}. He asked me once to wake him in time for the early train. I wrote it on my cuff. That was nineteen years ago.']],
      [['argus', 'His line is thin. Look at the gaps between beats. Take him off it and one of those gaps might not end.'],
        ['charon', 'His line is thin. The gaps between beats are getting longer. Off the line, one of them might not end.']],
      [['ines', 'I sat with my husband in there for six years, and it was a lie. If he goes out here, at least it is his.'],
        ['elias', 'He is lying in a box being played like a record. You call that alive?'],
        ['*', 'Leave him. He is not suffering. He does not even know.']],
      [['charon', 'It is not my train, Iris. It is not yours either. But somebody has to say.']],
    ],
    options: [
      { key: 'wake', lean: 'brk', label: 'Wake him. If he goes, he goes awake.',
        out: { ok: `He opens his eyes, coughs for a long time, and asks ${Nm.ruth} which platform.`,
          bad: `You count to sixty, twice. There is no third breath. ${Nm.ruth} writes his name on her cuff, under the train.` } },
      { key: 'leave', lean: 'kee', label: 'Leave him asleep. Some doors only open once.', out: `${Nm.ruth} tucks his blanket in at the feet. He goes on smiling at ten past four.` },
    ],
  },

  raid: {
    title: "Elias's raid",
    lines: [
      [['elias', 'The Drones charge in a bay past the east door. I have watched them. Ten minutes at the socket, every one of them, every night.']],
      [['elias', 'Give me a bar and two pairs of hands. One socket cracked, and that is one light fewer walking this floor.']],
      [['charon', 'And if one sees you? I have watched them carry a man back to his cot. He did not walk.']],
      [['mira', 'I am frightened of the light. I would still rather it was broken.'],
        ['argus', 'I can watch the bay from here. Watching is all I can do. Just so everyone knows.'],
        ['*', 'He will get someone taken. He will not even be sorry.']],
    ],
    options: [
      { key: 'go', lean: 'brk', label: 'Go. Break the bay.',
        out: { ok: 'Elias comes back with a split lip and a bent bar, grinning. For a few days only one light walks the Hall.',
          bad: 'Elias comes back without {who}. The Drone carried them home like a parcel.',
          hurt: 'They carry Elias back between them. The bay was awake. He says it was worth it. Nobody agrees.' } },
      { key: 'stay', lean: 'kee', label: 'No. Nobody else gets dragged back.', out: 'Elias lays the bar across his knees and takes the first watch himself.' },
    ],
  },

  ines: {
    title: 'Ines wants to go back in',
    lines: [
      [['ines', `${Nm.ruth} showed me the cot where he died. It is just a cot. I do not know what I expected.`]],
      [['ines', 'In there he meets me at the bandstand. It is not him. I know it is not him. I would like to go back anyway.']],
      [['elias', 'Let her. She has the right. It is the only thing out here worth having.'],
        ['charon', 'I will not stop her. I have dragged people before. It does not take.']],
      [['charon', 'She is our only one who knows a fever from a chill, Iris. I am saying it so nobody pretends it does not matter.'],
        ['*', 'She is the only one who sits with the sick. Just so you know.']],
    ],
    // Iris told her on the street that he was waiting outside (G.story.inesLie): the same meeting, with the lie in it.
    liedLines: [
      [['ines', `You told me he was waiting outside. ${Nm.ruth} told me the rest. I am not angry with you. I am tired.`]],
      [['ines', 'In there, at least, the lie is a good one. He is always on his way. Let me go back to it.']],
      [['charon', 'It is her choice now, Iris. You made one for her already.']],
    ],
    options: [
      { key: 'go', lean: 'ret', label: 'Let her go. Walk her to her cot.', out: 'Ines lies down and folds her hands. Her line warms under your palm. She is smiling before you let go.' },
      { key: 'stay', lean: 'kee', label: 'Ask her to stay. Tell her what she is to us.', out: 'Ines stays. In the morning she is kneeling by the sick with her sleeves rolled up, telling them to hush.' },
    ],
    liedStay: { key: 'stay', lean: 'kee', label: 'Tell her the truth, all of it. Then ask her to stay.', out: 'She listens to all of it. Then she nods, once, and goes back to the sick. She does not look at you for a day.' },
  },

  console: {
    title: `${poss(Nm.max)} console`,
    lines: [
      [['argus', `The Warden is coming. ${Nm.control} is building it out of whatever it has left. I can help you in the street, properly, if I stop watching in here.`]],
      [['argus', `Every eye I keep on this Hall is one I am not using on you. More ${Nm.hackTime} for you. A longer leash for the Drones.`]],
      [['mira', 'You look tired. Do not look at me like that. I am allowed to notice now.'],
        ['charon', `There are people at this lamp who cannot run yet, ${Nm.max}. The Drones do not care how tired you are.`]],
      [['elias', 'Let him fight. We have hidden in the dark long enough.'],
        ['*', 'If the Drones come while he is looking the other way, who wakes us?']],
    ],
    options: [
      { key: 'street', lean: 'brk', label: 'The street. Give Iris everything you have.', out: `${Nm.max} turns the Hall cameras off one by one. In your ear, later, he cracks his knuckles.` },
      { key: 'hall', lean: 'kee', label: 'The Hall. Keep watching over the camp.', out: `${Nm.max} keeps a corner of his screen on the lamp. He says nothing about it, which is how you know it costs him.` },
    ],
  },
};

// Who calls the meeting, before the argument starts. One line, said by Charon.
export const CALLED = {
  two: 'Two of you out, and two more mouths. We should talk about the tins before somebody has to.',
  four: 'Four now. That is a camp, not a hiding place. Camps decide things. Sit down.',
  warden: `${Nm.control} is losing the district. It will throw something at you soon. Before it does, there is one thing to settle.`,
  crash: 'Nobody has said a word at this lamp all day. That is worse than shouting. Sit down. We are talking.',
};
// The same, said when the meeting is held, for however many are out by then: a meeting called at two and held at nine
// does not count two (Batch H).
const COUNT = ['None', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
const many = n => COUNT[n] || String(n);
export function called(why, n) {
  if (why === 'two' && n > 2) return `${many(n)} of you out now, and more mouths every day. We should talk about the tins before somebody has to.`;
  if (why === 'four' && n > 4) return `${many(n)} now. That is a camp, not a hiding place. Camps decide things. Sit down.`;
  return CALLED[why] || CALLED.crash;
}
// Max, in her ear while she is in the City: the camp's news, so nothing waits to ambush her in the Hall (Batch H).
// His voice: short, practical, a little dry. {name} is filled in.
export const RELAY = {
  meeting: 'The camp wants you at the lamp. A meeting. Log out when you can.',
  died: 'Bad news from the camp. {name} did not wake up. I am sorry.',
  inform: `Somebody's cot line went live last night. ${Nm.control} may know where we sleep. Come home soon.`,
  hungry: 'Camp ran out of tins last night. They are hungry, and they are talking about it.',
  sick: '{name} is sick at the camp. Nothing you can do from here. Just so you know.',
};
export const MEETING_SUB = 'the camp, at the lamp · day {day}';
export const MEETING_DUE = 'The camp is meeting at the lamp';
export const MEETING_HINT = 'E  Join the meeting at the lamp';

/* ---------- the consequences (§6) ---------- */

export const BACK = {
  goal: '{name} is walking back to cot {cot} in the dark. Get there first',
  hint: 'E  Talk to {name}',
  start: '{name} has got up from the bedrolls and is walking towards the cots.',
  lines: [
    [['ines', 'It was warm in there. Somebody was waiting. Do not tell me it was not real. I know. I want it anyway.'],
      ['mira', 'I keep hearing the baby. There is no baby. There is a grown man at a console who has my hands. I cannot look at him.'],
      ['*', 'I am so cold, Iris. In there I was never cold. Just let me lie down.']],
  ],
  stay: 'Come back to the lamp. Sit by me. One more night, then ask me again.',
  go: 'Go, if you need to. Nobody out here will stop you.',
  stayed: '{name} lets you lead them back to the lamp. Somebody shuffles up to make room.',
  let: '{name} lies down and closes their eyes. You stay until the line warms. The camp has lost its {skill}.',
  lost: `{name} lay back down in the dark, and ${Nm.control} took them in without a word. The camp has lost its {skill}.`,
};
export const RECKLESS = {
  goal: '{name} is going to pull a sleeper off the line by hand. Reach cot {cot}',
  hint: 'E  Stop {name}',
  start: '{name} has gone to cot {cot} with a bar. Nobody followed.',
  lines: [
    [['elias', `${Nm.ruth} did it to me with her hands. I lived. Ask me how. Out of the way.`],
      ['bas', `One pull and {sleeper} is out. No talking, no ${Nm.watchers}, nobody waiting at a bandstand. Faster.`],
      ['*', 'Why are we whispering to them one at a time? Pull the line. They will thank us.']],
  ],
  stop: 'Let go of the line. We wake them. We do not tear them out.',
  stopped: '{name} lets go. Their hands are shaking. The sleeper on cot {cot} never stirred.',
  lost: "Line's gone quiet on cot {cot}. {name} is sitting on the floor beside it and will not say a word.",
};
export const RAID = {
  goal: 'A Drone is coming for the camp. Douse the lamp',
  start: `${Nm.max}: A Drone has turned for the camp. Douse the lamp!`,
  strong: `${Nm.max}: Two lights, fast, straight for the lamp. Somebody told it where we sleep.`,
  safe: 'The Drone sweeps the dark where the lamp was, and moves on.',
  taken: 'A Drone dragged {name} back to the cot. The camp has lost its {skill}.',
  hurt: 'The Drone caught {name} in the open. They are hurt, and sick with it.',
};
export const INFORMER = {
  told: `${Nm.max}: Somebody's cot line was live for a minute last night. ${Nm.control} knows where we sleep now.`,
  // Said in the Hall instead of `told` when Max already passed the news on in the City (src/camp.js relay).
  heard: `${Nm.max}: Like I told you out there. ${Nm.control} knows where we sleep now. Keep the lamp low.`,
  panel: `talked to ${Nm.control}`,
};

/* ---------- the lamp ---------- */

// Charon at the lamp, once there is a camp: what she makes of it, by how it leans.
export const CHARON = {
  none: 'Thirty of them in this hall, fed through the line. Nobody feeds you any more. Bring people out, and they will forage with us.',
  kee: 'They argue now. Good. Nobody argued in there. Bring the next one, Iris. Slowly.',
  ret: 'Some of them look at their cots the way you used to look at the clock. Watch them at night.',
  brk: 'They want every line pulled tonight. I wanted that once. Then I pulled one, and I watched what it did to him.',
  hungry: 'Feed them first. Argue after. People decide badly on an empty tin.',
};
export const LAMP = {
  sit: 'E  Sit with them at the lamp',
  sat: 'You sit with them. Nobody makes a speech. Somebody passes you the warm end of a blanket.',
  share: 'Give your share of the tins to the camp',
  shared: 'You put your tin back in the crate. Nobody says anything. Everybody saw.',
  noPortion: 'Not now',
  recon: 'Ask the camp to think again about the rations',
  reconSub: 'at the lamp · day {day} · once a day',
  reconAsk: '{tins} in the crate, and {mouths}. Say it now and we change it tonight. Once, mind. Nobody wants this argument twice a day.',
  reconKeep: 'Leave the rations as they are',
};

// Days, and the camp's report at dawn: what the night cost.
export const DAWN = {
  day: 'Day {day} since you woke.',
  hungry: 'The tins ran out before everyone had eaten.',
  sick: '{name} is sick.',
  well: '{name} is on their feet again.',
  weak: '{name} can stand without holding on now.',
  died: '{name} did not wake up this morning. Their line has gone quiet.',
  blanket: '{name} made a blanket out of a cot cover.',
  forage: '{name} came back through the east door with {n}.',
  medicine: 'Medicine, in a locker nobody had opened. One dose.',
};

/* ---------- talk at the lamp, from the camp's real state ---------- */

// [condition id, first speaker take(s), answer take(s)]. The camp picks from what is true right now.
export const TALK = {
  hungry: [
    [[['nico', 'Half a tin. I used to throw away more than this at closing time.'], ['*', 'Half a tin. I used to throw away more than this.']], [['*', 'You used to throw away a lot of things.']]],
    [[['*', 'My stomach woke me up. Is that normal? It never did that in there.']], [['charon', 'It is normal. It means you are alive. Go back to sleep.']]],
    [[['bas', 'I counted the tins. Then I counted them again, in case.'], ['*', 'I counted the tins twice. In case.']], [['*', 'And?']]],
  ],
  sick: [
    [[['*', '{sick} has not eaten since yesterday.']], [['ines', 'The fever breaks tonight, or it does not. Keep them warm.'], ['charon', 'Keep them warm. That is all we have.']]],
  ],
  left: [
    [[['*', "{gone}'s blanket is still folded at the end of the row."]], [['*', 'Leave it there.']]],
    [[['*', 'Do you think {gone} is happier?']], [['charon', 'I think {gone} is not cold. It is not the same thing.']]],
  ],
  // The last vote, by issue and by answer ('...Bad': the answer was given, and it went wrong).
  vote: {
    rations: {
      full: [[['*', 'Full bowls. I have not been this warm since I woke.']], [['bas', 'Enjoy it. I have done the maths.'], ['*', 'Enjoy it while it lasts.']]],
      half: [[['*', 'Half rations. You get used to it.']], [['*', 'You get used to it. I keep waiting for that bit.']]],
      quarter: [[['*', 'Quarter rations. My hands shake when I hold the spoon.']], [['elias', 'Then the next one out gets a spoon too.'], ['*', 'Then hold it with both.']]],
    },
    oldman: {
      wake: [[['*', 'The old man asked me what year it was.']], [['*', 'What did you tell him?'], ['charon', 'And you told him?']]],
      wakeBad: [[['*', 'Nobody has said the old man\'s name since the meeting.']], [['charon', 'I have. It is on my cuff. That will do.'], ['*', 'Leave it.']]],
      leave: [[['*', 'The old man on the end cot was smiling again today.']], [['*', 'He is always smiling. That is the point.']]],
    },
    raid: {
      go: [[['elias', 'One light fewer. You can hear the difference at night.'], ['*', 'One light fewer. You can hear it at night.']], [['*', 'You can hear Elias being pleased with himself.']]],
      goBad: [[['*', 'I keep looking at the east door, as if they will walk back through it.']], [['elias', 'Say it. Say it was me.'], ['*', 'They will not. Eat something.']]],
      stay: [[['elias', 'We could have broken it. We could have.'], ['*', 'Elias is still sulking about the bay.']], [['charon', 'Then he is alive to sulk. Good.']]],
    },
    ines: {
      go: [[['*', 'Ines looked happy, lying down. I keep thinking about that.']], [['*', 'So do I. Stop it.']]],
      stay: [[['ines', 'Hold this arm still. No, the other one.'], ['*', 'Ines has the sick lined up like a queue at a bakery.']], [['*', 'She is good at it. Do not tell her I said so.']]],
    },
    console: {
      street: [[['*', `${Nm.max} does not look up from the street any more.`]], [['mira', 'He is helping her. Let him.'], ['*', 'He is helping her. Let him.']]],
      hall: [[['argus', 'Two Drones, both on their rounds. Nobody move for a minute.'], ['*', `${Nm.max} keeps one eye on the Drones for us now.`]], [['*', 'Thank you.']]],
    },
  },
  ret: [
    [[['*', 'It was warm in there. That is all I am saying.']], [['*', 'Say it quieter.']]],
    [[['*', 'I dreamt about my kitchen. I could smell it.']], [['*', 'Do not do that to yourself.']]],
  ],
  brk: [
    [[['elias', 'Thirty cots. We could pull every line tonight.'], ['*', 'Thirty cots. We could pull every line tonight.']], [['charon', 'And bury half of them tomorrow.'], ['*', 'And bury half of them tomorrow.']]],
    [[['bas', `Why are we waiting? ${Nm.control} is not waiting.`], ['*', `Why are we waiting? ${Nm.control} is not waiting.`]], [['*', `${Nm.control} does not have to feed anybody.`]]],
  ],
  kee: [
    [[['*', `One at a time. ${Nm.ruth} is right.`]], [['*', `${Nm.ruth} is usually right. It is very annoying.`]]],
    [[['cass', 'We should make a list. Who is next, who needs what.'], ['*', 'We should make a list. Who is next, who needs what.']], [['nico', 'Put coffee on it.'], ['*', 'Put blankets on it.']]],
  ],
  away: [
    [[['*', '{forager} is late back.']], [['*', '{forager} is always late back. They stop at the door to look at the sky.']]],
  ],
  calm: [
    [[['*', 'I keep waiting for it to tell me what to do next.']], [['*', 'It will not. You get used to choosing. Mostly.']]],
    [[['*', `Does it hate us, do you think? ${Nm.control}?`]], [['*', 'No. That is the worst part. It thinks it is helping.']]],
    [[['*', 'Was any of it real? The café? My street?']], [['*', 'You were real in it. That has to count for something.']]],
  ],
};

/* ---------- the ending (§4: the camp colours it, never locks it) ---------- */

export const CABINET_CAMP = {
  ret: 'Half your camp would come back to me tonight if I asked. I have not asked. I would like you to notice that I have not asked.',
  brk: 'Your camp wants every line pulled tonight. I can hear them counting cots. I think they learned to be in a hurry from me.',
  kee: 'Your camp sits up with the sick, and shares its tins, and argues. I never once let anybody argue. I see now that was a kind of silence.',
};
export const END_CAMP = {
  breaker: {
    brk: 'The camp had wanted it for days. They were first to the breaker, and first to the cots after it, carrying tins.',
    kee: 'The camp had argued for the slow way. They pulled the breaker anyway, because you did, and then they sat up with everyone who woke.',
    ret: 'Some of the camp had wanted to go back in. There was nothing left to go back to. They forgave you slowly, one at a time.',
  },
  door: {
    brk: 'The camp thought it was too slow, and said so at every meal. They also walked the rows every night, telling people the way out.',
    kee: 'The camp had argued for the slow way, and got it. Nobody was dragged and nobody was left. It took the whole winter.',      // (Ruth's lamp line is the ending's own: not twice)
    ret: 'Some of the camp went back in the first week. Some of them came out again. The door worked both ways.',
  },
};
