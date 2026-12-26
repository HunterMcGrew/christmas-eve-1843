// Every spoken line in the town. The game and pack-voices.mjs both read this file, so ids always match.
// talk = [opening, [your reply, their answer, pennies it costs], ...]
export const ROLES = {
  gent: {
    name: 'A gentleman',
    bark: [
      'Compliments of the season to you!',
      'Good heavens, is that the time?',
      'I have forgotten the brandy. She will have my head.',
    ],
    talk: [
      [
        'A merry Christmas to you! Have you ever seen such a crush in the shops?',
        [
          'What are you shopping for?',
          'A pair of gloves for my wife. It is gloves every year. I live in fear of the day she counts them.',
        ],
        [
          'Which way to the square?',
          'Make for the great fir tree. If you reach the river, you have gone too far, and you will be wet.',
        ],
        ['Merry Christmas, sir.', 'And to you, and to all whom you hold dear.'],
      ],
      [
        'Have you read this new ghost story by Mister Dickens? It came out only last week.',
        [
          'Is it any good?',
          "I read it at one sitting, and then I raised my clerk's wages. I still do not know quite what came over me.",
        ],
        [
          'I do not care for ghosts.',
          'Then I should not look too closely at the door knockers in this town.',
        ],
      ],
    ],
  },
  father: {
    name: 'A father heading home',
    bark: [
      'Mind your backs, father coming through!',
      'Home at last. Home at last.',
      "They'll be asleep if I don't hurry.",
    ],
    talk: [
      [
        "Can't stop long, friend. Twelve hours at the works, and four little ones with their noses on the window glass.",
        [
          'What is in the parcel?',
          'A wooden horse. I carved it myself in my dinner hours. One leg is short, so we shall say he is trotting.',
        ],
        [
          'Is it far to go?',
          'Two streets and three flights of stairs. I could do it blindfold tonight.',
        ],
        ['Hurry home, then.', "God bless you. I believe I'll run!"],
      ],
      [
        'Smell that? Every kitchen in London has a pudding on the boil tonight.',
        [
          'Is there one in yours?',
          'The size of a cannonball, and about as heavy. My wife is a marvel.',
        ],
        ['You look worn out.', 'I was, till I turned the corner and saw the lamps being lit.'],
      ],
    ],
  },
  elder: {
    name: 'An old gentleman',
    bark: ['We had proper winters when I was a boy.', 'Slowly does it. Slowly does it.'],
    talk: [
      [
        'I remember when the river froze so hard they held a fair on it. They walked an elephant across, you know.',
        [
          'An elephant? Truly?',
          'By Blackfriars Bridge, in the year fourteen. I was closer to it than I am to you.',
        ],
        [
          'It is cold enough tonight.',
          'This? This is a mild spring evening. Button your coat, and stop complaining.',
        ],
      ],
    ],
  },
  lady: {
    name: 'A lady',
    bark: [
      'Oh, do look at the lights!',
      'Only three more shops, I promise.',
      'I simply must find a ribbon.',
    ],
    talk: [
      [
        'Is it not beautiful, how the lamplight catches the snow? I have walked past my own street twice.',
        [
          'What is on your list?',
          'Oranges, candles, a hoop for my nephew, and patience for my mother-in-law. They are out of patience everywhere.',
        ],
        [
          'May I carry something?',
          'How very kind. But if I put one thing down, the whole tower will fall.',
        ],
        ['Good evening, madam.', 'Good evening. Do mind the ice by the kerb.'],
      ],
      [
        'They say the Queen has a tree indoors at Windsor, with candles on it. A whole tree, in the drawing room!',
        ['There is one in the square.', 'I have seen it! My husband says it will never catch on.'],
        [
          'It sounds like a fire hazard.',
          'Prince Albert keeps a footman beside it with a wet sponge upon a stick. I am told so on good authority.',
        ],
      ],
    ],
  },
  mum: {
    name: 'A mother',
    bark: ['Stay where I can see you!', 'Hold my hand by the road.'],
    talk: [
      [
        "If you hear one more word about toys, it was not from me. We have been at this window since four o'clock.",
        [
          'They seem very hopeful.',
          'Hope costs nothing, thank heaven. Between ourselves, I bought it on Tuesday. It is under the bed.',
        ],
        ['Christmas is for children.', 'So it is. The washing up is for mothers.'],
      ],
    ],
  },
  worker: {
    name: 'A maid on an errand',
    bark: ['Cook wants cloves, and Cook wants them now!', 'Pardon me, pardon me!'],
    talk: [
      [
        "I've been sent out for suet, sixpence of cloves and a goose. I've got the cloves.",
        [
          'Try the poulterer.',
          "I did. There was one goose left, and it looked at me. I couldn't do it.",
        ],
        [
          'Do you get Christmas Day off?',
          "From two o'clock. I'm to walk home to my mum, with a pie, and nobody can ring a bell at me till Boxing Day.",
        ],
      ],
    ],
  },
  boy: {
    name: 'A small boy',
    bark: ['Got you! Right in the hat!', "You can't catch me!"],
    talk: [
      [
        'Do you want to see the longest slide in all of London? We made it ourselves!',
        ['How long is it?', 'As long as three horses! Tommy went down it on his face.'],
        ['Is it safe?', "No! That's the good part!"],
      ],
    ],
  },
  girl: {
    name: 'A small girl',
    bark: ["It's snowing on my nose!", 'Is it Christmas yet?'],
    talk: [
      [
        'I am being good until tomorrow. It is very difficult.',
        [
          'Only until tomorrow?',
          'Mama said till New Year. But I think that is too much to ask of anyone.',
        ],
        [
          'What do you wish for?',
          "A doll with real shoes. And for Papa's cough to go away. But mostly the cough.",
        ],
      ],
    ],
  },
  beggar: {
    name: 'A beggar',
    bark: [
      'Spare a penny, sir? A penny for a crust?',
      "Any change, kind soul? It's bitter cold tonight.",
      "God bless you, even if you've nothing to give.",
    ],
    talk: [
      [
        "A penny, friend? I don't ask for much. It's only that the stones get cold after dark.",
        [
          'Give a penny.',
          "Bless you. That's soup, and bread to go in it. You've made my Christmas, and I mean that.",
          1,
        ],
        [
          'How did you come to this?',
          "I was a sailor for nineteen years. Then I had a bad fall, and the ship sailed on. The sea doesn't keep your place for you.",
        ],
        [
          'I have nothing to give.',
          "You stopped, didn't you? Most people don't. That's something.",
        ],
      ],
    ],
  },
  beggarw: {
    name: 'A poor widow',
    bark: ["A ha'penny for the little ones?", 'Please, if you can spare it.'],
    talk: [
      [
        "Forgive me for asking. It's for the children's supper. I took in sewing, till my eyes went.",
        [
          'Give a penny.',
          "Oh, thank you. They'll have a hot potato each, and sleep warm for it. A merry Christmas to you.",
          1,
        ],
        [
          'Where are your children?',
          "By the baker's wall, where the oven warms the bricks. The baker pretends not to notice. He's a good man.",
        ],
        ['I am sorry, not tonight.', 'Never mind, dear. Go safely.'],
      ],
    ],
  },
  lamp: {
    name: 'A lamplighter',
    bark: ['Another one lit!', 'There she goes. Lovely.', 'Evening! Mind the ladder.'],
    talk: [
      [
        "Evening! Seventy lamps on my round, every one by hand. Up with the pole, turn the tap, and there's your light.",
        [
          'Do you ever tire of it?',
          "On a wet Tuesday in March, yes. On Christmas Eve? I'd do it for nothing. Don't tell the gas company.",
        ],
        [
          'What happens at dawn?',
          "I go round and put them all out again. It's a daft job, when you say it out loud.",
        ],
        [
          'It looks beautiful.',
          "Doesn't it just? Look back down the street sometime. I always do.",
        ],
      ],
    ],
  },
  peeler: {
    name: 'A constable',
    bark: ['Move along, please. Move along.', "All's well! All's well!"],
    talk: [
      [
        'Evening. Keep a hand upon your purse. Christmas Eve is a working night for pickpockets.',
        [
          'Any trouble tonight?',
          'One stolen pudding. We recovered most of it. The suspect was still chewing.',
        ],
        [
          'May I drive that carriage?',
          "If it's standing idle, I see no harm in it. Keep to the left, and mind the people on foot.",
        ],
        ['Thank you, constable.', 'Only doing my duty. Merry Christmas.'],
      ],
    ],
  },
  scrooge: {
    name: 'Mr. Scrooge',
    bark: [
      'Bah! Humbug!',
      "A poor excuse for picking a man's pocket, every twenty-fifth of December!",
    ],
    talk: [
      [
        'What do you want? If it is money, you may have none. If it is merriment, you may have less.',
        [
          'Merry Christmas, Mr. Scrooge!',
          'Every idiot who goes about with Merry Christmas on his lips should be boiled with his own pudding, and buried with a stake of holly through his heart!',
        ],
        [
          'Will you give to the poor?',
          'Are there no prisons? And the union workhouses, are they still in operation? I am very glad to hear it. Good afternoon!',
        ],
        [
          'Is that your door knocker?',
          'It is a knocker. There is nothing at all particular about it. Why? What did you see? What did you see?',
        ],
      ],
    ],
  },
  bob: {
    name: 'Bob Cratchit',
    bark: ['The whole day, Tim! He gave me the whole day!'],
    talk: [
      [
        'A merry Christmas! I am let off for the whole of tomorrow. I have been down that ice slide twenty times in honour of it.',
        [
          'Is Mr. Scrooge so very bad?',
          'He is the founder of the feast, in his way. My wife would put it differently. She has a great gift for putting things.',
        ],
        [
          'How is your boy?',
          'As good as gold, and better. He told me he hoped the people saw him in church, for it might be pleasant to them to remember upon Christmas Day who made lame beggars walk.',
        ],
      ],
    ],
  },
  tim: {
    name: 'Tiny Tim',
    bark: ['Look, father, the lamps!'],
    talk: [
      [
        'Hello! Father says there will be a goose. A real one!',
        [
          'What do you like best?',
          "The singing copper. That's the wash boiler, you know. The pudding goes in it, and it sings.",
        ],
        ['Merry Christmas, Tim.', 'God bless us, every one!'],
      ],
    ],
  },
  carol: {
    name: 'A carol singer',
    bark: [],
    talk: [
      [
        'Did you like it? Edward was flat, but he is always flat. We sing louder to hide him.',
        [
          'Give a penny.',
          'Oh, how generous! It is all for the foundling children. You shall have the next one in your honour!',
          1,
        ],
        ['You sing beautifully.', 'You are very kind. It is mostly the hot punch.'],
        [
          'What do you sing next?',
          'God Rest You Merry, then The First Nowell, then our feet freeze and we go in for soup.',
        ],
      ],
    ],
  },
  chestnut: {
    name: 'The chestnut man',
    bark: ['Hot chestnuts! All hot! A penny a score!', 'Warm your hands, warm your belly!'],
    talk: [
      [
        'Hot chestnuts! Twenty for a penny. They warm you twice: once in the pocket, and once in the stomach.',
        [
          'Buy some for a penny.',
          "There you are. Mind your fingers, they're straight off the coals.",
          1,
        ],
        [
          'How is business?',
          'Every cold night is a good night. I pray for snow, like the children do, but I keep accounts of it.',
        ],
      ],
    ],
  },
  stall: {
    name: 'A market trader',
    bark: [
      'Oranges, sweet oranges! Two for a penny!',
      'Holly and ivy! Fresh cut this morning!',
      'Last of the puddings, my loves!',
    ],
    talk: [
      [
        "Come along, my love, I'm packing up at eight. What will it be?",
        [
          'An orange for a penny.',
          "All the way from Seville, that is. It's seen more of the world than I have.",
          1,
        ],
        ['What sells best?', "Mistletoe. Nobody ever says who it's for. They all go red."],
      ],
    ],
  },
  news: {
    name: 'A newsboy',
    bark: [
      'Evening paper! Read all about it!',
      "Mister Dickens' ghost story sells out! Read all about it!",
    ],
    talk: [
      [
        "Paper, sir? Christmas Eve, eighteen forty-three! It'll be worth something one day!",
        [
          'Buy one for a penny.',
          "Ta very much! Page four is the good one. It's got a murder in it.",
          1,
        ],
        [
          'What is the news?',
          "Six thousand copies of Mister Dickens' book, and every last one sold by tonight! It costs five shillings, though. I'll wait for someone to drop one.",
        ],
      ],
    ],
  },
  holly: {
    name: 'A holly seller',
    bark: ['Holly for your hat, sir? Holly for your door?'],
    talk: [
      [
        'Sprig of holly? I walked out to Hampstead before it was light to cut it.',
        [
          'Buy a sprig for a penny.',
          'There. It suits you. You look like a pudding, in the nicest way.',
          1,
        ],
        ['That is a long walk.', "It's not so bad. It's downhill coming back, and I sing."],
      ],
    ],
  },
  sweep: {
    name: 'A chimney sweep',
    bark: ['Sweep! Chimneys swept!'],
    talk: [
      [
        "Shake my hand, it's good luck! It washes off by Easter.",
        ['Shake hands.', 'There! Luck for a year. If you get any, come back and share it.'],
        [
          'Is there work on Christmas Eve?',
          'The best night for it! Nobody wants Father Christmas getting stuck.',
        ],
      ],
    ],
  },
  organ: {
    name: 'The organ grinder',
    bark: [],
    talk: [
      [
        'It plays only three tunes. But I am told I turn the handle with great feeling.',
        ['Give a penny.', 'Thank you, my friend. For that, I turn it with twice the feeling.', 1],
        [
          'Do the neighbours mind?',
          'One gentleman pays me to play. Another pays me to go away. It is a good street.',
        ],
      ],
    ],
  },
  vicar: {
    name: 'The vicar',
    bark: ['Midnight service, all are welcome!'],
    talk: [
      [
        'Good evening. You will find the doors open until midnight, and the stove lit, whether or not you mean to pray.',
        [
          'Do many come in?',
          'More on cold nights than warm ones. I have never thought that a thing to complain about.',
        ],
        [
          'The bells are lovely.',
          'The ringers have been at the ale since noon. It is a miracle we expect every year, and every year it is granted.',
        ],
      ],
    ],
  },
  skater: {
    name: 'A skater',
    bark: ['Look out! I cannot stop!', 'It is quite easy, once you stop thinking!'],
    talk: [
      [
        'Do come on! The ice is a foot thick, and I have only fallen seven times!',
        [
          'I would rather watch.',
          'That is what my sister said. She has gone past us twice now, backwards.',
        ],
        [
          'Is there a trick to it?',
          'Bend your knees, look where you are going, and choose somebody soft to fall on.',
        ],
      ],
    ],
  },
};

