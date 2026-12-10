"use strict";
/* Padhai Desk extra question bank: thousands of generated practice questions
   and facts. Everything is built in the browser, so the tutor still works
   without a server or API key. */
(function () {
  const KB = [];
  const existing = Array.isArray(window.TUTOR_KB) ? window.TUTOR_KB : [];
  const joinList = items => items.length === 1 ? items[0] : items.slice(0, -1).join(", ") + " and " + items[items.length - 1];
  const key = s => String(s == null ? "" : s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const seen = new Set(existing.map(e => key(e.q)));
  const clean = s => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  function add(q, a, t) {
    q = clean(q); a = clean(a);
    if (!q || !a) return;
    const k = key(q);
    if (!k || seen.has(k)) return;
    seen.add(k);
    KB.push({ q, a, t: clean(t || "") });
  }

  /* ---------- 1. Reading and writing numbers ---------- */
  const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
    "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
  const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
  function numberWords(n) {
    if (n < 20) return ONES[n];
    if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? "-" + ONES[n % 10] : "");
    if (n < 1000) return ONES[Math.floor(n / 100)] + " hundred" + (n % 100 ? " " + numberWords(n % 100) : "");
    return ONES[Math.floor(n / 1000)] + " thousand" + (n % 1000 ? " " + numberWords(n % 1000) : "");
  }
  const group = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  for (let n = 1; n <= 2026; n++) {
    add("How do you write " + group(n) + " in words?",
      group(n) + " is written as " + numberWords(n) + ".",
      "maths number names place value writing numbers");
  }

  /* ---------- 2. Roman numerals ---------- */
  const ROMAN = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"],
    [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
  function toRoman(n) {
    let out = "";
    for (const [value, symbol] of ROMAN) {
      while (n >= value) { out += symbol; n -= value; }
    }
    return out;
  }
  for (let n = 1; n <= 2026; n++) {
    add("What is " + n + " in Roman numerals?", n + " = " + toRoman(n) + ".", "maths roman numerals numbers");
  }
  for (let n = 1; n <= 2026; n++) {
    add("What is " + toRoman(n) + " in numbers?", toRoman(n) + " = " + n + ".", "maths roman numerals numbers");
  }

  /* ---------- 3. Synonyms ---------- */
  const synonyms = [
    ["able", "capable"], ["abundant", "plentiful"], ["accurate", "correct"], ["active", "energetic"],
    ["adequate", "sufficient"], ["afraid", "scared"], ["agreeable", "pleasant"], ["alert", "attentive"],
    ["amazing", "astonishing"], ["ambitious", "driven"], ["ancient", "old"], ["angry", "furious"],
    ["annual", "yearly"], ["anxious", "worried"], ["apparent", "obvious"], ["appropriate", "suitable"],
    ["artificial", "fake"], ["attractive", "appealing"], ["automatic", "mechanical"], ["available", "accessible"],
    ["aware", "conscious"], ["awful", "terrible"], ["bad", "poor"], ["basic", "fundamental"],
    ["beautiful", "pretty"], ["begin", "start"], ["believable", "credible"], ["beneficial", "helpful"],
    ["big", "large"], ["blank", "empty"], ["bold", "brave"], ["boring", "dull"],
    ["brief", "short"], ["bright", "brilliant"], ["broad", "wide"], ["busy", "occupied"],
    ["calm", "peaceful"], ["careful", "cautious"], ["certain", "sure"], ["cheap", "inexpensive"],
    ["cheerful", "happy"], ["clean", "tidy"], ["clear", "obvious"], ["clever", "smart"],
    ["close", "near"], ["cold", "chilly"], ["comfortable", "cozy"], ["common", "ordinary"],
    ["complete", "total"], ["complex", "complicated"], ["confident", "assured"], ["confuse", "puzzle"],
    ["connect", "join"], ["constant", "steady"], ["continue", "persist"], ["correct", "right"],
    ["courageous", "brave"], ["create", "make"], ["cruel", "brutal"], ["curious", "inquisitive"],
    ["dangerous", "risky"], ["dark", "gloomy"], ["dear", "beloved"], ["decrease", "reduce"],
    ["deep", "profound"], ["defend", "protect"], ["deliberate", "intentional"], ["delicate", "fragile"],
    ["difficult", "hard"], ["dirty", "filthy"], ["discover", "find"], ["distant", "far"],
    ["divide", "separate"], ["doubt", "uncertainty"], ["eager", "keen"], ["early", "premature"],
    ["easy", "simple"], ["empty", "vacant"], ["encourage", "inspire"], ["end", "finish"],
    ["enemy", "foe"], ["enjoy", "like"], ["enormous", "huge"], ["enough", "sufficient"],
    ["entire", "whole"], ["equal", "same"], ["error", "mistake"], ["evil", "wicked"],
    ["exact", "precise"], ["examine", "inspect"], ["excellent", "outstanding"], ["excited", "thrilled"],
    ["expensive", "costly"], ["explain", "describe"], ["fair", "just"], ["famous", "renowned"],
    ["fast", "quick"], ["fear", "dread"], ["few", "scarce"], ["fierce", "violent"],
    ["fill", "load"], ["final", "last"], ["find", "discover"], ["firm", "steady"],
    ["fix", "repair"], ["flexible", "adaptable"], ["foolish", "silly"], ["forbid", "prohibit"],
    ["forgive", "pardon"], ["fortunate", "lucky"], ["free", "independent"], ["fresh", "new"],
    ["friendly", "kind"], ["frighten", "scare"], ["full", "complete"], ["funny", "amusing"],
    ["gather", "collect"], ["generous", "kind"], ["gentle", "soft"], ["genuine", "real"],
    ["giant", "huge"], ["give", "donate"], ["glad", "pleased"], ["gloomy", "dark"],
    ["good", "fine"], ["grand", "magnificent"], ["grateful", "thankful"], ["great", "excellent"],
    ["grow", "increase"], ["guess", "estimate"], ["guilty", "blameworthy"], ["happy", "joyful"],
    ["hard", "difficult"], ["harmful", "damaging"], ["hate", "detest"], ["healthy", "fit"],
    ["heavy", "weighty"], ["help", "assist"], ["hide", "conceal"], ["high", "tall"],
    ["honest", "truthful"], ["hope", "wish"], ["huge", "enormous"], ["humble", "modest"],
    ["hurry", "rush"], ["hurt", "injure"], ["idea", "thought"], ["ignore", "neglect"],
    ["imagine", "envision"], ["important", "significant"], ["improve", "enhance"], ["include", "contain"],
    ["increase", "grow"], ["intelligent", "smart"], ["interesting", "fascinating"], ["join", "connect"],
    ["journey", "trip"], ["joyful", "happy"], ["keep", "retain"], ["kind", "gentle"],
    ["known", "famous"], ["large", "big"], ["last", "final"], ["lazy", "idle"],
    ["lead", "guide"], ["learn", "study"], ["leave", "depart"], ["legal", "lawful"],
    ["light", "bright"], ["like", "enjoy"], ["little", "small"], ["lively", "energetic"],
    ["lonely", "solitary"], ["long", "lengthy"], ["look", "see"], ["loud", "noisy"],
    ["love", "adore"], ["loyal", "faithful"], ["lucky", "fortunate"], ["mad", "angry"],
    ["main", "primary"], ["make", "create"], ["many", "numerous"], ["mean", "unkind"],
    ["meet", "encounter"], ["mild", "gentle"], ["modern", "contemporary"], ["move", "shift"],
    ["narrow", "thin"], ["neat", "tidy"], ["necessary", "essential"], ["new", "fresh"],
    ["noisy", "loud"], ["normal", "usual"], ["obvious", "clear"], ["old", "ancient"],
    ["open", "unlock"], ["opposite", "reverse"], ["ordinary", "common"], ["original", "first"],
    ["outspoken", "frank"], ["painful", "sore"], ["particular", "specific"], ["patient", "tolerant"],
    ["peaceful", "calm"], ["perfect", "flawless"], ["permanent", "lasting"], ["permit", "allow"],
    ["pleasant", "enjoyable"], ["plenty", "abundance"], ["polite", "courteous"], ["poor", "needy"],
    ["popular", "famous"], ["powerful", "strong"], ["precise", "exact"], ["pretty", "beautiful"],
    ["prevent", "stop"], ["probable", "likely"], ["problem", "issue"], ["protect", "guard"],
    ["proud", "pleased"], ["provide", "supply"], ["pure", "clean"], ["quick", "fast"],
    ["quiet", "silent"], ["raise", "lift"], ["rare", "scarce"], ["ready", "prepared"],
    ["real", "genuine"], ["receive", "get"], ["reduce", "lessen"], ["regular", "normal"],
    ["reject", "refuse"], ["reliable", "trustworthy"], ["remember", "recall"], ["remove", "eliminate"],
    ["repair", "fix"], ["reply", "answer"], ["rescue", "save"], ["rich", "wealthy"],
    ["right", "correct"], ["rise", "climb"], ["rough", "harsh"], ["rude", "impolite"],
    ["safe", "secure"], ["same", "identical"], ["satisfy", "content"], ["save", "preserve"],
    ["scared", "afraid"], ["select", "choose"], ["serious", "solemn"], ["sharp", "keen"],
    ["shiny", "glossy"], ["short", "brief"], ["show", "display"], ["shy", "timid"],
    ["sick", "ill"], ["silent", "quiet"], ["simple", "easy"], ["sleepy", "drowsy"],
    ["slow", "sluggish"], ["small", "tiny"], ["smart", "clever"], ["smooth", "even"],
    ["soft", "gentle"], ["solve", "resolve"], ["special", "unique"], ["speedy", "rapid"],
    ["start", "begin"], ["strange", "odd"], ["strong", "powerful"], ["stupid", "foolish"],
    ["successful", "prosperous"], ["suggest", "propose"], ["sure", "certain"], ["surprise", "amaze"],
    ["take", "grab"], ["talk", "speak"], ["tall", "high"], ["teach", "instruct"],
    ["tell", "narrate"], ["temporary", "short-lived"], ["terrible", "awful"], ["thankful", "grateful"],
    ["thin", "slim"], ["think", "believe"], ["tired", "exhausted"], ["tiny", "small"],
    ["tolerant", "patient"], ["tough", "hard"], ["true", "accurate"], ["ugly", "unattractive"],
    ["understand", "comprehend"], ["unite", "join"], ["useful", "helpful"], ["usual", "common"],
    ["vacant", "empty"], ["valuable", "precious"], ["victory", "win"], ["vital", "essential"]
  ];
  for (const [word, syn] of synonyms) {
    add("What is a synonym for " + word + "?", "A synonym for " + word + " is " + syn + ".", "english vocabulary synonym " + word + " " + syn);
    add("Give another word for " + word + ".", "Another word for " + word + " is " + syn + ".", "english vocabulary synonym " + word + " " + syn);
    add("Which word means the same as " + word + "?", syn.charAt(0).toUpperCase() + syn.slice(1) + " means the same as " + word + ".", "english vocabulary synonym " + word + " " + syn);
  }

  /* ---------- 4. Antonyms ---------- */
  const antonyms = [
    ["absent", "present"], ["accept", "refuse"], ["active", "passive"], ["add", "subtract"],
    ["admit", "deny"], ["adult", "child"], ["advance", "retreat"], ["agree", "disagree"],
    ["alive", "dead"], ["allow", "forbid"], ["always", "never"], ["ancient", "modern"],
    ["appear", "vanish"], ["arrive", "leave"], ["artificial", "natural"], ["asleep", "awake"],
    ["attack", "defend"], ["back", "front"], ["bald", "hairy"], ["beautiful", "ugly"],
    ["before", "after"], ["begin", "end"], ["behind", "ahead"], ["believe", "doubt"],
    ["below", "above"], ["best", "worst"], ["better", "worse"], ["big", "small"],
    ["bitter", "sweet"], ["black", "white"], ["bless", "curse"], ["bold", "timid"],
    ["borrow", "lend"], ["bottom", "top"], ["brave", "cowardly"], ["break", "repair"],
    ["bright", "dark"], ["broad", "narrow"], ["build", "destroy"], ["buy", "sell"],
    ["calm", "agitated"], ["capture", "release"], ["careful", "careless"], ["catch", "miss"],
    ["cheap", "expensive"], ["cheerful", "gloomy"], ["clean", "dirty"], ["clear", "blurred"],
    ["clever", "foolish"], ["climb", "descend"], ["close", "open"], ["cloudy", "sunny"],
    ["cold", "hot"], ["combine", "separate"], ["come", "go"], ["comfort", "discomfort"],
    ["common", "rare"], ["complex", "simple"], ["confident", "insecure"], ["connect", "disconnect"],
    ["continue", "stop"], ["cool", "warm"], ["correct", "wrong"], ["courage", "fear"],
    ["create", "destroy"], ["cruel", "kind"], ["dangerous", "safe"], ["dark", "light"],
    ["dawn", "dusk"], ["day", "night"], ["dead", "alive"], ["deep", "shallow"],
    ["defend", "attack"], ["demand", "supply"], ["difficult", "easy"], ["divide", "multiply"],
    ["doubt", "trust"], ["down", "up"], ["dry", "wet"], ["dull", "bright"],
    ["early", "late"], ["east", "west"], ["easy", "hard"], ["empty", "full"],
    ["encourage", "discourage"], ["end", "begin"], ["enter", "exit"], ["even", "odd"],
    ["expand", "contract"], ["expensive", "cheap"], ["fail", "succeed"], ["fair", "unfair"],
    ["fall", "rise"], ["famous", "unknown"], ["far", "near"], ["fast", "slow"],
    ["fat", "thin"], ["few", "many"], ["find", "lose"], ["finish", "start"],
    ["first", "last"], ["float", "sink"], ["foolish", "wise"], ["forbid", "allow"],
    ["forget", "remember"], ["forgive", "punish"], ["freeze", "melt"], ["friend", "enemy"],
    ["front", "back"], ["full", "empty"], ["gain", "lose"], ["gentle", "rough"],
    ["give", "take"], ["guilty", "innocent"], ["happy", "sad"], ["hard", "soft"],
    ["harmful", "helpful"], ["hate", "love"], ["healthy", "sick"], ["heavy", "light"],
    ["high", "low"], ["honest", "dishonest"], ["hope", "despair"], ["hot", "cold"],
    ["humble", "proud"], ["ignore", "notice"], ["important", "unimportant"], ["include", "exclude"],
    ["increase", "decrease"], ["inside", "outside"], ["join", "separate"], ["junior", "senior"],
    ["kind", "cruel"], ["known", "unknown"], ["large", "small"], ["laugh", "cry"],
    ["lazy", "diligent"], ["lead", "follow"], ["left", "right"], ["legal", "illegal"],
    ["lend", "borrow"], ["light", "dark"], ["like", "dislike"], ["liquid", "solid"],
    ["long", "short"], ["loud", "quiet"], ["love", "hate"], ["loyal", "disloyal"],
    ["major", "minor"], ["many", "few"], ["maximum", "minimum"], ["modern", "ancient"],
    ["narrow", "wide"], ["near", "far"], ["neat", "messy"], ["new", "old"],
    ["noisy", "quiet"], ["normal", "strange"], ["north", "south"], ["obey", "disobey"],
    ["old", "young"], ["open", "closed"], ["optimistic", "pessimistic"], ["order", "chaos"],
    ["outside", "inside"], ["parent", "child"], ["peace", "war"], ["permanent", "temporary"],
    ["polite", "rude"], ["poor", "rich"], ["possible", "impossible"], ["powerful", "weak"],
    ["praise", "blame"], ["private", "public"], ["pull", "push"], ["quick", "slow"],
    ["quiet", "loud"], ["raise", "lower"], ["rapid", "slow"], ["remember", "forget"],
    ["rich", "poor"], ["right", "wrong"], ["rough", "smooth"], ["safe", "dangerous"],
    ["same", "different"], ["save", "spend"], ["secure", "insecure"], ["seldom", "often"],
    ["sell", "buy"], ["shallow", "deep"], ["sharp", "blunt"], ["short", "long"],
    ["show", "hide"], ["sick", "healthy"], ["simple", "complex"], ["sink", "float"],
    ["smooth", "rough"], ["soft", "hard"], ["solid", "liquid"], ["sour", "sweet"],
    ["start", "stop"], ["strong", "weak"], ["subtract", "add"], ["success", "failure"],
    ["sunny", "cloudy"], ["sweet", "bitter"], ["tall", "short"], ["thick", "thin"],
    ["tight", "loose"], ["tiny", "huge"], ["top", "bottom"], ["true", "false"],
    ["under", "over"], ["unusual", "common"], ["up", "down"], ["upper", "lower"],
    ["useful", "useless"], ["victory", "defeat"], ["visible", "invisible"], ["warm", "cool"],
    ["weak", "strong"], ["wet", "dry"], ["white", "black"], ["wide", "narrow"],
    ["win", "lose"], ["wise", "foolish"], ["within", "outside"], ["wonderful", "awful"],
    ["wrong", "right"], ["young", "old"]
  ];
  for (const [x, y] of antonyms) {
    add("What is the opposite of " + x + "?", "The opposite of " + x + " is " + y + ".", "english vocabulary antonym opposite " + x + " " + y);
    add("What is the opposite of " + y + "?", "The opposite of " + y + " is " + x + ".", "english vocabulary antonym opposite " + x + " " + y);
    add("Which word is the opposite of " + x + "?", y.charAt(0).toUpperCase() + y.slice(1) + " is the opposite of " + x + ".", "english vocabulary antonym opposite " + x + " " + y);
  }

  /* ---------- 5. Idioms ---------- */
  const idioms = [
    ["a blessing in disguise", "something that seems bad but turns out to be good"],
    ["a dime a dozen", "very common and not special"],
    ["a piece of cake", "very easy"],
    ["a slap on the wrist", "a mild punishment"],
    ["a storm in a teacup", "a lot of fuss about a small problem"],
    ["actions speak louder than words", "what people do matters more than what they say"],
    ["add fuel to the fire", "make a bad situation worse"],
    ["against the clock", "in a hurry to finish before time runs out"],
    ["all ears", "listening carefully"],
    ["all in the same boat", "facing the same problem"],
    ["all of a sudden", "suddenly"],
    ["all thumbs", "clumsy"],
    ["an arm and a leg", "very expensive"],
    ["apple of my eye", "someone greatly loved"],
    ["at the drop of a hat", "immediately"],
    ["at the eleventh hour", "at the last possible moment"],
    ["back to square one", "start again"],
    ["ball is in your court", "it is your turn to act"],
    ["beat around the bush", "avoid saying the main point"],
    ["bed of roses", "a comfortable situation"],
    ["best of both worlds", "enjoy two advantages"],
    ["bite off more than you can chew", "take on too much"],
    ["bite the bullet", "face a difficult situation bravely"],
    ["blow off steam", "release strong feelings"],
    ["blow your own trumpet", "boast about yourself"],
    ["break a leg", "good luck"],
    ["break the ice", "start a conversation and make people comfortable"],
    ["bring home the bacon", "earn money for the family"],
    ["burn bridges", "destroy a relationship or option"],
    ["burn the midnight oil", "work or study late at night"],
    ["bury the hatchet", "make peace"],
    ["by and large", "generally"],
    ["by heart", "from memory"],
    ["call it a day", "stop working for the day"],
    ["can of worms", "a complicated problem"],
    ["carry weight", "be important"],
    ["catch someone red-handed", "catch someone doing something wrong"],
    ["chip on your shoulder", "a feeling of resentment"],
    ["clear the air", "remove tension by talking"],
    ["close but no cigar", "almost correct but not quite"],
    ["cold feet", "nervousness before an event"],
    ["come rain or shine", "whatever happens"],
    ["cost an arm and a leg", "be very expensive"],
    ["cross that bridge when we come to it", "deal with a problem later"],
    ["cry over spilt milk", "complain about something already done"],
    ["curiosity killed the cat", "being too curious can be risky"],
    ["cut corners", "do something badly to save time"],
    ["cut to the chase", "get to the point"],
    ["devil's advocate", "argue the opposite side for discussion"],
    ["down to earth", "practical and humble"],
    ["drag one's feet", "delay"],
    ["draw the line", "set a limit"],
    ["drive someone up the wall", "annoy someone"],
    ["drop in the ocean", "a very small amount"],
    ["easier said than done", "hard to do"],
    ["eat like a horse", "eat a lot"],
    ["every cloud has a silver lining", "every bad situation has some good"],
    ["face the music", "accept the consequences"],
    ["fall on deaf ears", "be ignored"],
    ["feel under the weather", "feel unwell"],
    ["find your feet", "become comfortable in a new situation"],
    ["fish out of water", "uncomfortable in a situation"],
    ["fly off the handle", "become very angry"],
    ["follow in someone's footsteps", "do the same as someone before"],
    ["from scratch", "from the beginning"],
    ["get a taste of your own medicine", "receive the same bad treatment"],
    ["get cold feet", "become nervous"],
    ["get out of hand", "become uncontrolled"],
    ["get the ball rolling", "start something"],
    ["give someone the benefit of the doubt", "trust someone despite doubt"],
    ["go back to the drawing board", "start planning again"],
    ["go the extra mile", "do more than required"],
    ["good things come to those who wait", "patience brings rewards"],
    ["hit the books", "study"],
    ["hit the hay", "go to sleep"],
    ["hit the nail on the head", "say exactly the right thing"],
    ["hit the sack", "go to bed"],
    ["hold your horses", "wait"],
    ["in hot water", "in trouble"],
    ["in the same boat", "facing the same difficulties"],
    ["in the nick of time", "just in time"],
    ["it takes two to tango", "both sides are responsible"],
    ["jump on the bandwagon", "join a popular activity"],
    ["keep an eye on", "watch carefully"],
    ["keep your chin up", "stay cheerful"],
    ["kill two birds with one stone", "achieve two things at once"],
    ["let sleeping dogs lie", "avoid restarting an old problem"],
    ["let the cat out of the bag", "reveal a secret"],
    ["let your hair down", "relax"],
    ["light at the end of the tunnel", "hope near the end of a difficult time"],
    ["like a fish out of water", "uncomfortable"],
    ["long shot", "something with little chance of success"],
    ["make a mountain out of a molehill", "exaggerate a small problem"],
    ["make ends meet", "manage with limited money"],
    ["make waves", "cause trouble or attract attention"],
    ["miss the boat", "lose an opportunity"],
    ["once in a blue moon", "very rarely"],
    ["on cloud nine", "very happy"],
    ["on the fence", "undecided"],
    ["on the same page", "in agreement"],
    ["on thin ice", "in a risky situation"],
    ["once bitten twice shy", "become cautious after a bad experience"],
    ["out of the blue", "unexpectedly"],
    ["over the moon", "very happy"],
    ["paint the town red", "celebrate wildly"],
    ["play it by ear", "decide as you go"],
    ["pull someone's leg", "joke with someone"],
    ["pull yourself together", "calm down"],
    ["put all your eggs in one basket", "risk everything on one plan"],
    ["put the cart before the horse", "do things in the wrong order"],
    ["rain cats and dogs", "rain heavily"],
    ["read between the lines", "understand the hidden meaning"],
    ["ring a bell", "sound familiar"],
    ["rise and shine", "wake up"],
    ["see eye to eye", "agree"],
    ["sit on the fence", "remain undecided"],
    ["spill the beans", "reveal a secret"],
    ["steal someone's thunder", "take attention from someone"],
    ["strike while the iron is hot", "act at the right time"],
    ["take a rain check", "postpone"],
    ["take it easy", "relax"],
    ["take with a grain of salt", "not believe completely"],
    ["the ball is in your court", "it is your decision"],
    ["the best of both worlds", "two advantages"],
    ["the early bird catches the worm", "early action brings success"],
    ["the last straw", "the final problem that causes failure"],
    ["the pot calling the kettle black", "criticising someone for the same fault"],
    ["the whole nine yards", "everything"],
    ["throw in the towel", "give up"],
    ["time flies", "time passes quickly"],
    ["tip of the iceberg", "a small visible part of a bigger problem"],
    ["turn a blind eye", "ignore something wrong"],
    ["turn over a new leaf", "change behaviour for the better"],
    ["two heads are better than one", "teamwork helps"],
    ["under the weather", "unwell"],
    ["up in the air", "undecided"],
    ["walk on air", "feel very happy"],
    ["water under the bridge", "a past problem that is finished"],
    ["when it rains it pours", "problems come together"],
    ["wild goose chase", "a pointless search"],
    ["wing it", "do something without preparation"],
    ["wrap your head around", "understand something difficult"],
    ["you can't judge a book by its cover", "appearance is not everything"],
    ["a penny for your thoughts", "ask what someone is thinking"],
    ["a picture is worth a thousand words", "images explain better than words"],
    ["a taste of your own medicine", "the same bad treatment returned"],
    ["all that glitters is not gold", "appearances can deceive"],
    ["as busy as a bee", "very busy"],
    ["as cool as a cucumber", "very calm"],
    ["as light as a feather", "very light"],
    ["as old as the hills", "very old"],
    ["as quiet as a mouse", "very quiet"],
    ["as sharp as a tack", "very clever"],
    ["as strong as an ox", "very strong"],
    ["at the end of the day", "finally"],
    ["beat about the bush", "avoid the main point"],
    ["better late than never", "doing something late is better than not at all"],
    ["birds of a feather flock together", "similar people stay together"],
    ["blood is thicker than water", "family ties are strong"],
    ["bolt from the blue", "a complete surprise"],
    ["bread and butter", "main source of income"],
    ["break even", "make neither profit nor loss"],
    ["burn the candle at both ends", "work too hard"],
    ["butter someone up", "flatter someone"],
    ["by the skin of your teeth", "only just"],
    ["call a spade a spade", "speak plainly"],
    ["chicken out", "avoid something from fear"],
    ["come to grips with", "deal with"],
    ["cut someone some slack", "be less strict"],
    ["do the trick", "solve the problem"],
    ["don't count your chickens before they hatch", "don't assume success too early"],
    ["down in the dumps", "sad"],
    ["drop the ball", "make a mistake"],
    ["easy come easy go", "money gained easily is spent easily"],
    ["elbow room", "space to move"],
    ["fair and square", "honest and fair"],
    ["feel blue", "feel sad"],
    ["first come first served", "earlier people get served first"],
    ["get your act together", "organise yourself"],
    ["give it a shot", "try"],
    ["go with the flow", "follow the general direction"],
    ["hang in there", "keep going"],
    ["have a blast", "enjoy greatly"],
    ["hit the road", "begin a journey"],
    ["in a nutshell", "briefly"],
    ["in cold blood", "deliberately and without emotion"],
    ["in full swing", "at the busiest point"],
    ["in the dark", "without knowledge"],
    ["keep it under wraps", "keep it secret"],
    ["keep your fingers crossed", "hope for luck"],
    ["know the ropes", "understand how things work"],
    ["lose track of time", "forget how much time has passed"],
    ["make a long story short", "summarise"],
    ["no pain no gain", "success requires effort"],
    ["off the beaten track", "away from usual routes"],
    ["on top of the world", "very happy"],
    ["out of the woods", "past the difficult part"],
    ["play second fiddle", "take a less important role"]
  ];
  for (const [idiom, meaning] of idioms) {
    add("What does the idiom " + idiom + " mean?", "The idiom " + idiom + " means " + meaning + ".", "english idiom phrase meaning " + idiom);
    add("What is the meaning of the idiom " + idiom + "?", "The idiom " + idiom + " means " + meaning + ".", "english idiom phrase meaning " + idiom);
  }

  /* ---------- 6. Collective nouns ---------- */
  const collectives = [
    ["lions", "pride"], ["crows", "murder"], ["fish", "school"], ["wolves", "pack"],
    ["bees", "swarm"], ["cattle", "herd"], ["sheep", "flock"], ["birds", "flock"],
    ["ants", "colony"], ["dolphins", "pod"], ["whales", "pod"], ["elephants", "herd"],
    ["monkeys", "troop"], ["giraffes", "tower"], ["zebras", "zeal"], ["horses", "team"],
    ["dogs", "pack"], ["cats", "clowder"], ["puppies", "litter"], ["kittens", "litter"],
    ["chickens", "brood"], ["ducks", "raft"], ["geese", "gaggle"], ["swans", "bevy"],
    ["owls", "parliament"], ["eagles", "convocation"], ["hawks", "cast"], ["vultures", "venue"],
    ["pigeons", "flock"], ["sparrows", "host"], ["frogs", "army"], ["toads", "knot"],
    ["snakes", "nest"], ["crocodiles", "bask"], ["sharks", "shiver"], ["jellyfish", "smack"],
    ["crabs", "cast"], ["lobsters", "risk"], ["oysters", "bed"], ["clams", "bed"],
    ["stars", "constellation"], ["flowers", "bouquet"], ["trees", "forest"], ["grapes", "bunch"],
    ["bananas", "bunch"], ["cards", "deck"], ["ships", "fleet"], ["airplanes", "fleet"],
    ["cars", "fleet"], ["soldiers", "army"], ["singers", "choir"], ["dancers", "troupe"],
    ["actors", "cast"], ["musicians", "band"], ["players", "team"], ["students", "class"],
    ["teachers", "faculty"], ["doctors", "staff"], ["judges", "panel"], ["directors", "board"],
    ["experts", "panel"], ["thieves", "gang"], ["robbers", "gang"], ["criminals", "gang"],
    ["warriors", "troop"], ["knights", "order"], ["angels", "host"], ["demons", "legion"],
    ["witches", "coven"], ["fairies", "charm"], ["nomads", "tribe"], ["natives", "tribe"],
    ["visitors", "crowd"], ["people", "crowd"], ["spectators", "audience"], ["onlookers", "crowd"],
    ["fans", "crowd"], ["protesters", "mob"], ["rioters", "mob"], ["pickpockets", "gang"],
    ["locusts", "plague"], ["insects", "swarm"], ["butterflies", "kaleidoscope"], ["caterpillars", "army"],
    ["grasshoppers", "cloud"], ["flies", "swarm"], ["mosquitoes", "swarm"], ["rats", "mischief"],
    ["mice", "nest"], ["rabbits", "colony"], ["hares", "drove"], ["kangaroos", "mob"],
    ["koalas", "colony"], ["bears", "sleuth"], ["foxes", "skulk"], ["otters", "romp"],
    ["seals", "pod"], ["walruses", "herd"]
  ];
  for (const [animal, noun] of collectives) {
    add("What is a group of " + animal + " called?", "A group of " + animal + " is called a " + noun + ".", "english collective noun " + animal + " " + noun);
  }

  /* ---------- 7. One-word substitutions ---------- */
  const oneWord = [
    ["one who writes books", "author"], ["one who studies stars", "astronomer"],
    ["one who treats patients", "doctor"], ["one who flies aircraft", "pilot"],
    ["one who repairs machines", "mechanic"], ["one who sells vegetables", "greengrocer"],
    ["one who sells meat", "butcher"], ["one who sells flowers", "florist"],
    ["one who sells books", "bookseller"], ["one who makes bread", "baker"],
    ["one who cuts hair", "barber"], ["one who makes clothes", "tailor"],
    ["one who paints", "painter"], ["one who writes music", "composer"],
    ["one who sings", "singer"], ["one who dances", "dancer"],
    ["one who acts", "actor"], ["one who studies plants", "botanist"],
    ["one who studies animals", "zoologist"], ["one who studies rocks", "geologist"],
    ["one who studies weather", "meteorologist"], ["one who studies the human mind", "psychologist"],
    ["one who studies ancient remains", "archaeologist"], ["one who studies birds", "ornithologist"],
    ["one who studies insects", "entomologist"], ["one who cannot read or write", "illiterate"],
    ["one who cannot hear", "deaf"], ["one who cannot see", "blind"],
    ["one who cannot walk", "lame"], ["one who speaks many languages", "polyglot"],
    ["one who loves books", "bibliophile"], ["one who loves mankind", "philanthropist"],
    ["one who hates mankind", "misanthrope"], ["one who loves his country", "patriot"],
    ["one who betrays his country", "traitor"], ["one who runs away from the law", "fugitive"],
    ["one who is new to a place", "newcomer"], ["one who lives alone", "recluse"],
    ["one who eats too much", "glutton"], ["one who talks too much", "talkative"],
    ["one who is always hopeful", "optimist"], ["one who expects the worst", "pessimist"],
    ["one who is easily angered", "irritable"], ["one who is hard to please", "fastidious"],
    ["one who is not afraid", "fearless"], ["one who is present everywhere", "omnipresent"],
    ["one who knows everything", "omniscient"], ["one who is all-powerful", "omnipotent"],
    ["one who does many things", "versatile"], ["a life story written by oneself", "autobiography"],
    ["a life story written by another", "biography"], ["a book of maps", "atlas"],
    ["a book of words and meanings", "dictionary"], ["a book of synonyms", "thesaurus"],
    ["a book of records", "almanac"], ["a place where books are kept", "library"],
    ["a place where animals are kept", "zoo"], ["a place where birds are kept", "aviary"],
    ["a place where fishes are kept", "aquarium"], ["a place where plants are grown", "nursery"],
    ["a place where medicines are sold", "pharmacy"], ["a place where coins are made", "mint"],
    ["a place where ships are repaired", "dockyard"], ["a place where airplanes are kept", "hangar"],
    ["a place where grain is stored", "granary"], ["a place where bees are kept", "apiary"],
    ["a place where wine is made", "winery"], ["a place where clothes are washed", "laundry"],
    ["a place where dead bodies are kept", "morgue"], ["a speech made without preparation", "extempore"],
    ["a word with the same meaning", "synonym"], ["a word with the opposite meaning", "antonym"],
    ["a word pronounced the same but with a different meaning", "homophone"],
    ["a sentence that is hard to understand", "ambiguous"],
    ["a statement that is obviously true", "truism"], ["a statement that seems contradictory but may be true", "paradox"],
    ["a person who does not believe in God", "atheist"], ["a person who believes in God", "theist"],
    ["a person who is indifferent to religion", "agnostic"], ["the study of plants", "botany"],
    ["the study of animals", "zoology"], ["the study of the human body", "anatomy"],
    ["the study of the mind", "psychology"], ["the study of stars", "astronomy"],
    ["the study of earthquakes", "seismology"], ["the study of weather", "meteorology"],
    ["the study of rocks", "geology"], ["the study of birds", "ornithology"],
    ["the study of insects", "entomology"], ["the study of words", "etymology"],
    ["the study of maps", "cartography"], ["the study of ancient societies", "archaeology"],
    ["the practice of growing crops", "agriculture"], ["the practice of raising animals", "animal husbandry"],
    ["the killing of a king", "regicide"], ["the killing of oneself", "suicide"],
    ["the killing of a race", "genocide"], ["the killing of a human being", "homicide"]
  ];
  for (const [description, word] of oneWord) {
    add("What is one word for " + description + "?", "One word for " + description + " is " + word + ".", "english one word substitution " + word);
  }

  /* ---------- 8. Phrasal verbs ---------- */
  const phrasal = [
    ["give up", "stop trying"], ["look after", "take care of"], ["put off", "postpone"],
    ["take off", "leave the ground or remove something"], ["turn down", "reject"],
    ["turn on", "start a device"], ["turn off", "stop a device"], ["break down", "stop working"],
    ["break out", "start suddenly"], ["bring up", "raise a child or mention a topic"],
    ["call off", "cancel"], ["carry on", "continue"], ["come across", "find by chance"],
    ["come up with", "think of an idea"], ["cut down", "reduce"], ["deal with", "handle"],
    ["drop in", "visit informally"], ["figure out", "understand"], ["fill in", "complete a form"],
    ["find out", "discover"], ["get along", "have a good relationship"], ["get away", "escape"],
    ["get over", "recover from"], ["give in", "surrender"], ["go through", "examine or experience"],
    ["grow up", "become an adult"], ["hand in", "submit"], ["hang out", "spend time"],
    ["hold on", "wait"], ["keep up", "maintain the pace"], ["look forward to", "await eagerly"],
    ["look into", "investigate"], ["look up", "search for information"], ["make up", "invent or reconcile"],
    ["pass away", "die"], ["pick up", "collect"], ["put away", "store"],
    ["put on", "wear"], ["run out", "have none left"], ["set up", "establish"],
    ["show up", "arrive"], ["take after", "resemble"], ["take care of", "look after"],
    ["take part", "participate"], ["take up", "begin a hobby"], ["throw away", "discard"],
    ["try on", "test clothes"], ["turn up", "arrive"], ["work out", "exercise or solve"],
    ["write down", "record"], ["back up", "support"], ["blow up", "explode"],
    ["bring about", "cause"], ["call on", "visit"], ["cheer up", "become happy"],
    ["clean up", "tidy"], ["count on", "rely on"], ["dress up", "wear formal clothes"],
    ["end up", "finally be"], ["fall apart", "break into pieces"], ["get by", "manage"],
    ["get in", "enter"], ["get off", "leave a vehicle"], ["get on", "board a vehicle"],
    ["go on", "continue"], ["grow apart", "become less close"], ["hold up", "delay"],
    ["hurry up", "move faster"], ["look out", "be careful"], ["make out", "understand"],
    ["put out", "extinguish"], ["put up with", "tolerate"], ["run into", "meet by chance"],
    ["set off", "start a journey"], ["settle down", "live a quiet life"], ["take over", "gain control"],
    ["tear down", "demolish"], ["think over", "consider"], ["turn over", "flip"],
    ["use up", "finish the supply"]
  ];
  for (const [verb, meaning] of phrasal) {
    add("What does the phrasal verb " + verb + " mean?", "The phrasal verb " + verb + " means " + meaning + ".", "english phrasal verb " + verb);
  }

  /* ---------- 9. Proverbs ---------- */
  const proverbs = [
    ["absence makes the heart grow fonder", "being away increases affection"],
    ["actions speak louder than words", "deeds matter more than promises"],
    ["all good things must come to an end", "good experiences do not last forever"],
    ["all that glitters is not gold", "not everything that looks valuable is really valuable"],
    ["a journey of a thousand miles begins with a single step", "big goals start with a small action"],
    ["a rolling stone gathers no moss", "a person who keeps moving does not build lasting ties"],
    ["a stitch in time saves nine", "fix a small problem early before it grows"],
    ["better late than never", "doing something late is better than not doing it"],
    ["birds of a feather flock together", "similar people stay together"],
    ["blood is thicker than water", "family ties are strong"],
    ["cleanliness is next to godliness", "keeping clean is a virtue"],
    ["curiosity killed the cat", "being too curious can be risky"],
    ["don't count your chickens before they hatch", "do not assume success too early"],
    ["don't cry over spilt milk", "do not complain about something already done"],
    ["don't judge a book by its cover", "appearance is not everything"],
    ["don't put all your eggs in one basket", "do not risk everything on one plan"],
    ["easy come easy go", "money gained easily is spent easily"],
    ["every cloud has a silver lining", "every bad situation has some good"],
    ["failure is the mother of success", "failure teaches lessons that lead to success"],
    ["honesty is the best policy", "telling the truth is the best choice"],
    ["if it ain't broke don't fix it", "do not change something that works"],
    ["ignorance is bliss", "not knowing can sometimes be comforting"],
    ["it takes two to tango", "both sides are responsible"],
    ["laughter is the best medicine", "humour helps us feel better"],
    ["look before you leap", "think before you act"],
    ["make hay while the sun shines", "use a good opportunity while it lasts"],
    ["necessity is the mother of invention", "need leads to new ideas"],
    ["no man is an island", "people need each other"],
    ["no pain no gain", "success requires effort"],
    ["old habits die hard", "long-held habits are hard to change"],
    ["once bitten twice shy", "become cautious after a bad experience"],
    ["practice makes perfect", "repeated practice improves skill"],
    ["prevention is better than cure", "stopping a problem is better than fixing it later"],
    ["rome was not built in a day", "great things take time"],
    ["strike while the iron is hot", "act at the right moment"],
    ["the early bird catches the worm", "early action brings success"],
    ["the pen is mightier than the sword", "ideas and words are more powerful than force"],
    ["the squeaky wheel gets the grease", "people who speak up get attention"],
    ["there is no place like home", "home is the best place"],
    ["time is money", "time is valuable"],
    ["too many cooks spoil the broth", "too many people can ruin a task"],
    ["two heads are better than one", "teamwork helps"],
    ["united we stand divided we fall", "working together gives strength"],
    ["where there is a will there is a way", "determination finds a solution"],
    ["you can lead a horse to water but you cannot make it drink", "you can offer help but cannot force someone"],
    ["a friend in need is a friend indeed", "a true friend helps in difficulty"],
    ["a little knowledge is a dangerous thing", "partial knowledge can cause mistakes"],
    ["a picture is worth a thousand words", "images explain better than words"],
    ["all roads lead to rome", "many paths can reach the same goal"],
    ["better safe than sorry", "take care to avoid trouble"]
  ];
  for (const [proverb, meaning] of proverbs) {
    add("What does the proverb " + proverb + " mean?", "The proverb " + proverb + " means " + meaning + ".", "english proverb meaning " + proverb);
    add("What is the meaning of the proverb " + proverb + "?", "The proverb " + proverb + " means " + meaning + ".", "english proverb meaning " + proverb);
  }

  /* ---------- 10. Chemical element symbols ---------- */
  const elementLine = /^The element with atomic number \d+ is (.+) \(([A-Za-z]+)\)\.$/;
  for (const e of existing) {
    const m = e.a && e.a.match(elementLine);
    if (!m) continue;
    add("What is the chemical symbol for " + m[1] + "?", "The chemical symbol for " + m[1] + " is " + m[2] + ".", "chemistry element symbol " + m[1] + " " + m[2]);
    add("Which element has the symbol " + m[2] + "?", m[2] + " is the symbol for " + m[1] + ".", "chemistry element symbol " + m[1] + " " + m[2]);
  }

  /* ---------- 11. Chemical formulas ---------- */
  const formulas = [
    ["water", "H2O"], ["carbon dioxide", "CO2"], ["carbon monoxide", "CO"],
    ["sodium chloride", "NaCl"], ["hydrochloric acid", "HCl"], ["sulfuric acid", "H2SO4"],
    ["nitric acid", "HNO3"], ["ammonia", "NH3"], ["methane", "CH4"],
    ["ethanol", "C2H5OH"], ["glucose", "C6H12O6"], ["baking soda", "NaHCO3"],
    ["washing soda", "Na2CO3"], ["quicklime", "CaO"], ["limestone", "CaCO3"],
    ["slaked lime", "Ca(OH)2"], ["plaster of Paris", "CaSO4·0.5H2O"], ["gypsum", "CaSO4·2H2O"],
    ["hydrogen peroxide", "H2O2"], ["ozone", "O3"], ["oxygen", "O2"],
    ["nitrogen", "N2"], ["hydrogen", "H2"], ["chlorine", "Cl2"],
    ["sulfur dioxide", "SO2"], ["nitrogen dioxide", "NO2"], ["nitrous oxide", "N2O"],
    ["nitric oxide", "NO"], ["acetic acid", "CH3COOH"], ["citric acid", "C6H8O7"],
    ["lactic acid", "C3H6O3"], ["oxalic acid", "C2H2O4"], ["phosphoric acid", "H3PO4"],
    ["sodium hydroxide", "NaOH"], ["potassium hydroxide", "KOH"], ["calcium hydroxide", "Ca(OH)2"],
    ["copper sulfate", "CuSO4"], ["iron(III) oxide", "Fe2O3"], ["aluminium oxide", "Al2O3"],
    ["silicon dioxide", "SiO2"], ["magnesium oxide", "MgO"], ["zinc oxide", "ZnO"],
    ["silver nitrate", "AgNO3"], ["potassium permanganate", "KMnO4"], ["potassium dichromate", "K2Cr2O7"],
    ["calcium chloride", "CaCl2"], ["ammonium chloride", "NH4Cl"], ["barium sulfate", "BaSO4"],
    ["lead(II) nitrate", "Pb(NO3)2"], ["mercury(II) oxide", "HgO"], ["hydrogen sulfide", "H2S"],
    ["sulfur trioxide", "SO3"], ["carbon tetrachloride", "CCl4"], ["chloroform", "CHCl3"],
    ["formaldehyde", "CH2O"], ["acetone", "C3H6O"], ["benzene", "C6H6"],
    ["toluene", "C7H8"], ["phenol", "C6H5OH"], ["urea", "CO(NH2)2"],
    ["sucrose", "C12H22O11"], ["sodium sulfate", "Na2SO4"], ["potassium nitrate", "KNO3"],
    ["ammonium sulfate", "(NH4)2SO4"], ["calcium carbonate", "CaCO3"], ["sodium nitrate", "NaNO3"],
    ["magnesium sulfate", "MgSO4"], ["copper(II) oxide", "CuO"], ["copper(I) oxide", "Cu2O"],
    ["iron(II) sulfate", "FeSO4"], ["iron(III) chloride", "FeCl3"], ["aluminium chloride", "AlCl3"],
    ["silicon carbide", "SiC"], ["boron nitride", "BN"], ["phosphorus pentoxide", "P2O5"],
    ["sulfur hexafluoride", "SF6"], ["nitrogen trifluoride", "NF3"], ["hydrogen chloride", "HCl"],
    ["sodium hypochlorite", "NaClO"], ["potassium chloride", "KCl"], ["calcium oxide", "CaO"],
    ["sodium oxide", "Na2O"], ["magnesium hydroxide", "Mg(OH)2"], ["aluminium sulfate", "Al2(SO4)3"]
  ];
  const formulaOwners = new Map();
  for (const [name, formula] of formulas) {
    if (!formulaOwners.has(formula)) formulaOwners.set(formula, []);
    formulaOwners.get(formula).push(name);
  }
  for (const [name, formula] of formulas) {
    add("What is the chemical formula of " + name + "?", "The chemical formula of " + name + " is " + formula + ".", "chemistry formula compound " + name);
    if (formulaOwners.get(formula).length === 1) {
      add("Which compound has the formula " + formula + "?", formula + " is the formula of " + name + ".", "chemistry formula compound " + name);
    }
  }

  /* ---------- 12. Inventions and discoveries ---------- */
  const inventions = [
    ["the telephone", "Alexander Graham Bell"], ["the electric bulb", "Thomas Edison"],
    ["the phonograph", "Thomas Edison"], ["the aeroplane", "the Wright brothers"],
    ["the steam engine", "James Watt"], ["the printing press", "Johannes Gutenberg"],
    ["the telescope", "Hans Lippershey"], ["the microscope", "Zacharias Janssen"],
    ["the radio", "Guglielmo Marconi"], ["the television", "John Logie Baird"],
    ["the computer", "Charles Babbage"], ["the World Wide Web", "Tim Berners-Lee"],
    ["dynamite", "Alfred Nobel"], ["penicillin", "Alexander Fleming"],
    ["the smallpox vaccine", "Edward Jenner"], ["the X-ray machine", "Wilhelm Röntgen"],
    ["the electric battery", "Alessandro Volta"], ["the electric motor", "Michael Faraday"],
    ["the electric generator", "Michael Faraday"], ["the refrigerator", "Jacob Perkins"],
    ["the sewing machine", "Elias Howe"], ["the cotton gin", "Eli Whitney"],
    ["the typewriter", "Christopher Latham Sholes"], ["the ballpoint pen", "László Bíró"],
    ["the safety pin", "Walter Hunt"], ["the zipper", "Gideon Sundback"],
    ["the bicycle", "Karl von Drais"], ["the motorcycle", "Gottlieb Daimler"],
    ["the automobile", "Karl Benz"], ["the diesel engine", "Rudolf Diesel"],
    ["the jet engine", "Frank Whittle"], ["the helicopter", "Igor Sikorsky"],
    ["the liquid-fuel rocket", "Robert Goddard"], ["the laser", "Theodore Maiman"],
    ["the transistor", "John Bardeen, Walter Brattain and William Shockley"], ["the integrated circuit", "Jack Kilby"],
    ["the computer mouse", "Douglas Engelbart"], ["the camera", "Joseph Nicéphore Niépce"],
    ["the stethoscope", "René Laennec"], ["the thermometer", "Daniel Gabriel Fahrenheit"],
    ["the barometer", "Evangelista Torricelli"], ["the pendulum clock", "Christiaan Huygens"],
    ["the steam locomotive", "George Stephenson"], ["the spinning jenny", "James Hargreaves"],
    ["the power loom", "Edmund Cartwright"], ["the telegraph", "Samuel Morse"],
    ["the microphone", "Emile Berliner"], ["the gramophone", "Emile Berliner"],
    ["the air conditioner", "Willis Carrier"], ["the vacuum cleaner", "Hubert Cecil Booth"],
    ["the escalator", "Jesse Reno"], ["the elevator", "Elisha Otis"]
  ];
  const inventorWorks = new Map();
  for (const [thing, person] of inventions) {
    if (!inventorWorks.has(person)) inventorWorks.set(person, []);
    inventorWorks.get(person).push(thing);
  }
  for (const [thing, person] of inventions) {
    add("Who invented " + thing + "?", person.charAt(0).toUpperCase() + person.slice(1) + " invented " + thing + ".", "science invention inventor " + thing);
  }
  for (const [person, list] of inventorWorks) {
    const works = [...new Set(list)];
    add("What did " + person + " invent?", person.charAt(0).toUpperCase() + person.slice(1) + " invented " + joinList(works) + ".", "science invention inventor " + person);
  }

  const discoveries = [
    ["gravity", "Isaac Newton"], ["the laws of motion", "Isaac Newton"],
    ["the laws of planetary motion", "Johannes Kepler"], ["the circulation of blood", "William Harvey"],
    ["vaccination", "Edward Jenner"], ["penicillin", "Alexander Fleming"],
    ["radium", "Marie Curie"], ["polonium", "Marie Curie"],
    ["the electron", "J.J. Thomson"], ["the proton", "Ernest Rutherford"],
    ["the neutron", "James Chadwick"], ["radioactivity", "Henri Becquerel"],
    ["the periodic table", "Dmitri Mendeleev"], ["the structure of DNA", "James Watson and Francis Crick"],
    ["blood groups", "Karl Landsteiner"], ["the planet Uranus", "William Herschel"],
    ["the planet Neptune", "Urbain Le Verrier"], ["the sea route to India", "Vasco da Gama"],
    ["the theory of evolution", "Charles Darwin"], ["the laws of heredity", "Gregor Mendel"],
    ["atmospheric pressure", "Evangelista Torricelli"], ["electromagnetic induction", "Michael Faraday"],
    ["X-rays", "Wilhelm Röntgen"], ["the theory of relativity", "Albert Einstein"],
    ["quantum theory", "Max Planck"], ["the model of the atom", "Niels Bohr"],
    ["the expanding universe", "Edwin Hubble"],
    ["bacteria", "Antonie van Leeuwenhoek"], ["cells", "Robert Hooke"],
    ["oxygen", "Joseph Priestley"], ["hydrogen", "Henry Cavendish"],
    ["nitrogen", "Daniel Rutherford"], ["helium", "Pierre Janssen and Norman Lockyer"],
    ["argon", "Lord Rayleigh and William Ramsay"], ["the polio vaccine", "Jonas Salk"],
    ["insulin", "Frederick Banting and Charles Best"], ["the malaria parasite", "Charles Laveran"],
    ["the planet Pluto", "Clyde Tombaugh"], ["pulsars", "Jocelyn Bell Burnell"],
    ["the cosmic microwave background", "Arno Penzias and Robert Wilson"],
    ["the cause of malaria", "Ronald Ross"], ["the tuberculosis bacterium", "Robert Koch"],
    ["the cholera bacterium", "Robert Koch"], ["the rabies vaccine", "Louis Pasteur"],
    ["pasteurisation", "Louis Pasteur"],
    ["the electron charge", "Robert Millikan"], ["the nucleus of the atom", "Ernest Rutherford"]
  ];
  const discovererWorks = new Map();
  for (const [thing, person] of discoveries) {
    if (!discovererWorks.has(person)) discovererWorks.set(person, []);
    discovererWorks.get(person).push(thing);
  }
  for (const [thing, person] of discoveries) {
    add("Who discovered " + thing + "?", person.charAt(0).toUpperCase() + person.slice(1) + " discovered " + thing + ".", "science discovery discoverer " + thing);
  }
  for (const [person, list] of discovererWorks) {
    const works = [...new Set(list)];
    add("What did " + person + " discover?", person.charAt(0).toUpperCase() + person.slice(1) + " discovered " + joinList(works) + ".", "science discovery discoverer " + person);
  }

  /* ---------- 13. SI units, vitamins, body and diseases ---------- */
  const siUnits = [
    ["length", "metre", "m"], ["mass", "kilogram", "kg"], ["time", "second", "s"],
    ["electric current", "ampere", "A"], ["temperature", "kelvin", "K"],
    ["amount of substance", "mole", "mol"], ["luminous intensity", "candela", "cd"],
    ["force", "newton", "N"], ["energy", "joule", "J"], ["power", "watt", "W"],
    ["pressure", "pascal", "Pa"], ["frequency", "hertz", "Hz"], ["electric charge", "coulomb", "C"],
    ["voltage", "volt", "V"], ["resistance", "ohm", "Ω"], ["conductance", "siemens", "S"],
    ["capacitance", "farad", "F"], ["inductance", "henry", "H"], ["magnetic flux", "weber", "Wb"],
    ["magnetic flux density", "tesla", "T"], ["radioactivity", "becquerel", "Bq"],
    ["absorbed radiation dose", "gray", "Gy"], ["equivalent radiation dose", "sievert", "Sv"],
    ["catalytic activity", "katal", "kat"], ["plane angle", "radian", "rad"], ["solid angle", "steradian", "sr"]
  ];
  for (const [quantity, unit, symbol] of siUnits) {
    add("What is the SI unit of " + quantity + "?", "The SI unit of " + quantity + " is the " + unit + " (" + symbol + ").", "science physics si unit " + quantity);
    add("The " + unit + " is the SI unit of which quantity?", "The " + unit + " is the SI unit of " + quantity + ".", "science physics si unit " + quantity);
    add("Which quantity is measured in the " + unit + "?", "The " + unit + " is the SI unit of " + quantity + ".", "science physics si unit " + quantity);
  }

  const vitamins = [
    ["vitamin A", "retinol", "night blindness"], ["vitamin B1", "thiamine", "beriberi"],
    ["vitamin B2", "riboflavin", "cracked lips and sore throat"], ["vitamin B3", "niacin", "pellagra"],
    ["vitamin B6", "pyridoxine", "anaemia and irritability"], ["vitamin B9", "folic acid", "neural tube defects"],
    ["vitamin B12", "cyanocobalamin", "pernicious anaemia"], ["vitamin C", "ascorbic acid", "scurvy"],
    ["vitamin D", "calciferol", "rickets"], ["vitamin E", "tocopherol", "weakness and nerve problems"],
    ["vitamin K", "phylloquinone", "poor blood clotting"]
  ];
  for (const [vitamin, chemical, deficiency] of vitamins) {
    add("What is the chemical name of " + vitamin + "?", "The chemical name of " + vitamin + " is " + chemical + ".", "science biology vitamin " + vitamin);
    add("Deficiency of which vitamin causes " + deficiency + "?", "Deficiency of " + vitamin + " causes " + deficiency + ".", "science biology vitamin deficiency " + vitamin);
  }

  const bodyFacts = [
    ["What is the largest organ of the human body?", "The skin is the largest organ of the human body."],
    ["What is the largest internal organ?", "The liver is the largest internal organ."],
    ["What is the smallest bone in the human body?", "The stapes, in the middle ear, is the smallest bone."],
    ["What is the longest bone in the human body?", "The femur, or thigh bone, is the longest bone."],
    ["What is the hardest substance in the human body?", "Tooth enamel is the hardest substance in the human body."],
    ["How many bones does an adult human have?", "An adult human has 206 bones."],
    ["How many bones does a newborn baby have?", "A newborn baby has about 300 bones, some of which fuse later."],
    ["How many teeth does an adult human have?", "An adult human has 32 teeth."],
    ["How many milk teeth does a child have?", "A child has 20 milk teeth."],
    ["Which organ pumps blood around the body?", "The heart pumps blood around the body."],
    ["Which organs filter waste from the blood?", "The kidneys filter waste from the blood."],
    ["Which organ produces insulin?", "The pancreas produces insulin."],
    ["Which organ stores bile?", "The gallbladder stores bile."],
    ["Which organs are used for breathing?", "The lungs are used for breathing."],
    ["What is the windpipe called?", "The windpipe is called the trachea."],
    ["What is the voice box called?", "The voice box is called the larynx."],
    ["What is the food pipe called?", "The food pipe is called the oesophagus."],
    ["What is the largest artery in the body?", "The aorta is the largest artery."],
    ["What are the smallest blood vessels called?", "The smallest blood vessels are capillaries."],
    ["What do red blood cells carry?", "Red blood cells carry oxygen."],
    ["What do white blood cells do?", "White blood cells fight infection."],
    ["What do platelets do?", "Platelets help blood to clot."],
    ["Which blood group is called the universal donor?", "O negative is called the universal donor."],
    ["Which blood group is called the universal recipient?", "AB positive is called the universal recipient."],
    ["What is the normal human body temperature?", "Normal body temperature is about 37°C (98.6°F)."],
    ["What is the pH of stomach acid?", "Stomach acid is strongly acidic, with a pH of about 1.5 to 3.5."],
    ["What is the longest nerve in the human body?", "The sciatic nerve is the longest nerve."],
    ["Which part of the brain controls balance?", "The cerebellum controls balance and coordination."],
    ["Which part of the brain controls thinking?", "The cerebrum controls thinking, memory and voluntary actions."],
    ["Which part of the brain controls breathing?", "The medulla oblongata controls breathing and heartbeat."],
    ["Which gland is called the master gland?", "The pituitary gland is called the master gland."],
    ["Which hormone prepares the body for fight or flight?", "Adrenaline prepares the body for fight or flight."],
    ["Which hormone lowers blood sugar?", "Insulin lowers blood sugar."],
    ["Which hormone raises blood sugar?", "Glucagon raises blood sugar."],
    ["Which vitamin is made in the skin from sunlight?", "Vitamin D is made in the skin from sunlight."],
    ["Which mineral is needed for strong bones?", "Calcium is needed for strong bones and teeth."],
    ["Which mineral is needed to make haemoglobin?", "Iron is needed to make haemoglobin."],
    ["Which mineral is needed by the thyroid gland?", "Iodine is needed by the thyroid gland."],
    ["What is the liquid part of blood called?", "The liquid part of blood is called plasma."],
    ["How many chromosomes does a human cell have?", "A normal human cell has 46 chromosomes."]
  ];
  for (const [q, a] of bodyFacts) add(q, a, "science biology human body");

  const diseases = [
    ["malaria", "Plasmodium"], ["dengue", "dengue virus"], ["COVID-19", "SARS-CoV-2"],
    ["influenza", "influenza virus"], ["the common cold", "rhinovirus"], ["tuberculosis", "Mycobacterium tuberculosis"],
    ["cholera", "Vibrio cholerae"], ["typhoid", "Salmonella typhi"], ["tetanus", "Clostridium tetani"],
    ["botulism", "Clostridium botulinum"], ["anthrax", "Bacillus anthracis"], ["leprosy", "Mycobacterium leprae"],
    ["plague", "Yersinia pestis"], ["pneumonia", "Streptococcus pneumoniae"], ["syphilis", "Treponema pallidum"],
    ["gonorrhoea", "Neisseria gonorrhoeae"], ["AIDS", "HIV"], ["hepatitis B", "hepatitis B virus"],
    ["hepatitis C", "hepatitis C virus"], ["rabies", "rabies virus"], ["polio", "poliovirus"],
    ["measles", "measles virus"], ["mumps", "mumps virus"], ["chickenpox", "varicella-zoster virus"],
    ["smallpox", "variola virus"], ["ringworm", "a fungus"], ["athlete's foot", "a fungus"],
    ["amoebic dysentery", "Entamoeba histolytica"]
  ];
  for (const [disease, pathogen] of diseases) {
    add("Which pathogen causes " + disease + "?", disease.charAt(0).toUpperCase() + disease.slice(1) + " is caused by " + pathogen + ".", "science biology disease pathogen " + disease);
  }

  /* ---------- 14. Physics laws and branches of science ---------- */
  const laws = [
    ["Newton's first law of motion", "An object stays at rest or keeps moving in a straight line at constant speed unless an external force acts on it."],
    ["Newton's second law of motion", "Force equals mass times acceleration, or F = ma."],
    ["Newton's third law of motion", "Every action has an equal and opposite reaction."],
    ["Newton's law of universal gravitation", "Every two masses attract each other with a force proportional to their masses and inversely proportional to the square of the distance between them."],
    ["the law of conservation of energy", "Energy cannot be created or destroyed; it only changes form."],
    ["the law of conservation of mass", "Matter cannot be created or destroyed in a chemical reaction."],
    ["the law of conservation of momentum", "The total momentum of a closed system stays constant."],
    ["the first law of thermodynamics", "Energy cannot be created or destroyed, only transferred or converted."],
    ["the second law of thermodynamics", "The entropy of an isolated system always increases."],
    ["Ohm's law", "Voltage equals current times resistance, or V = IR."],
    ["Hooke's law", "The extension of a spring is directly proportional to the force applied, up to the elastic limit."],
    ["Pascal's law", "Pressure applied to a confined fluid is transmitted equally in all directions."],
    ["Archimedes' principle", "The upward buoyant force on a body equals the weight of the fluid it displaces."],
    ["Boyle's law", "At constant temperature, the pressure of a gas is inversely proportional to its volume."],
    ["Charles's law", "At constant pressure, the volume of a gas is directly proportional to its absolute temperature."],
    ["Faraday's law of induction", "A changing magnetic field produces an electromotive force."],
    ["Lenz's law", "The induced current flows in a direction that opposes the change that caused it."],
    ["Coulomb's law", "The force between two charges is proportional to the charges and inversely proportional to the square of the distance between them."],
    ["Ampere's law", "A current produces a magnetic field around it."],
    ["Snell's law", "The ratio of the sines of the angles of incidence and refraction is constant for two media."],
    ["Kepler's first law", "Planets move in elliptical orbits with the Sun at one focus."],
    ["Kepler's second law", "A planet sweeps equal areas in equal times."],
    ["Kepler's third law", "The square of the orbital period is proportional to the cube of the semi-major axis."],
    ["the photoelectric effect", "Light can knock electrons out of a metal surface when its frequency is high enough."]
  ];
  for (const [law, meaning] of laws) add("What does " + law + " state?", law.charAt(0).toUpperCase() + law.slice(1) + " states that " + meaning.charAt(0).toLowerCase() + meaning.slice(1), "science physics law " + law);

  const branches = [
    ["acoustics", "sound"], ["aerodynamics", "the motion of air and gases"], ["anatomy", "the structure of living things"],
    ["astronomy", "stars and the universe"], ["botany", "plants"], ["cardiology", "the heart"],
    ["cartography", "maps"], ["cytology", "cells"], ["ecology", "the relationship between living things and their environment"],
    ["entomology", "insects"], ["epidemiology", "the spread of diseases"], ["etymology", "the origin of words"],
    ["geology", "rocks and the Earth"], ["herpetology", "reptiles and amphibians"], ["histology", "tissues"],
    ["meteorology", "weather and the atmosphere"], ["mycology", "fungi"], ["neurology", "the nervous system"],
    ["ornithology", "birds"], ["palaeontology", "fossils and ancient life"], ["pathology", "disease"],
    ["pharmacology", "medicines and drugs"], ["seismology", "earthquakes"], ["taxonomy", "classification"],
    ["zoology", "animals"]
  ];
  for (const [branch, subject] of branches) add("What does " + branch + " study?", branch.charAt(0).toUpperCase() + branch.slice(1) + " is the study of " + subject + ".", "science branch of science " + branch);

  /* ---------- 15. United States state capitals ---------- */
  const states = [
    ["Alabama", "Montgomery"], ["Alaska", "Juneau"], ["Arizona", "Phoenix"], ["Arkansas", "Little Rock"],
    ["California", "Sacramento"], ["Colorado", "Denver"], ["Connecticut", "Hartford"], ["Delaware", "Dover"],
    ["Florida", "Tallahassee"], ["Georgia", "Atlanta"], ["Hawaii", "Honolulu"], ["Idaho", "Boise"],
    ["Illinois", "Springfield"], ["Indiana", "Indianapolis"], ["Iowa", "Des Moines"], ["Kansas", "Topeka"],
    ["Kentucky", "Frankfort"], ["Louisiana", "Baton Rouge"], ["Maine", "Augusta"], ["Maryland", "Annapolis"],
    ["Massachusetts", "Boston"], ["Michigan", "Lansing"], ["Minnesota", "Saint Paul"], ["Mississippi", "Jackson"],
    ["Missouri", "Jefferson City"], ["Montana", "Helena"], ["Nebraska", "Lincoln"], ["Nevada", "Carson City"],
    ["New Hampshire", "Concord"], ["New Jersey", "Trenton"], ["New Mexico", "Santa Fe"], ["New York", "Albany"],
    ["North Carolina", "Raleigh"], ["North Dakota", "Bismarck"], ["Ohio", "Columbus"], ["Oklahoma", "Oklahoma City"],
    ["Oregon", "Salem"], ["Pennsylvania", "Harrisburg"], ["Rhode Island", "Providence"], ["South Carolina", "Columbia"],
    ["South Dakota", "Pierre"], ["Tennessee", "Nashville"], ["Texas", "Austin"], ["Utah", "Salt Lake City"],
    ["Vermont", "Montpelier"], ["Virginia", "Richmond"], ["Washington", "Olympia"], ["West Virginia", "Charleston"],
    ["Wisconsin", "Madison"], ["Wyoming", "Cheyenne"]
  ];
  for (const [state, capital] of states) {
    add("What is the capital of the US state of " + state + "?", "The capital of " + state + " is " + capital + ".", "geography usa state capital " + state);
    add(capital + " is the capital of which US state?", capital + " is the capital of " + state + ".", "geography usa state capital " + state);
  }

  /* ---------- 16. Books and authors ---------- */
  const books = [
    ["Pride and Prejudice", "Jane Austen"], ["Moby-Dick", "Herman Melville"],
    ["War and Peace", "Leo Tolstoy"], ["Anna Karenina", "Leo Tolstoy"],
    ["Crime and Punishment", "Fyodor Dostoevsky"], ["The Brothers Karamazov", "Fyodor Dostoevsky"],
    ["Oliver Twist", "Charles Dickens"], ["A Tale of Two Cities", "Charles Dickens"],
    ["Great Expectations", "Charles Dickens"], ["The Old Man and the Sea", "Ernest Hemingway"],
    ["The Sun Also Rises", "Ernest Hemingway"], ["To Kill a Mockingbird", "Harper Lee"],
    ["1984", "George Orwell"], ["Animal Farm", "George Orwell"],
    ["The Hobbit", "J.R.R. Tolkien"], ["The Lord of the Rings", "J.R.R. Tolkien"],
    ["Harry Potter and the Philosopher's Stone", "J.K. Rowling"], ["The Alchemist", "Paulo Coelho"],
    ["The Little Prince", "Antoine de Saint-Exupéry"], ["Don Quixote", "Miguel de Cervantes"],
    ["The Odyssey", "Homer"], ["The Iliad", "Homer"], ["The Divine Comedy", "Dante Alighieri"],
    ["The Prince", "Niccolò Machiavelli"], ["The Republic", "Plato"],
    ["The Wealth of Nations", "Adam Smith"], ["The Communist Manifesto", "Karl Marx and Friedrich Engels"],
    ["Das Kapital", "Karl Marx"], ["A Brief History of Time", "Stephen Hawking"],
    ["The Origin of Species", "Charles Darwin"], ["The Diary of a Young Girl", "Anne Frank"],
    ["The Adventures of Tom Sawyer", "Mark Twain"], ["Adventures of Huckleberry Finn", "Mark Twain"],
    ["The Jungle Book", "Rudyard Kipling"], ["Kim", "Rudyard Kipling"],
    ["Things Fall Apart", "Chinua Achebe"], ["Midnight's Children", "Salman Rushdie"],
    ["The God of Small Things", "Arundhati Roy"], ["Gitanjali", "Rabindranath Tagore"],
    ["The Guide", "R.K. Narayan"], ["Malgudi Days", "R.K. Narayan"],
    ["The White Tiger", "Aravind Adiga"], ["Life of Pi", "Yann Martel"],
    ["The Kite Runner", "Khaled Hosseini"], ["A Thousand Splendid Suns", "Khaled Hosseini"],
    ["The Book Thief", "Markus Zusak"], ["The Hunger Games", "Suzanne Collins"],
    ["The Fault in Our Stars", "John Green"], ["The Great Gatsby", "F. Scott Fitzgerald"],
    ["Frankenstein", "Mary Shelley"], ["Dracula", "Bram Stoker"]
  ];
  const authorBooks = new Map();
  for (const [book, author] of books) {
    if (!authorBooks.has(author)) authorBooks.set(author, []);
    authorBooks.get(author).push(book);
  }
  for (const [book, author] of books) {
    add("Who wrote " + book + "?", book + " was written by " + author + ".", "english literature book author " + book);
  }
  for (const [author, list] of authorBooks) {
    const written = [...new Set(list)];
    add("Which book was written by " + author + "?", author + " wrote " + joinList(written) + ".", "english literature book author " + author);
  }

  /* ---------- 17. Important years ---------- */
  const events = [
    ["India became independent", "1947"], ["the Indian Constitution was adopted", "1949"],
    ["India became a republic", "1950"], ["the Jallianwala Bagh massacre took place", "1919"],
    ["the Dandi March took place", "1930"], ["the Quit India Movement began", "1942"],
    ["the First Battle of Panipat was fought", "1526"], ["the Second Battle of Panipat was fought", "1556"],
    ["the Third Battle of Panipat was fought", "1761"], ["the Battle of Plassey was fought", "1757"],
    ["the Battle of Buxar was fought", "1764"], ["the Revolt of 1857 began", "1857"],
    ["the Indian National Congress was founded", "1885"], ["the Partition of Bengal took place", "1905"],
    ["the Simon Commission arrived in India", "1928"], ["the Lahore Session declared Purna Swaraj", "1929"],
    ["the Cripps Mission came to India", "1942"], ["the Cabinet Mission came to India", "1946"],
    ["India's first satellite Aryabhata was launched", "1975"], ["Chandrayaan-1 was launched", "2008"],
    ["the Mangalyaan mission was launched", "2013"], ["World War I began", "1914"],
    ["World War II began", "1939"], ["World War II ended", "1945"],
    ["the French Revolution began", "1789"], ["the American Declaration of Independence was signed", "1776"],
    ["the Russian Revolution took place", "1917"], ["the Berlin Wall fell", "1989"],
    ["the first human landed on the Moon", "1969"], ["the Titanic sank", "1912"],
    ["the Wright brothers made the first powered flight", "1903"], ["Columbus reached the Americas", "1492"],
    ["Vasco da Gama reached India", "1498"], ["the Magna Carta was signed", "1215"],
    ["the Battle of Waterloo was fought", "1815"], ["Nelson Mandela became President of South Africa", "1994"],
    ["the Berlin Wall was built", "1961"], ["the United Nations was founded", "1945"],
    ["NATO was founded", "1949"], ["India's national anthem was adopted", "1950"],
    ["India's national flag was adopted", "1947"], ["the Chinese Revolution took place", "1949"],
    ["the Cuban Revolution took place", "1959"], ["the Iranian Revolution took place", "1979"],
    ["the Soviet Union dissolved", "1991"], ["the euro was introduced", "1999"],
    ["the first iPhone was launched", "2007"], ["the Battle of Haldighati was fought", "1576"],
    ["Akbar became the Mughal emperor", "1556"]
  ];
  const yearEvents = new Map();
  for (const [event, year] of events) {
    if (!yearEvents.has(year)) yearEvents.set(year, []);
    yearEvents.get(year).push(event);
  }
  for (const [event, year] of events) {
    add("In which year did this event take place: " + event + "?", event.charAt(0).toUpperCase() + event.slice(1) + " in " + year + ".", "history year event " + event);
  }
  for (const [year, list] of yearEvents) {
    if (list.length === 1) add("Which event happened in " + year + "?", "In " + year + ", " + list[0] + ".", "history year event " + year);
  }

  /* ---------- 18. Presidents of the United States ---------- */
  const presidents = [
    [1, "George Washington"], [2, "John Adams"], [3, "Thomas Jefferson"], [4, "James Madison"],
    [5, "James Monroe"], [6, "John Quincy Adams"], [7, "Andrew Jackson"], [8, "Martin Van Buren"],
    [9, "William Henry Harrison"], [10, "John Tyler"], [11, "James K. Polk"], [12, "Zachary Taylor"],
    [13, "Millard Fillmore"], [14, "Franklin Pierce"], [15, "James Buchanan"], [16, "Abraham Lincoln"],
    [17, "Andrew Johnson"], [18, "Ulysses S. Grant"], [19, "Rutherford B. Hayes"], [20, "James A. Garfield"],
    [21, "Chester A. Arthur"], [22, "Grover Cleveland"], [23, "Benjamin Harrison"], [24, "Grover Cleveland"],
    [25, "William McKinley"], [26, "Theodore Roosevelt"], [27, "William Howard Taft"], [28, "Woodrow Wilson"],
    [29, "Warren G. Harding"], [30, "Calvin Coolidge"], [31, "Herbert Hoover"], [32, "Franklin D. Roosevelt"],
    [33, "Harry S. Truman"], [34, "Dwight D. Eisenhower"], [35, "John F. Kennedy"], [36, "Lyndon B. Johnson"],
    [37, "Richard Nixon"], [38, "Gerald Ford"], [39, "Jimmy Carter"], [40, "Ronald Reagan"],
    [41, "George H. W. Bush"], [42, "Bill Clinton"], [43, "George W. Bush"], [44, "Barack Obama"],
    [45, "Donald Trump"], [46, "Joe Biden"], [47, "Donald Trump"]
  ];
  const presidentNumbers = new Map();
  for (const [number, name] of presidents) {
    if (!presidentNumbers.has(name)) presidentNumbers.set(name, []);
    presidentNumbers.get(name).push(number);
  }
  for (const [number, name] of presidents) {
    const suffix = number === 1 ? "st" : number === 2 ? "nd" : number === 3 ? "rd" : "th";
    add("Who was the " + number + suffix + " President of the United States?", "The " + number + suffix + " President of the United States was " + name + ".", "civics usa president " + name);
    if (presidentNumbers.get(name).length === 1) add("Which number President of the United States was " + name + "?", name + " was the " + number + suffix + " President of the United States.", "civics usa president " + name);
  }

  /* ---------- 19. Computer full forms and shortcuts ---------- */
  const fullForms = [
    ["CPU", "Central Processing Unit"], ["RAM", "Random Access Memory"], ["ROM", "Read Only Memory"],
    ["GPU", "Graphics Processing Unit"], ["SSD", "Solid State Drive"], ["HDD", "Hard Disk Drive"],
    ["USB", "Universal Serial Bus"], ["URL", "Uniform Resource Locator"], ["HTTP", "HyperText Transfer Protocol"],
    ["HTTPS", "HyperText Transfer Protocol Secure"], ["HTML", "HyperText Markup Language"], ["CSS", "Cascading Style Sheets"],
    ["JSON", "JavaScript Object Notation"], ["XML", "Extensible Markup Language"], ["SQL", "Structured Query Language"],
    ["API", "Application Programming Interface"], ["GUI", "Graphical User Interface"], ["OS", "Operating System"],
    ["BIOS", "Basic Input Output System"], ["LAN", "Local Area Network"], ["WAN", "Wide Area Network"],
    ["MAN", "Metropolitan Area Network"], ["VPN", "Virtual Private Network"], ["ISP", "Internet Service Provider"],
    ["DNS", "Domain Name System"], ["DHCP", "Dynamic Host Configuration Protocol"], ["FTP", "File Transfer Protocol"],
    ["SMTP", "Simple Mail Transfer Protocol"], ["IMAP", "Internet Message Access Protocol"], ["POP3", "Post Office Protocol 3"],
    ["TCP", "Transmission Control Protocol"], ["UDP", "User Datagram Protocol"], ["IP", "Internet Protocol"],
    ["VOIP", "Voice over Internet Protocol"], ["PDF", "Portable Document Format"], ["PNG", "Portable Network Graphics"],
    ["JPEG", "Joint Photographic Experts Group"], ["GIF", "Graphics Interchange Format"], ["MP3", "MPEG Audio Layer 3"],
    ["MP4", "MPEG-4 Part 14"], ["AVI", "Audio Video Interleave"], ["CMOS", "Complementary Metal Oxide Semiconductor"],
    ["ALU", "Arithmetic Logic Unit"], ["CU", "Control Unit"], ["PC", "Personal Computer"],
    ["ICT", "Information and Communication Technology"], ["AI", "Artificial Intelligence"], ["ML", "Machine Learning"],
    ["IoT", "Internet of Things"], ["AR", "Augmented Reality"], ["VR", "Virtual Reality"],
    ["GPS", "Global Positioning System"], ["GSM", "Global System for Mobile Communications"], ["SIM", "Subscriber Identity Module"],
    ["OTP", "One Time Password"], ["PIN", "Personal Identification Number"], ["ATM", "Automated Teller Machine"],
    ["POS", "Point of Sale"], ["QR", "Quick Response"], ["LED", "Light Emitting Diode"],
    ["LCD", "Liquid Crystal Display"], ["OLED", "Organic Light Emitting Diode"], ["UPS", "Uninterruptible Power Supply"],
    ["SMPS", "Switched Mode Power Supply"], ["NIC", "Network Interface Card"], ["MAC", "Media Access Control"],
    ["IDE", "Integrated Development Environment"], ["SDK", "Software Development Kit"], ["DBMS", "Database Management System"],
    ["RDBMS", "Relational Database Management System"], ["CRUD", "Create Read Update Delete"], ["DDL", "Data Definition Language"],
    ["DML", "Data Manipulation Language"], ["DCL", "Data Control Language"], ["TCL", "Transaction Control Language"],
    ["VLSI", "Very Large Scale Integration"], ["ASCII", "American Standard Code for Information Interchange"],
    ["EBCDIC", "Extended Binary Coded Decimal Interchange Code"], ["MIME", "Multipurpose Internet Mail Extensions"],
    ["SVG", "Scalable Vector Graphics"], ["WSDL", "Web Services Description Language"]
  ];
  for (const [short, full] of fullForms) add("What is the full form of " + short + "?", "The full form of " + short + " is " + full + ".", "computer full form " + short);

  const shortcuts = [
    ["Ctrl+C", "copy the selected item"], ["Ctrl+V", "paste the copied item"], ["Ctrl+X", "cut the selected item"],
    ["Ctrl+Z", "undo the last action"], ["Ctrl+Y", "redo the last action"], ["Ctrl+A", "select all"],
    ["Ctrl+S", "save the current file"], ["Ctrl+P", "print the current page"], ["Ctrl+F", "find text on the page"],
    ["Ctrl+N", "open a new window"], ["Ctrl+O", "open a file"], ["Ctrl+W", "close the current tab"],
    ["Ctrl+R", "reload the page"], ["Ctrl+T", "open a new tab"], ["Ctrl+Shift+T", "reopen the last closed tab"],
    ["Ctrl+Shift+N", "open a new incognito window"], ["Alt+Tab", "switch between open apps"], ["Alt+F4", "close the active window"],
    ["Windows+D", "show the desktop"], ["Windows+E", "open File Explorer"], ["Windows+L", "lock the computer"],
    ["Windows+R", "open the Run box"], ["Windows+S", "open search"], ["Windows+I", "open Settings"],
    ["F1", "open help"], ["F2", "rename the selected item"], ["F3", "search"],
    ["F5", "refresh the page"], ["F11", "switch to full screen"], ["Delete", "delete the selected item"],
    ["Shift+Delete", "delete permanently"], ["Home", "go to the beginning of a line"], ["End", "go to the end of a line"],
    ["Page Up", "scroll up one screen"], ["Page Down", "scroll down one screen"], ["Ctrl+Home", "go to the beginning of the document"],
    ["Ctrl+End", "go to the end of the document"], ["Ctrl+Backspace", "delete the previous word"], ["Ctrl+Left", "move one word left"],
    ["Ctrl+Right", "move one word right"]
  ];
  for (const [keys, action] of shortcuts) add("What does the shortcut " + keys + " do?", keys + " is used to " + action + ".", "computer shortcut keyboard " + keys);

  const extensions = [
    [".txt", "a plain text file"], [".doc", "a Word document"], [".docx", "a Word document"],
    [".pdf", "a portable document"], [".xls", "an Excel spreadsheet"], [".xlsx", "an Excel spreadsheet"],
    [".ppt", "a PowerPoint presentation"], [".pptx", "a PowerPoint presentation"], [".jpg", "an image"],
    [".jpeg", "an image"], [".png", "an image"], [".gif", "an animated or still image"],
    [".svg", "a vector image"], [".mp3", "an audio file"], [".wav", "an audio file"],
    [".mp4", "a video file"], [".avi", "a video file"], [".mkv", "a video file"],
    [".zip", "a compressed archive"], [".rar", "a compressed archive"], [".html", "a web page"],
    [".css", "a stylesheet"], [".js", "a JavaScript file"], [".json", "a data file"],
    [".xml", "a data file"], [".csv", "a comma-separated values file"], [".exe", "a Windows program"],
    [".apk", "an Android app"], [".ipa", "an iOS app"], [".py", "a Python file"],
    [".java", "a Java file"], [".cpp", "a C++ file"], [".iso", "a disk image"],
    [".bat", "a Windows batch file"], [".sh", "a shell script"], [".log", "a log file"],
    [".md", "a Markdown file"], [".psd", "a Photoshop file"], [".ttf", "a font file"]
  ];
  for (const [ext, meaning] of extensions) add("What does the file extension " + ext + " mean?", ext + " is " + meaning + ".", "computer file extension " + ext);

  /* ---------- 20. India and world general knowledge ---------- */
  const parks = [
    ["Jim Corbett National Park", "Uttarakhand"], ["Kaziranga National Park", "Assam"],
    ["Gir National Park", "Gujarat"], ["Sundarbans National Park", "West Bengal"],
    ["Ranthambore National Park", "Rajasthan"], ["Sariska Tiger Reserve", "Rajasthan"],
    ["Kanha National Park", "Madhya Pradesh"], ["Bandhavgarh National Park", "Madhya Pradesh"],
    ["Pench National Park", "Madhya Pradesh"], ["Satpura National Park", "Madhya Pradesh"],
    ["Tadoba National Park", "Maharashtra"], ["Bandipur National Park", "Karnataka"],
    ["Nagarhole National Park", "Karnataka"], ["Anamalai Tiger Reserve", "Tamil Nadu"],
    ["Mudumalai National Park", "Tamil Nadu"], ["Periyar National Park", "Kerala"],
    ["Eravikulam National Park", "Kerala"], ["Silent Valley National Park", "Kerala"],
    ["Valley of Flowers National Park", "Uttarakhand"], ["Nanda Devi National Park", "Uttarakhand"],
    ["Hemis National Park", "Ladakh"], ["Dachigam National Park", "Jammu and Kashmir"],
    ["Great Himalayan National Park", "Himachal Pradesh"], ["Pin Valley National Park", "Himachal Pradesh"],
    ["Keoladeo Ghana National Park", "Rajasthan"], ["Bhitarkanika National Park", "Odisha"],
    ["Simlipal National Park", "Odisha"], ["Manas National Park", "Assam"],
    ["Nameri National Park", "Assam"], ["Namdapha National Park", "Arunachal Pradesh"],
    ["Keibul Lamjao National Park", "Manipur"], ["Intanki National Park", "Nagaland"],
    ["Balphakram National Park", "Meghalaya"], ["Nokrek National Park", "Meghalaya"],
    ["Dampa Tiger Reserve", "Mizoram"], ["Clouded Leopard National Park", "Tripura"],
    ["Buxa Tiger Reserve", "West Bengal"], ["Gorumara National Park", "West Bengal"],
    ["Neora Valley National Park", "West Bengal"], ["Betla National Park", "Jharkhand"],
    ["Palamau Tiger Reserve", "Jharkhand"], ["Sanjay Gandhi National Park", "Maharashtra"],
    ["Mollem National Park", "Goa"], ["Anshi National Park", "Karnataka"],
    ["Kudremukh National Park", "Karnataka"], ["Mukurthi National Park", "Tamil Nadu"],
    ["Rajaji National Park", "Uttarakhand"], ["Desert National Park", "Rajasthan"],
    ["Bhadra Wildlife Sanctuary", "Karnataka"], ["Chinnar Wildlife Sanctuary", "Kerala"]
  ];
  for (const [park, state] of parks) add("In which state is " + park + " located?", park + " is located in " + state + ".", "india national park geography " + state);

  const organisations = [
    ["the United Nations", "New York City"], ["UNESCO", "Paris"], ["the World Health Organization", "Geneva"],
    ["the World Trade Organization", "Geneva"], ["the International Labour Organization", "Geneva"],
    ["the International Committee of the Red Cross", "Geneva"], ["the International Monetary Fund", "Washington, D.C."],
    ["the World Bank", "Washington, D.C."], ["NATO", "Brussels"], ["the European Union", "Brussels"],
    ["OPEC", "Vienna"], ["the International Atomic Energy Agency", "Vienna"], ["Interpol", "Lyon"],
    ["Amnesty International", "London"], ["Greenpeace", "Amsterdam"], ["WWF", "Gland"],
    ["ISRO", "Bengaluru"], ["NASA", "Washington, D.C."], ["DRDO", "New Delhi"],
    ["BARC", "Mumbai"], ["the Reserve Bank of India", "Mumbai"], ["SEBI", "Mumbai"],
    ["NITI Aayog", "New Delhi"], ["UPSC", "New Delhi"], ["the Election Commission of India", "New Delhi"],
    ["the Supreme Court of India", "New Delhi"], ["the International Court of Justice", "The Hague"],
    ["the International Criminal Court", "The Hague"], ["the Asian Development Bank", "Manila"],
    ["SAARC", "Kathmandu"], ["ASEAN", "Jakarta"], ["the African Union", "Addis Ababa"],
    ["the Commonwealth", "London"], ["the Food and Agriculture Organization", "Rome"],
    ["the World Food Programme", "Rome"], ["UNICEF", "New York City"], ["UNHCR", "Geneva"],
    ["the World Economic Forum", "Cologny"], ["the International Olympic Committee", "Lausanne"],
    ["the International Maritime Organization", "London"]
  ];
  for (const [org, city] of organisations) add("Where is the headquarters of " + org + "?", "The headquarters of " + org + " is in " + city + ".", "world organisations headquarters " + org);

  const monuments = [
    ["the Taj Mahal", "Agra"], ["the Red Fort", "Delhi"], ["the Qutub Minar", "Delhi"],
    ["India Gate", "Delhi"], ["Humayun's Tomb", "Delhi"], ["the Lotus Temple", "Delhi"],
    ["Akshardham Temple", "Delhi"], ["Jantar Mantar", "Jaipur"], ["Hawa Mahal", "Jaipur"],
    ["Amber Fort", "Jaipur"], ["the City Palace", "Udaipur"], ["Mehrangarh Fort", "Jodhpur"],
    ["the Gateway of India", "Mumbai"], ["Chhatrapati Shivaji Terminus", "Mumbai"],
    ["the Ellora Caves", "Maharashtra"], ["the Ajanta Caves", "Maharashtra"], ["the Elephanta Caves", "Maharashtra"],
    ["the Sanchi Stupa", "Madhya Pradesh"], ["the Khajuraho Temples", "Madhya Pradesh"],
    ["the Konark Sun Temple", "Odisha"], ["the Jagannath Temple", "Puri"],
    ["the Victoria Memorial", "Kolkata"], ["the Howrah Bridge", "Kolkata"],
    ["the Charminar", "Hyderabad"], ["Golconda Fort", "Hyderabad"], ["Mysore Palace", "Mysore"],
    ["Hampi", "Karnataka"], ["the Meenakshi Temple", "Madurai"], ["Brihadeeswarar Temple", "Thanjavur"],
    ["Mahabalipuram", "Tamil Nadu"], ["the Golden Temple", "Amritsar"], ["the Wagah Border", "Amritsar"],
    ["the Sun Temple", "Modhera"], ["Rani ki Vav", "Patan"], ["the Statue of Unity", "Gujarat"],
    ["Dholavira", "Gujarat"], ["Fatehpur Sikri", "Uttar Pradesh"], ["Sarnath", "Uttar Pradesh"],
    ["Bodh Gaya", "Bihar"], ["Nalanda", "Bihar"]
  ];
  for (const [monument, place] of monuments) add("Where is " + monument + " located?", monument.charAt(0).toUpperCase() + monument.slice(1) + " is located in " + place + ".", "india monuments location " + place);

  const sportsFacts = [
    ["How many players are there in a cricket team?", "A cricket team has 11 players."],
    ["How many players are there in a football team?", "A football team has 11 players."],
    ["How many players are there in a hockey team?", "A hockey team has 11 players."],
    ["How many players are there in a basketball team?", "A basketball team has 5 players on the court."],
    ["How many players are there in a volleyball team?", "A volleyball team has 6 players on the court."],
    ["How many players are there in a kabaddi team?", "A kabaddi team has 7 players."],
    ["How many players are there in a baseball team?", "A baseball team has 9 players on the field."],
    ["How many players are there in a rugby team?", "A rugby union team has 15 players."],
    ["How long is a standard football match?", "A standard football match lasts 90 minutes plus stoppage time."],
    ["How many days does a Test cricket match last?", "A Test cricket match can last up to 5 days."],
    ["How many squares are there on a chessboard?", "A chessboard has 64 squares."],
    ["How many players are there in a chess game?", "A chess game is played by 2 players."],
    ["How many players are there in a tennis singles match?", "A tennis singles match has 2 players."],
    ["How many Grand Slam tennis tournaments are held each year?", "There are 4 Grand Slam tennis tournaments each year."],
    ["Which surface is the Wimbledon tennis tournament played on?", "Wimbledon is played on grass."],
    ["Which surface is the French Open played on?", "The French Open is played on clay."],
    ["Which surface is the Australian Open played on?", "The Australian Open is played on hard courts."],
    ["Which surface is the US Open played on?", "The US Open is played on hard courts."],
    ["Which country won the 2023 Cricket World Cup?", "Australia won the 2023 Cricket World Cup."],
    ["Which country won the 2022 FIFA World Cup?", "Argentina won the 2022 FIFA World Cup."],
    ["How often are the Summer Olympic Games held?", "The Summer Olympic Games are held every 4 years."],
    ["How often are the Commonwealth Games held?", "The Commonwealth Games are held every 4 years."],
    ["How often are the Asian Games held?", "The Asian Games are held every 4 years."],
    ["How often is the Cricket World Cup held?", "The Cricket World Cup is held every 4 years."],
    ["How often is the FIFA World Cup held?", "The FIFA World Cup is held every 4 years."],
    ["What is the national sport of India?", "Hockey is widely regarded as India's national sport."],
    ["What is the national sport of Japan?", "Sumo wrestling is Japan's national sport."],
    ["What is the national sport of Canada?", "Ice hockey is Canada's national winter sport."],
    ["What is the national sport of Bangladesh?", "Kabaddi is Bangladesh's national sport."],
    ["What is the national sport of Pakistan?", "Field hockey is Pakistan's national sport."]
  ];
  for (const [q, a] of sportsFacts) add(q, a, "sports general knowledge");

  const days = [
    ["National Youth Day", "12 January"], ["Army Day", "15 January"], ["Republic Day", "26 January"],
    ["World Cancer Day", "4 February"], ["Valentine's Day", "14 February"], ["International Women's Day", "8 March"],
    ["World Water Day", "22 March"], ["World Health Day", "7 April"], ["Ambedkar Jayanti", "14 April"],
    ["World Earth Day", "22 April"], ["Labour Day", "1 May"], ["World Environment Day", "5 June"],
    ["International Yoga Day", "21 June"], ["World Population Day", "11 July"], ["Independence Day", "15 August"],
    ["Teachers' Day", "5 September"], ["Hindi Diwas", "14 September"], ["World Ozone Day", "16 September"],
    ["Gandhi Jayanti", "2 October"], ["World Mental Health Day", "10 October"], ["World Food Day", "16 October"],
    ["United Nations Day", "24 October"], ["Children's Day", "14 November"], ["Constitution Day", "26 November"],
    ["World AIDS Day", "1 December"], ["National Mathematics Day", "22 December"], ["Christmas", "25 December"],
    ["New Year's Day", "1 January"], ["World Wildlife Day", "3 March"], ["International Literacy Day", "8 September"]
  ];
  for (const [day, date] of days) add("When is " + day + " celebrated?", day + " is celebrated on " + date + ".", "general knowledge important days " + day);

  window.TUTOR_KB = existing;
  window.TUTOR_KB.push(...KB);
})();
