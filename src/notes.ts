// What each tell might mean, and who says so. Sources range from controlled
// studies to interview folklore, so every note also offers an ordinary reason.
const spyTheLie = [
  'Spy the Lie, chapter summary',
  'https://www.supersummary.com/spy-the-lie/chapters-3-5-summary',
]
const meyer = [
  'Pamela Meyer, How to spot a liar',
  'https://www.ted.com/talks/pamela_meyer_how_to_spot_a_liar/transcript',
]
const leb = (author: string) => [
  author + ', FBI Law Enforcement Bulletin (2008)',
  'https://leb.fbi.gov/file-repository/archives/jan08leb.pdf',
]
const ekman = [
  'Paul Ekman on gestures',
  'https://www.paulekman.com/blog/nonverbal-communication-and-deception/',
]
const gesture = ['Sporer & Schwandt on movement', 'https://doi.org/10.1037/1076-8971.13.1.1']
const voice = ['Sporer & Schwandt on speech', 'https://doi.org/10.1002/acp.1190']
const blink = ['Leal & Vrij on blinking', 'https://doi.org/10.1007/s10919-008-0051-0']
const head = {
  source: ekman,
  note: 'Ekman calls a brief gesture that contradicts the words an emblematic slip. Listen for emphasis, a quotation or a response to the other speaker before reading it as disagreement.',
}
export const fieldNotes: Record<string, { source: string[]; note: string }> = {
  brow: {
    source: ['Clift & Rossi on eyebrow raises', 'https://doi.org/10.7146/si.v6i3.142897'],
    note: 'A quick eyebrow flash can invite a response. Watch what happens just after the speaker makes a joke or hints at something.',
  },
  furrow: {
    source: ['Marono et al. on gesture sequences', 'https://doi.org/10.1007/s11896-017-9238-9'],
    note: 'In a study of recorded answers, a furrow sometimes came just before a head tilt or shake. Watch the order of the movements. Concentrating can also bring the brows together.',
  },
  smile: {
    source: ['In Search of Duping Delight', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9537388/'],
    note: 'One idea behind “duping delight” is that a smile slips out after a successful bluff. Watch the corners of the mouth as the smile fades. Speech can stretch them too.',
  },
  both: {
    source: ['Jehoul et al. on shrugs', 'https://doi.org/10.1515/lingvan-2016-0082'],
    note: 'Watch the palms and eyebrows as the shoulders rise. A shrug can express uncertainty or suggest the answer seems obvious.',
  },
  tilt: {
    source: ['Marono et al. on gesture sequences', 'https://doi.org/10.1007/s11896-017-9238-9'],
    note: 'Both groups in the study tilted their heads. Look back a second for a brow movement or a question from the other speaker.',
  },
  nod: head,
  shake: head,
  rebound: {
    source: blink,
    note: 'In a small experiment, participants blinked less while giving a fabricated account and more just afterwards. Check where this pause falls in the answer. Concentrating can produce a similar pattern.',
  },
  burst: {
    source: blink,
    note: 'Timing matters more than the blink count. Compare the burst with the last long pause and the end of the sentence. Dry eyes and glare also cause rapid blinking.',
  },
  lips: {
    source: [
      'Joe Navarro on lip compression',
      'https://www.psychologytoday.com/us/blog/spycatcher/200911/the-lips-dont-lie',
    ],
    note: 'Navarro looks for lip compression as a sign of tension. Compare the hold with the person’s usual pauses between words.',
  },
  touch: {
    source: [
      'Joe Navarro on self-touch',
      'https://www.psychologytoday.com/us/blog/spycatcher/200911/body-language-secrets-of-the-neck',
    ],
    note: 'Navarro describes face and neck touching as possible self-soothing. The camera measures proximity in the image. Replay to check whether the hand actually makes contact.',
  },
  shrug: {
    source: ekman,
    note: 'Ekman describes a partial shrug that can slip out while someone sounds certain. Check the words and whether the person is simply changing position.',
  },
  freeze: {
    source: [
      'Joe Navarro on stillness',
      'https://www.psychologytoday.com/us/blog/spycatcher/201108/body-language-basics',
    ],
    note: 'A sudden stop can mark a shift in attention or tension. Replay the preceding question and listen for a pause at the same time.',
  },
  quiet: {
    source: gesture,
    note: 'Some studies found less hand movement during fabricated accounts. This comparison uses the same visible wrist before and after the slowdown.',
  },
  rhythm: {
    source: ['Hillman, Vrij & Mann on hand gestures', 'https://doi.org/10.1111/j.2044-8333.2011.02014.x'],
    note: 'In one interview experiment, truth tellers used more rhythmic gestures. Watch whether the hand movements follow the stressed words.',
  },
  gaze: {
    source: ['Wiseman et al. on eye movements', 'https://doi.org/10.1371/journal.pone.0040259'],
    note: 'What word lands just before the glance? Watch for the moment the eyes flick back to their starting position.',
  },
  away: {
    source: ['Glenberg et al. on gaze and recall', 'https://pubmed.ncbi.nlm.nih.gov/9701957/'],
    note: 'Watch for a detail the speaker has to dig up. In memory experiments, people often looked away when a question got harder.',
  },
  steady: {
    source: ['Mann et al. on eye contact', 'https://doi.org/10.1007/s10919-012-0132-y'],
    note: 'In an airport study, people who lied appeared to make more deliberate eye contact. Replay the change from scanning to holding still. Can you see who they’re looking at?',
  },
  closure: {
    source: ['Hömke et al. on long blinks', 'https://doi.org/10.1371/journal.pone.0208030'],
    note: 'Look for the end of a sentence or a nod. In a conversation experiment, speakers gave shorter answers when a virtual listener blinked slowly.',
  },
  pause: {
    source: ['Zhang et al. on speech timing', 'https://doi.org/10.1371/journal.pone.0263852'],
    note: 'Players in a bluffing game paused longer and more often when they lied. Listen for what comes next, especially a restart or a change of wording.',
  },
  pitch: {
    source: voice,
    note: 'Studies found a small average rise in pitch during deceptive speech. Listen for a change in emphasis, background music or a different voice.',
  },
  delay: {
    source: voice,
    note: 'Longer response times appeared in some deception studies. Check the difficulty of the question, interruptions and editing before interpreting the gap.',
  },
  oath: {
    source: [
      'Police1 on verbal clues',
      'https://www.police1.com/police-products/investigation/articles/verbal-clues-to-a-lie-GtxOfHsHv5nhXH6A/',
    ],
    note: 'Police interview training lists swearing on a Bible as a warning sign, since it sells the claim without adding to it. Some people swear by habit. Listen for whether an actual answer follows.',
  },
  honesty: {
    source: spyTheLie,
    note: 'The CIA trainers behind “Spy the Lie” call “frankly” and “honestly” perception qualifiers, words that dress up a claim. Plenty of people use them for emphasis, so check how often this speaker does.',
  },
  character: {
    source: spyTheLie,
    note: 'The book separates convincing from conveying. Describing your good character isn’t the same as denying the act. Was there a direct “no” anywhere in the reply?',
  },
  denial: {
    source: meyer,
    note: 'Pamela Meyer points to formal wording such as “I did not” as a denial that tries too hard. It’s also how people speak when they’re angry, or reading a prepared statement.',
  },
  distance: {
    source: meyer,
    note: 'Meyer’s example is “that woman” in place of a name. A 2015 review of 44 studies also found that people who lied distanced themselves more, though the effects were small.',
  },
  stall: {
    source: spyTheLie,
    note: 'Praising the question or asking what it means buys time to think. Check whether the answer that follows deals with the question. Media training teaches the same habit.',
  },
  echo: {
    source: spyTheLie,
    note: 'Repeating a question can cover a pause while someone works out what to say. It also helps on a bad line or a stage, where the audience may have missed it.',
  },
  counter: {
    source: [
      'Jack Schafer, retired FBI agent',
      'https://www.psychologytoday.com/us/blog/let-their-words-do-the-talking/201712/detecting-deception-is-possible-not-easy',
    ],
    note: 'Schafer lists answering a question with a question among the cues worth noting. He also says no single cue works alone. Was the first question clear?',
  },
  referral: {
    source: spyTheLie,
    note: 'Pointing to an earlier answer can make a claim feel settled through repetition. Scroll back and check whether the speaker did say it.',
  },
  memory: {
    source: leb('Robert Wells'),
    note: 'An FBI bulletin on lies of omission lists “I cannot recall” among the phrases that show little commitment to an answer. Memory does fail. Is this a detail most people would keep?',
  },
  closer: {
    source: leb('Vincent Sandoval'),
    note: '“That’s about it” can mark an account with a piece missing. An open question about the ending usually settles it.',
  },
  bridge: {
    source: leb('John Schafer'),
    note: 'Schafer calls these text bridges. They carry a story over a gap, and honest people use them to skip the dull parts. Decide whether the missing stretch matters.',
  },
  started: {
    source: leb('Vincent Sandoval'),
    note: 'Sandoval, an FBI Academy instructor, asks whether an action that was “started” ever finished. Listen for an interruption the speaker leaves out.',
  },
  hedging: {
    source: ['Hauch et al. on language and deception', 'https://doi.org/10.1177/1088868314556539'],
    note: '“Spy the Lie” counts “basically” and “probably” as ways to hold something back. The research disagrees. A review of 44 studies found liars sounded no less certain than anyone else.',
  },
}