// Short exchanges that people have with each other as you walk by: [role, line].
export const SCENES = {
  toy: [
    [
      ['boy', "Papa, look! The rocking horse! He's looking right at me!"],
      ['father', "He is a handsome fellow. He'd eat us out of house and home."],
      ['boy', "He's made of wood, Papa."],
      ['father', "Then he'd eat the table."],
    ],
    [
      ['girl', 'Mama, please may I have that doll? The one in the blue dress?'],
      ['mum', 'We shall see what Christmas morning brings, my love.'],
      ['girl', 'You always say that.'],
      ['mum', 'And Christmas always comes, does it not?'],
    ],
    [
      ['boy', 'Just one tin soldier, Mama! He could stand guard on the pudding!'],
      ['mum', 'From whom?'],
      ['boy', 'From me.'],
    ],
  ],
  dress: [
    [
      ['girl', 'Oh, Mum, the red one! Look how it shines!'],
      ['mum', 'You would trip over that hem before you reached the door.'],
      ['girl', 'I should trip beautifully.'],
    ],
    [
      ['girl', 'Could I wear a dress like that when I am grown?'],
      ['mum', 'You may wear it when you are ten feet tall. Come here, your nose is frozen.'],
      ['girl', 'One more minute. Please?'],
    ],
  ],
  turkey: [
    [
      ['lady', 'Is that the prize turkey? It is bigger than my youngest!'],
      [
        'gent',
        'He never could have stood upon his legs, that bird. He would have snapped them off like sticks of sealing wax.',
      ],
    ],
  ],
  bob: [
    [
      ['tim', 'Will there be snow tomorrow, father?'],
      ['bob', 'Heaps of it, Tim. I have ordered it specially.'],
      ['tim', 'God bless us, every one!'],
    ],
  ],
};

