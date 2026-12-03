/* Vaultly — password strength estimator (heuristic; runs fully offline) */
(function (g) {
  'use strict';
  const VL = (g.VL = g.VL || {});

  const COMMON = new Set((
    'password 123456 12345678 123456789 1234567890 qwerty qwertyuiop abc123 letmein welcome admin iloveyou monkey dragon football baseball ' +
    'login master sunshine princess passw0rd trustno1 111111 000000 1q2w3e4r password1 changeme secret shadow superman michael jordan harley ' +
    'hunter ranger buster soccer killer george charlie andrew michelle jessica pepper zaq12wsx asdfgh asdfghjkl zxcvbn zxcvbnm starwars whatever ' +
    'freedom access flower hello cheese batman computer internet summer winter spring autumn 654321 987654321 qazwsx 123123 121212 abcdef'
  ).split(' '));
  const COMMON_WORDS = ['password', 'welcome', 'admin', 'login', 'letmein', 'qwerty', 'monkey', 'dragon', 'master', 'sunshine', 'football', 'baseball', 'iloveyou', 'secret', 'summer', 'winter'];
  const LEET = { '@': 'a', '0': 'o', '4': 'a', '3': 'e', '1': 'l', '5': 's', '$': 's', '7': 't', '!': 'i' };
  const LABELS = ['Very weak', 'Weak', 'Fair', 'Strong', 'Excellent'];
  const KEYBOARD = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', '1234567890'];

  function scoreFor(bits) {
    return bits < 28 ? 0 : bits < 40 ? 1 : bits < 60 ? 2 : bits < 80 ? 3 : 4;
  }

  function estimate(pw) {
    pw = String(pw || '');
    if (!pw) return { bits: 0, score: 0, label: 'Empty', hints: [] };
    const hints = [];
    const lower = pw.toLowerCase();
    const norm = lower.replace(/[@04315$7!]/g, (c) => LEET[c]);

    if (COMMON.has(lower) || COMMON.has(norm)) {
      return { bits: 6, score: 0, label: LABELS[0], hints: ['This is one of the most commonly used passwords.'] };
    }

    // Passphrase made of dictionary words (using the built-in list)
    const tokens = pw.split(/[^A-Za-z]+/).filter(Boolean);
    const words = VL.generator ? VL.generator.WORD_SET : null;
    let bits;
    if (words && tokens.length >= 3 && tokens.every((t) => words.has(t.toLowerCase()))) {
      bits = tokens.length * Math.log2(words.size) + (pw.match(/\d/g) || []).length * 3.3;
    } else {
      let pool = 0;
      if (/[a-z]/.test(pw)) pool += 26;
      if (/[A-Z]/.test(pw)) pool += 26;
      if (/\d/.test(pw)) pool += 10;
      if (/[^A-Za-z0-9]/.test(pw)) pool += 33;
      const unique = new Set(pw).size;
      let eff = unique + (pw.length - unique) * 0.25;
      let seq = 0;
      for (let i = 2; i < lower.length; i++) {
        const a = lower.charCodeAt(i - 2), b = lower.charCodeAt(i - 1), c = lower.charCodeAt(i);
        if (b - a === c - b && Math.abs(b - a) <= 1) seq++;
      }
      eff -= seq * 0.8;
      for (const row of KEYBOARD) {
        for (let i = 0; i + 4 <= row.length; i++) {
          const frag = row.slice(i, i + 4);
          if (norm.includes(frag) || norm.includes(frag.split('').reverse().join(''))) { eff -= 3; break; }
        }
      }
      eff = Math.max(1, eff);
      bits = eff * Math.log2(pool || 26);
      if (COMMON_WORDS.some((w) => norm.includes(w))) { bits -= 12; hints.push('Contains a very common word.'); }
      if (/(19|20)\d\d$/.test(pw)) bits -= 5;
      if (seq >= 2) hints.push('Avoid sequences like “abc” or “123”.');
      if (unique < pw.length * 0.6) hints.push('Too many repeated characters.');
    }
    bits = Math.max(0, bits);
    if (pw.length < 12) hints.push('Use at least 12 characters.');
    const score = scoreFor(bits);
    return { bits, score, label: LABELS[score], hints };
  }

  VL.strength = { estimate, LABELS };
})(globalThis);
