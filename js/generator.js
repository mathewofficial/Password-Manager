/* Vaultly — password / passphrase / PIN generator (crypto-random, unbiased) */
(function (g) {
  'use strict';
  const VL = (g.VL = g.VL || {});
  const { randomInt } = VL.util;

  const SETS = {
    lower: 'abcdefghijklmnopqrstuvwxyz',
    upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    digits: '0123456789',
    symbols: '!@#$%^&*()-_=+[]{};:,.<>?/~',
  };
  const AMBIGUOUS = 'Il1O0o';

  const WORDS = Array.from(new Set((
    'able acid acorn actor adapt agent alarm album alert alley amber anchor angle ankle apple april apron arbor arena armor arrow atlas attic audio autumn ' +
    'badge bagel baker banjo barn basil basket beach beacon beaver bench berry bicycle bison blade blanket blossom boat bonus border bottle bounce branch bread ' +
    'breeze brick bridge bronze brook bubble bucket buffalo butter button cabin cable cactus camel candle canyon carbon cargo carpet carrot castle cattle cave ' +
    'cedar cellar cherry chess chimney circle citrus clever cliff clock cloud clover cobalt coconut coffee comet compass copper coral cotton cougar cradle crater ' +
    'crayon creek cricket crystal curtain cycle daisy dancer dawn desert diamond dinner dolphin donkey dragon drift drum eagle echo eclipse elbow ember engine ' +
    'falcon feather fern ferry fiddle finch flame flint flower forest fossil fox frost galaxy garden garlic gazelle ginger glacier glove goblet golden gopher ' +
    'granite grape gravel guitar hammer harbor harvest hazel helmet heron hickory honey horizon hornet island ivory jacket jaguar jasmine jelly jungle kettle ' +
    'kernel kitten ladder lagoon lantern lava lemon lentil lilac linen lizard lobster lotus lumber magnet mango maple marble meadow melon mirror mitten monsoon ' +
    'mosaic mountain muffin nectar needle nickel noodle nutmeg oasis ocean olive onion orange orchid otter oyster paddle panda pantry parrot peach pebble pepper ' +
    'pigeon pillow pine planet plum pocket pond poppy prairie pumpkin puzzle quartz quill rabbit radish rainbow raven reef ribbon river rocket saddle saffron ' +
    'salmon sandal sapphire scarf season shadow shell signal silver sketch slate sparrow spice spider spruce squirrel stable storm sunset swan table teapot ' +
    'thunder tiger timber tomato tower trail tulip tunnel turtle umbrella valley velvet violet walnut waffle willow window winter wizard yogurt zebra zephyr ' +
    'anvil bamboo basin cabbage canoe cheetah cinder cobweb comma cushion dagger dune eagle fable fjord gadget glimmer goose hedge igloo jigsaw kayak lemur ' +
    'locket meteor mussel nomad orbit pewter pixel plateau quiver ripple sable thicket tundra vessel warbler yonder zenith'
  ).split(/\s+/).filter(Boolean)));
  const WORD_SET = new Set(WORDS);

  function pick(str) { return str[randomInt(str.length)]; }
  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function password(opts) {
    const o = Object.assign({ length: 20, lower: true, upper: true, digits: true, symbols: true, avoidAmbiguous: false }, opts);
    let classes = ['lower', 'upper', 'digits', 'symbols'].filter((k) => o[k]).map((k) => {
      let s = SETS[k];
      if (o.avoidAmbiguous) s = s.split('').filter((c) => !AMBIGUOUS.includes(c)).join('');
      return s;
    });
    if (!classes.length) classes = [SETS.lower];
    const length = Math.max(classes.length, Math.min(128, Math.floor(o.length) || 20));
    const pool = classes.join('');
    const chars = classes.map(pick);
    while (chars.length < length) chars.push(pick(pool));
    const value = shuffle(chars).join('');
    return { value, bits: length * Math.log2(pool.length) };
  }

  function passphrase(opts) {
    const o = Object.assign({ words: 6, separator: '-', capitalize: false, number: false }, opts);
    const n = Math.max(3, Math.min(16, Math.floor(o.words) || 6));
    const picked = [];
    for (let i = 0; i < n; i++) {
      let w = WORDS[randomInt(WORDS.length)];
      if (o.capitalize) w = w[0].toUpperCase() + w.slice(1);
      picked.push(w);
    }
    let bits = n * Math.log2(WORDS.length);
    if (o.number) {
      const idx = randomInt(picked.length);
      picked[idx] += String(randomInt(10));
      bits += Math.log2(10 * picked.length);
    }
    return { value: picked.join(o.separator), bits };
  }

  function pin(opts) {
    const length = Math.max(4, Math.min(16, Math.floor((opts && opts.length) || 6)));
    let value = '';
    for (let i = 0; i < length; i++) value += pick(SETS.digits);
    return { value, bits: length * Math.log2(10) };
  }

  VL.generator = { SETS, WORDS, WORD_SET, password, passphrase, pin };
})(globalThis);