// What people shout when your carriage comes too close.
export const YELPS = {
  m: ['Steady on!', 'Mind the road, sir!'],
  f: ['Good gracious!', 'Look where you are driving!'],
};

// Buying the toy or the dress in the window, for the child who wants it.
export const GIFTS = {
  toy: [
    'Buy it for the child. (3 pennies)',
    'For me? Truly? Oh, thank you! Thank you! I shall never ask for anything ever again! Until my birthday.',
    3,
  ],
  dress: [
    'Buy the dress for her. (3 pennies)',
    'Mum! Mum, did you hear? It is for me! I am going to sleep in it!',
    3,
  ],
};

/** Every line with its file id. */
/** The errand: a letter from Fred to his uncle. Each person knows one thing: 0 the street, 1 the house, 2 that he is home. */
export const QUEST = {
  gent: [
    0,
    'Scrooge? Of Scrooge and Marley? His rooms are in Candlewick Street, just off the square. I would sooner visit the dentist.',
  ],
  lady: [
    0,
    'Mr. Scrooge lives in Candlewick Street, I am sorry to say. My husband owes him forty pounds.',
  ],
  father: [
    0,
    "Old Scrooge? Candlewick Street. I'd sooner carry this parcel twice round London than knock at his door.",
  ],
  news: [0, 'Scrooge? Candlewick Street! He reads my paper over my shoulder, and never buys one.'],
  lamp: [
    1,
    "I light the lamp outside his house. The grey stone one, beside the dressmaker's. He asked me to put it out again.",
  ],
  peeler: [
    1,
    "A grey stone house, next to the dressmaker's. You will see no candle in the window. He says that darkness is cheap.",
  ],
  mum: [
    1,
    "We cross the road when we pass it. It's the grey stone house, next door to the dressmaker's.",
  ],
  chestnut: [
    1,
    "Him? Stone house, by the dressmaker's. I offered him a chestnut once. He asked me what it would fetch.",
  ],
  carol: [
    2,
    'We sang at his keyhole, and he came at us with a ruler! He is on his doorstep now, being cross at the snow.',
  ],
  boy: [
    2,
    "He chased us with a ruler! He's on his step right now. Look for the big brass knocker!",
  ],
  girl: [
    2,
    "He is on his doorstep, by the big brass knocker. Please don't tell him that I told you.",
  ],
  beggar: [
    2,
    "He gave me some advice, once. He told me to go away. He's at his door now, by the great brass knocker.",
  ],
  elder: [
    0,
    'Ebenezer Scrooge? Candlewick Street. I knew him as a boy. He used to sing, you know. Very badly.',
  ],
  worker: [
    0,
    "Him in Candlewick Street? I'd not take a message there for a shilling. Well, for a shilling I might.",
  ],
  organ: [
    0,
    'Signor Scrooge, in Candlewick Street. He paid me one penny to stop. It is the only time he has paid for anything.',
  ],
  vicar: [
    0,
    'Candlewick Street, just off the square. I have kept a seat for him these seven Christmases. It is a very clean seat.',
  ],
  stall: [
    1,
    "Grey stone house, my love, next to the dressmaker's. He came out once to ask why my oranges were so cheerful.",
  ],
  sweep: [
    1,
    "I swept his chimney once! Grey stone house, by the dressmaker's. There was no soot in it. He never lights the fire.",
  ],
  beggarw: [
    1,
    "The stone house, dear, beside the dressmaker's. He gave us nothing. But he looked back. I did see him look back.",
  ],
  holly: [
    2,
    "I tried to sell him a sprig. He's on his own doorstep, by the brass knocker, telling the snow to get off.",
  ],
  bob: [
    2,
    'Mr. Scrooge? I left him on his own doorstep, beside that great brass knocker. Do wish him a merry Christmas. Somebody ought to.',
  ],
  tim: [
    2,
    "Father says he'll be at his door, by the big knocker. I hope somebody gives him a nice Christmas.",
  ],
  skater: [
    2,
    'Mr. Scrooge? We passed him just now, standing at his door by the brass knocker, glaring at the moon!',
  ],
};
export const LETTER = [
  [
    'I bring a letter from your nephew.',
    'From Fred? He asks me to dine tomorrow, I suppose. He asks me every year. Every single year. Leave it on the step. No. No, give it here.',
  ],
  [
    'Will you go to him, sir?',
    'Bah! I shall think about it. Are you waiting for a penny? Here. One. And do not breathe a word of it to Cratchit.',
  ],
];
export function allLines() {
  const out = [];
  for (const [k, [, text]] of Object.entries(QUEST)) out.push({ id: `${k}-q`, role: k, text });
  LETTER.forEach(([, text], i) => out.push({ id: `scrooge-q${i}`, role: 'scrooge', text }));
  for (const [k, r] of Object.entries(ROLES)) {
    r.bark.forEach((t, i) => out.push({ id: `${k}-b${i}`, role: k, text: t }));
    r.talk.forEach(([open, ...reps], i) => {
      out.push({ id: `${k}-t${i}`, role: k, text: open });
      reps.forEach((rep, j) => out.push({ id: `${k}-t${i}-${j}`, role: k, text: rep[1] }));
    });
  }
  for (const [k, list] of Object.entries(SCENES))
    list.forEach((s, i) =>
      s.forEach(([role, text], j) => out.push({ id: `s-${k}-${i}-${j}`, role, text })),
    );
  YELPS.m.forEach((text, i) => out.push({ id: `yelp-m${i}`, role: 'gent', text }));
  YELPS.f.forEach((text, i) => out.push({ id: `yelp-f${i}`, role: 'lady', text }));
  for (const k in GIFTS)
    for (const role of ['boy', 'girl'])
      out.push({ id: `gift-${k}-${role}`, role, text: GIFTS[k][1] });
  return out;
}
