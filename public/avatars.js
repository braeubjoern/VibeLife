// The 300 player avatars: 200 animals with a thing ("Umbrella Parrot" / "Papagei unter Regenschirm")
// and 100 animals in a fantasy class ("Necromancer Cow" / "Nekromanten-Kuh"), drawn by lot from the
// name lists. Each is also a player name, so a suggested name comes with its own avatar. Each one also
// has a hurt picture (bandage, black eye, dizzy stars) for players below 30 % of their starting life. Every animal and every thing is drawn once; a thing is put where
// the animal uses it (eaten, played, worn, ridden, swept with …), and the thing also sets the mood
// of the face (sly, smug, grumpy, wary, sleepy).
// Each avatar renders in two styles: painted (colour, ink lines, hatching and a gold rim light in
// front of a dark jewel-toned background, like the app) and 'sketch' (pencil lines, blue
// construction lines) for design sketches.
// Shared by the server (ids) and all pages (SVG). viewBox 0 0 100 100, head centred near 42/48.
(() => {
  // ---------- shape helpers: [tag, attributes, role]
  // Roles: any palette key (main, light, dark, accent, x1, …), plus white, eye, nose, blush, glow,
  // line (ink stroke only), thick (outlined coloured stroke) and hole (background colour).
  const P = (d, r = 'main') => ['path', { d }, r];
  const C = (cx, cy, rr, r = 'main') => ['circle', { cx, cy, r: rr }, r];
  const E = (cx, cy, rx, ry, r = 'main') => ['ellipse', { cx, cy, rx, ry }, r];
  const L = (d) => ['path', { d }, 'line'];
  const T = (d, r = 'main') => ['path', { d }, `thick:${r}`];
  const G = (transform, children) => ['g', { transform }, children];
  // Mirror an absolute path (M L Q C Z only) around the face's centre line x = 42.
  const mir = (d) => {
    let i = 0;
    return d.replace(/([A-Za-z])|(-?\d*\.?\d+)/g, (m, c, n) => {
      if (c) { i = 0; return c; }
      return i++ % 2 === 0 ? String(+(84 - Number(n)).toFixed(2)) : n;
    });
  };
  const PP = (d, r) => [P(d, r), P(mir(d), r)];
  const CC = (x, y, rr, r) => [C(x, y, rr, r), C(84 - x, y, rr, r)];
  const EE = (x, y, rx, ry, r) => [E(x, y, rx, ry, r), E(84 - x, y, rx, ry, r)];
  const eyes = (y = 46, dx = 8, r = 2.9) => [C(42 - dx, y, r, 'eye'), C(42 + dx, y, r, 'eye')];
  const bigEyes = (y, dx, r = 4.2) => [C(42 - dx, y, r, 'white'), C(42 + dx, y, r, 'white'),
    C(42 - dx + 0.5, y + 0.4, r * 0.55, 'eye'), C(42 + dx - 0.5, y + 0.4, r * 0.55, 'eye')];
  const blush = (y = 55, dx = 15) => [E(42 - dx, y, 3, 2, 'blush'), E(42 + dx, y, 3, 2, 'blush')];
  const smile = (y = 61, w = 4) => ['path', { d: `M${42 - w} ${y} Q42 ${y + 3} ${42 + w} ${y}` }, 'smile'];
  const BODY = (r = 'main') => P('M12 100 Q14 76 42 71 Q70 76 72 100 Z', r);
  const NECKBODY = (r = 'main') => P('M12 100 Q14 80 31 76 L33 60 L51 60 L53 76 Q70 80 72 100 Z', r);
  const whiskers = L('M30 57 L20 55 M30 60 L20 61 M54 57 L64 55 M54 60 L64 61');
  const star = (cx, cy, R, r, n = 5, rot = -90) => {
    let d = '';
    for (let k = 0; k < n * 2; k++) {
      const a = ((rot + (k * 180) / n) * Math.PI) / 180;
      const rr = k % 2 ? r : R;
      d += `${k ? 'L' : 'M'}${(cx + rr * Math.cos(a)).toFixed(1)} ${(cy + rr * Math.sin(a)).toFixed(1)} `;
    }
    return d + 'Z';
  };
  // A bar of width w from (x1,y1) to (x2,y2), for handles and sticks.
  const bar = (x1, y1, x2, y2, w, r = 'main') => {
    const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy) || 1;
    const nx = (-dy / l) * (w / 2), ny = (dx / l) * (w / 2);
    const f = (v) => v.toFixed(1);
    return P(`M${f(x1 + nx)} ${f(y1 + ny)} L${f(x2 + nx)} ${f(y2 + ny)} L${f(x2 - nx)} ${f(y2 - ny)} L${f(x1 - nx)} ${f(y1 - ny)} Z`, r);
  };

  // Paws, by type, at x/y (the animal's palette; role from the animal's pawRole).
  const PAWS = {
    paw: (x, y, r) => [E(x, y, 6.5, 5.5, r)],
    claws: (x, y, r) => [E(x, y, 6.5, 5.5, r), L(`M${x - 3} ${y - 5} l-1 -4 M${x} ${y - 5.5} l0 -4 M${x + 3} ${y - 5} l1 -4`)],
    hoof: (x, y, r) => [E(x, y, 6, 5.5, r), P(`M${x - 5} ${y + 2} Q${x} ${y + 6} ${x + 5} ${y + 2} L${x + 5} ${y + 4} Q${x} ${y + 8} ${x - 5} ${y + 4} Z`, 'dark')],
    wing: (x, y, r) => [P(`M${x - 10} ${y + 5} Q${x - 6} ${y - 8} ${x + 5} ${y - 6} Q${x + 7} ${y} ${x + 3} ${y + 5} L${x} ${y + 3} L${x - 2} ${y + 7} L${x - 5} ${y + 5} Z`, r)],
    fin: (x, y, r) => [P(`M${x - 8} ${y + 6} Q${x - 6} ${y - 6} ${x + 6} ${y - 6} Q${x + 6} ${y + 2} ${x - 8} ${y + 6} Z`, r)],
    claw: (x, y, r) => [P(`M${x - 6} ${y + 6} Q${x - 9} ${y - 4} ${x - 2} ${y - 8} L${x + 1} ${y - 2} L${x + 7} ${y - 7} Q${x + 9} ${y + 4} ${x - 6} ${y + 6} Z`, r)],
    bug: (x, y) => [C(x, y, 4.2, 'dark')],
    tentacle: (x, y, r) => [P(`M${x - 6} ${y + 10} Q${x - 8} ${y - 4} ${x + 2} ${y - 6} Q${x + 8} ${y - 6} ${x + 6} ${y} Q${x + 2} ${y - 1} ${x + 1} ${y + 2} Q${x} ${y + 6} ${x + 2} ${y + 10} Z`, r), C(x - 2, y + 3, 1.2, 'light')],
  };

  // ---------- animals
  // head: [cx, cy, rx, ry] (shine and construction circle), top: where a hat sits, neck: where a
  // scarf sits, mouth: where something is held in the mouth, paw: paw type (PAWS).
  const ANIMALS = [
    { id: 'aardvark', pal: { main: '#c4a294', light: '#ecd9cf', dark: '#8d6e62', accent: '#e8a0a0' },
      head: [44, 46, 18, 17], mouth: [22, 58],
      shapes: [BODY(), ...PP('M32 34 Q24 12 31 8 Q39 14 37 32 Z'), ...PP('M32 30 Q27 15 31 12 Q35 17 35 29 Z', 'accent'),
        E(44, 46, 18, 17), P('M32 49 Q14 46 6 51 Q3 57 9 60 Q22 62 33 58 Z'), E(6.5, 55.5, 2.4, 3.4, 'nose'),
        C(39, 43, 2.8, 'eye'), C(52, 43, 2.8, 'eye'), E(52, 53, 3, 2, 'blush'), L('M28 52 Q24 54 20 53')] },
    { id: 'anteater', pal: { main: '#8a7b6e', light: '#e7ddd2', dark: '#3b3230' },
      head: [46, 46, 17, 15], top: [46, 31], mouth: [8, 58],
      shapes: [BODY(), P('M16 80 Q42 70 68 80 L64 87 Q42 78 20 87 Z', 'dark'), L('M20 87 Q42 78 64 87'),
        C(35, 34, 4.5), C(57, 34, 4.5), E(46, 46, 17, 15), P('M33 43 Q15 45 4 55 Q3 60 8 59 Q20 55 34 54 Z'),
        E(5, 57, 2, 2, 'nose'), C(44, 43, 2.5, 'eye'), C(55, 43, 2.5, 'eye'), E(56, 52, 3, 2, 'blush')] },
    { id: 'armadillo', pal: { main: '#b89a7e', light: '#ecd8c4', dark: '#8a6e57', accent: '#f0a3ae' },
      head: [42, 46, 16, 18], top: [42, 27], mouth: [42, 64], neck: 68,
      shapes: [P('M8 100 Q6 70 42 66 Q78 70 76 100 Z'), L('M18 76 Q22 88 20 100 M30 70 Q32 85 31 100 M42 68 L42 100 M54 70 Q52 85 53 100 M66 76 Q62 88 64 100'),
        ...PP('M30 34 Q23 18 29 15 Q36 19 35 31 Z', 'light'), ...PP('M30 31 Q26 21 29 19 Q33 22 33 30 Z', 'accent'),
        P('M26 40 Q28 28 42 28 Q56 28 58 40 Q58 54 46 67 L38 67 Q26 54 26 40 Z', 'light'),
        P('M28 37 Q42 24 56 37 Q42 33 28 37 Z'), ...eyes(45, 7, 2.6), E(42, 63, 3.5, 2.5, 'nose'), ...blush(53, 11)] },
    { id: 'axolotl', pal: { main: '#f5b3c6', light: '#fde3ea', dark: '#d9839c', accent: '#e2557a' },
      head: [42, 50, 22, 17], top: [42, 33], neck: 67, mouth: [42, 58],
      shapes: [BODY(), P('M22 40 Q9 33 5 24 Q15 28 23 36 Z', 'accent'), P('M20 49 Q6 47 1 39 Q11 41 21 46 Z', 'accent'), P('M22 58 Q9 60 3 54 Q12 53 22 55 Z', 'accent'),
        P('M62 40 Q75 33 79 24 Q69 28 61 36 Z', 'accent'), P('M64 49 Q78 47 83 39 Q73 41 63 46 Z', 'accent'), P('M62 58 Q75 60 81 54 Q72 53 62 55 Z', 'accent'),
        E(42, 50, 22, 17), C(32, 48, 2.9, 'eye'), C(52, 48, 2.9, 'eye'), L('M34 56 Q42 62 50 56'), E(27, 55, 3, 2, 'blush'), E(57, 55, 3, 2, 'blush')] },
    { id: 'badger', pal: { main: '#8f8f94', light: '#f4f1ea', dark: '#2f2b2b', accent: '#2f2b2b' },
      head: [42, 48, 21, 22], top: [42, 27], neck: 70, mouth: [42, 65],
      shapes: [BODY(), C(23, 33, 5, 'dark'), C(61, 33, 5, 'dark'), E(42, 48, 21, 22, 'light'),
        P('M27 29 Q30 46 37 64 L30 63 Q21 46 22 34 Z', 'dark'), P('M57 29 Q54 46 47 64 L54 63 Q63 46 62 34 Z', 'dark'),
        C(31.5, 46, 3.2, 'white'), C(52.5, 46, 3.2, 'white'), C(31.5, 46, 1.7, 'eye'), C(52.5, 46, 1.7, 'eye'), E(42, 62, 4.5, 3.2, 'nose')] },
    { id: 'bat', pal: { main: '#6b5a7a', light: '#cdb8e0', dark: '#3e3250', accent: '#f0a3ae' }, paw: 'wing', pawRole: 'dark',
      head: [42, 48, 20, 18], top: [42, 31],
      shapes: [...PP('M28 78 Q10 66 1 74 Q6 80 4 87 Q12 82 14 91 Q20 85 26 93 Z', 'dark'), BODY(), ...PP('M26 39 L17 10 L38 29 Z'), ...PP('M26 34 L21 17 L34 29 Z', 'accent'),
        E(42, 48, 20, 18), E(42, 56, 9, 6, 'light'), ...eyes(45, 8, 3.2), P('M40 53 L44 53 L42 55.5 Z', 'nose'),
        L('M37 59 Q42 62 47 59'), P('M38.5 59.6 L39.8 63 L41 60.4 Z', 'white'), P('M45.5 59.6 L44.2 63 L43 60.4 Z', 'white'), ...blush(55, 13)] },
    { id: 'bear', pal: { main: '#8d5c36', light: '#dcb98f', dark: '#5e3c22', accent: '#c98d63' },
      head: [42, 48, 22, 21], top: [42, 28], neck: 69,
      shapes: [BODY(), C(24, 30, 7), C(60, 30, 7), C(24, 30, 3.5, 'accent'), C(60, 30, 3.5, 'accent'), E(42, 48, 22, 21),
        E(42, 58, 10, 7.5, 'light'), C(34, 44, 2.9, 'eye'), C(50, 44, 2.9, 'eye'), E(42, 54.5, 4.5, 3, 'nose'), L('M38 61 Q42 64 46 61')] },
    { id: 'beetle', pal: { main: '#4a6e8a', light: '#9cc3d9', dark: '#2c3e50', accent: '#6fd0a0' }, paw: 'bug',
      head: [42, 50, 15, 13], top: [42, 37], neck: 64, mouth: [42, 57],
      shapes: [L('M18 76 L8 72 M16 88 L6 90 M66 76 L76 72'), E(42, 82, 27, 22), L('M42 62 L42 100'), E(30, 74, 6, 3.5, 'light'), E(54, 74, 6, 3.5, 'light'),
        L('M36 39 Q30 26 24 24 M48 39 Q54 26 60 24'), C(24, 24, 2.5, 'dark'), C(60, 24, 2.5, 'dark'),
        E(42, 50, 15, 13, 'dark'), ...bigEyes(48, 6, 4), P('M38 55 Q42 58 46 55', 'accent')] },
    { id: 'bison', pal: { main: '#6b4a32', light: '#a07850', dark: '#3b2818', accent: '#efe6d6' },
      head: [42, 52, 16, 17], top: [42, 30], mouth: [42, 65], neck: 72,
      shapes: [BODY('dark'), P('M14 64 Q10 40 26 30 Q42 20 58 30 Q74 40 70 64 Q56 72 42 70 Q28 72 14 64 Z', 'dark'),
        ...PP('M25 38 Q12 36 13 23 Q18 31 27 32 Z', 'accent'), E(42, 52, 16, 17),
        P('M28 40 Q31 30 37 35 Q42 28 47 35 Q53 30 56 40 Q42 45 28 40 Z', 'dark'), E(42, 63, 10, 6.5, 'light'),
        C(38, 63, 1.5, 'nose'), C(46, 63, 1.5, 'nose'), ...eyes(50, 7, 2.6), P('M37 68 Q42 80 47 68 Z', 'dark')] },
    { id: 'bumblebee', pal: { main: '#f5c542', light: '#fff1b0', dark: '#2d2a26', accent: '#dcefff' }, paw: 'bug',
      head: [42, 52, 22, 18], top: [42, 36], neck: 70, mouth: [42, 60],
      shapes: [...PP('M28 46 Q12 22 24 16 Q36 20 36 42 Z', 'accent'), E(42, 66, 28, 30),
        P('M15 70 Q42 78 69 70 L67 79 Q42 87 17 79 Z', 'dark'), P('M22 90 Q42 96 62 90 L55 98 Q42 101 29 98 Z', 'dark'),
        L('M36 38 Q32 26 27 23 M48 38 Q52 26 57 23'), C(27, 23, 2.6, 'dark'), C(57, 23, 2.6, 'dark'), ...eyes(51, 8, 3.2), smile(58), ...blush(57, 16)] },
    { id: 'chameleon', pal: { main: '#7cc46a', light: '#d6f0a8', dark: '#4e8f42', accent: '#f08a5a' },
      head: [43, 45, 22, 18], top: [44, 26], neck: 66, mouth: [44, 58],
      shapes: [T('M16 98 Q2 92 5 82 Q9 74 15 80 Q17 86 11 86', 'main'), BODY(), P('M22 84 Q42 76 62 84', 'accent'), L('M22 84 Q42 76 62 84'),
        P('M20 54 Q18 30 42 26 Q60 26 66 44 Q66 60 50 64 L30 64 Q20 62 20 54 Z'), P('M26 34 Q34 12 52 22 Q40 22 34 34 Z', 'dark'),
        P('M24 52 Q42 46 62 52', 'accent'), L('M24 52 Q42 46 62 52'),
        C(52, 43, 8.5, 'light'), C(53, 43, 3.2, 'eye'), C(31, 44, 5.5, 'light'), C(31.5, 44, 2.2, 'eye'), L('M28 57 Q44 61 60 55')] },
    { id: 'chicken', pal: { main: '#fbf7ef', light: '#fffdf8', dark: '#d9cdb8', accent: '#e04a3a', x1: '#f2b330' }, paw: 'wing',
      head: [42, 48, 19, 20], top: [42, 28], mouth: [42, 57],
      shapes: [BODY(), P('M33 31 Q33 19 39 24 Q41 15 45 23 Q50 17 51 30 Z', 'accent'), E(42, 48, 19, 20),
        P('M37 52 L47 52 L42 59 Z', 'x1'), E(42, 62.5, 3, 4, 'accent'), ...eyes(45, 7, 2.7), ...blush(53, 12)] },
    { id: 'chinchilla', pal: { main: '#a9a6ad', light: '#e9e6ec', dark: '#77737c', accent: '#f0b5c0' },
      head: [42, 50, 21, 19], top: [42, 32],
      shapes: [BODY(), ...CC(22, 28, 11.5), ...CC(22, 28, 7, 'accent'), E(42, 50, 21, 19), E(42, 58, 8, 6, 'light'),
        P('M40 55 L44 55 L42 57.5 Z', 'accent'), C(34, 48, 3.4, 'eye'), C(50, 48, 3.4, 'eye'), whiskers, ...blush(56, 14)] },
    { id: 'cow', pal: { main: '#fbf8f2', light: '#f6c9c4', dark: '#2f2b2b', accent: '#e8d9a8' }, paw: 'hoof',
      head: [42, 46, 19, 19], top: [42, 27], neck: 70, mouth: [42, 66],
      shapes: [BODY(), P('M18 86 Q24 78 32 84 Q30 94 20 94 Z', 'dark'), P('M52 82 Q62 78 66 88 Q58 92 54 88 Z', 'dark'),
        ...PP('M27 32 Q18 28 18 19 Q24 26 31 28 Z', 'accent'), ...PP('M23 42 Q10 38 12 33 Q20 33 27 37 Z'),
        E(42, 46, 19, 19), P('M46 29 Q57 30 59 40 Q52 44 46 38 Z', 'dark'), E(42, 60, 13, 8.5, 'light'), ...CC(37, 60, 1.9, 'nose'), ...eyes(45, 8, 2.8)] },
    { id: 'crab', pal: { main: '#e5533d', light: '#f59a7a', dark: '#a8321f' }, paw: 'claw',
      head: [42, 72, 28, 18], top: [42, 31], neck: 84, mouth: [42, 76],
      shapes: [L('M16 76 L4 70 M15 84 L3 86 M18 90 L8 96 M68 76 L80 70 M69 84 L81 86'), P('M18 62 Q6 54 6 44 Q14 50 22 48 L16 40 Q28 42 26 58 Z'),
        L('M34 58 L31 44 M50 58 L53 44'), E(42, 72, 28, 18), E(42, 80, 18, 7, 'light'),
        C(31, 41, 4.3, 'white'), C(53, 41, 4.3, 'white'), C(31.5, 41.5, 2.2, 'eye'), C(52.5, 41.5, 2.2, 'eye'), smile(72, 6), ...blush(70, 15)] },
    { id: 'crocodile', bodyEnd: 3, pal: { main: '#5f9a4f', light: '#cfe3a0', dark: '#3f6e36' },
      head: [42, 50, 24, 20], top: [42, 26], mouth: [42, 64],
      shapes: [BODY(), P('M32 76 L36 70 L40 76 L44 70 L48 76 L52 70 L56 76', 'dark'), L('M32 76 L36 70 L40 76 L44 70 L48 76 L52 70 L56 76'),
        ...CC(31, 32, 7.5), P('M18 46 Q18 32 42 32 Q66 32 66 46 L66 58 Q66 70 42 70 Q18 70 18 58 Z'), P('M22 60 Q42 72 62 60 Q62 66 42 70 Q22 66 22 60 Z', 'light'),
        ...CC(31, 32, 4.5, 'white'), E(31, 32, 1.3, 3.2, 'eye'), E(53, 32, 1.3, 3.2, 'eye'), ...CC(38, 46, 1.6, 'nose'),
        L('M21 59 Q42 69 63 59'), P('M27 62 L29 66 L31 63 Z', 'white'), P('M53 63 L55 66 L57 62 Z', 'white'), P('M40 65 L42 68.5 L44 65 Z', 'white')] },
    { id: 'crow', pal: { main: '#3a3f4a', light: '#6d7585', dark: '#23262d', accent: '#59606b' }, paw: 'wing',
      head: [42, 48, 20, 20], top: [42, 28], mouth: [42, 60],
      shapes: [BODY(), P('M36 29 Q34 18 41 21 Q45 15 47 28 Z'), E(42, 48, 20, 20), E(42, 84, 14, 12, 'light'),
        ...bigEyes(44, 8, 4.4), P('M35 52 L49 52 L42 64 Z', 'accent'), L('M37 55 L47 55'), L('M28 37 L37 40 M56 37 L47 40')] },
    { id: 'dolphin', pal: { main: '#7ba9cf', light: '#e2f0f9', dark: '#4f7ea6' }, paw: 'fin',
      head: [42, 48, 22, 20], top: [42, 27], mouth: [42, 64],
      shapes: [P('M30 32 Q40 12 54 26 Q46 26 44 34 Z', 'dark'), BODY(), P('M28 100 Q30 82 42 78 Q54 82 56 100 Z', 'light'),
        E(42, 48, 22, 20), E(42, 61, 10, 6.5, 'light'), L('M33 61 Q42 66 51 61'), ...eyes(46, 10, 2.9), C(42, 32, 1.4, 'eye'), ...blush(55, 16)] },
    { id: 'donkey', pal: { main: '#9a9590', light: '#efe9e2', dark: '#5c5753', accent: '#3b3632' }, paw: 'hoof',
      head: [42, 48, 17, 21], top: [42, 27], neck: 70, mouth: [42, 66],
      shapes: [BODY(), ...PP('M30 33 Q19 8 27 5 Q36 11 36 30 Z'), ...PP('M30 29 Q23 12 27 9 Q33 14 33 27 Z', 'dark'),
        P('M35 30 Q42 16 49 30 Q42 26 35 30 Z', 'accent'), E(42, 48, 17, 21), E(42, 61, 12, 8.5, 'light'),
        L('M37 59 l2 1 M47 59 l-2 1 M38 64 Q42 66 46 64'), ...eyes(45, 7, 2.8)] },
    { id: 'duck', pal: { main: '#f4d35e', light: '#fff4bf', dark: '#c9a43a', accent: '#f08a24' }, paw: 'wing',
      head: [42, 46, 20, 20], top: [42, 27], neck: 67, mouth: [42, 60],
      shapes: [BODY(), P('M40 27 Q41 17 47 20 Q44 23 45 28'), E(42, 46, 20, 20), C(35, 42, 2.9, 'eye'), C(49, 42, 2.9, 'eye'),
        P('M29 54 Q42 47 55 54 Q55 62 42 63 Q29 62 29 54 Z', 'accent'), L('M31 55 Q42 58 53 55'), E(28, 47, 3, 2, 'blush'), E(56, 47, 3, 2, 'blush')] },
    { id: 'flamingo', pal: { main: '#f4a0b5', light: '#fcd3dd', dark: '#d96e8a', accent: '#2b2420', x1: '#fbfbf8' }, paw: 'wing',
      head: [42, 43, 14, 13], top: [42, 30], neck: 62, mouth: [46, 58],
      shapes: [P('M10 100 Q14 78 42 76 Q70 78 74 100 Z'), P('M20 90 Q34 80 52 86', 'dark'), L('M20 90 Q34 80 52 86'),
        P('M37 80 Q29 66 36 54 L47 54 Q41 66 48 80 Z'), E(42, 43, 14, 13), C(36, 31, 4, 'light'),
        P('M40 49 Q49 50 51 57 Q51 64 47 64 Q45 58 40 55 Z', 'x1'), P('M49 59 Q51 62 47 64 Q46.5 61 48 59 Z', 'accent'), ...eyes(41, 6, 2.5), ...blush(47, 10)] },
    { id: 'gecko', pal: { main: '#9bd36a', light: '#e3f5b8', dark: '#5f9a3e', accent: '#f3a14a' },
      head: [42, 48, 24, 18], top: [42, 31], mouth: [42, 60],
      shapes: [BODY(), ...CC(26, 86, 3, 'accent'), C(50, 92, 2.5, 'accent'), E(42, 48, 24, 18), ...CC(27, 41, 8.5, 'light'),
        E(27, 41, 2, 5.5, 'eye'), E(57, 41, 2, 5.5, 'eye'), L('M23 55 Q42 66 61 55'), C(42, 35, 2.4, 'accent'), C(36, 32, 1.6, 'accent'), C(49, 32, 1.8, 'accent'), ...blush(58, 16)] },
    { id: 'giraffe', pal: { main: '#f2c35a', light: '#fbe6b0', dark: '#b5762e', accent: '#8a5a2e' }, paw: 'hoof',
      head: [42, 46, 16, 18], top: [42, 26], neck: 74, mouth: [42, 63],
      shapes: [NECKBODY(), P('M36 64 Q40 62 41 68 Q36 70 35 67 Z', 'dark'), P('M45 72 Q50 70 50 76 Q46 78 44 75 Z', 'dark'), P('M22 88 Q28 84 32 90 Q26 94 22 92 Z', 'dark'), P('M54 86 Q60 84 62 90 Q56 92 54 90 Z', 'dark'),
        L('M35 31 L33 17 M49 31 L51 17'), C(33, 15, 3.2, 'accent'), C(51, 15, 3.2, 'accent'), ...PP('M25 37 Q12 33 14 28 Q22 28 29 33 Z'),
        E(42, 46, 16, 18), E(42, 58, 12, 9, 'light'), ...CC(38, 57, 1.5, 'nose'), ...eyes(44, 7, 2.8), L('M32 41 l-1 -2 M52 41 l1 -2'), P('M46 34 Q52 32 53 38 Q49 40 46 37 Z', 'dark')] },
    { id: 'goldfish', pal: { main: '#f59a3c', light: '#ffd08a', dark: '#d06a1a' }, paw: 'fin',
      head: [42, 58, 30, 26], top: [42, 33], neck: 84, mouth: [42, 71],
      shapes: [P('M33 34 Q42 20 53 34 Z', 'dark'), P('M20 90 Q12 98 6 100 L30 100 Q26 96 28 90 Z', 'dark'), P('M64 90 Q72 98 78 100 L54 100 Q58 96 56 90 Z', 'dark'),
        E(42, 60, 30, 27), E(42, 72, 18, 12, 'light'), L('M30 82 Q34 86 38 82 M46 82 Q50 86 54 82 M38 88 Q42 92 46 88'),
        ...bigEyes(54, 10, 5), E(42, 70, 4, 3, 'dark'), ...blush(64, 19)] },
    { id: 'goose', pal: { main: '#fbfbf8', light: '#fffdf8', dark: '#cfcac0', accent: '#f08a24' }, paw: 'wing', pawRole: 'dark',
      head: [42, 44, 14, 14], top: [42, 31], neck: 64, mouth: [42, 57],
      shapes: [P('M10 100 Q12 80 42 78 Q72 80 74 100 Z'), P('M22 92 Q36 82 56 88', 'dark'), L('M22 92 Q36 82 56 88'),
        P('M36 82 L36 54 L48 54 L48 82 Z'), E(42, 44, 14, 14), P('M35 50 Q42 46 49 50 L47 58 Q42 61 37 58 Z', 'accent'), L('M37 54 L47 54'), ...eyes(42, 6, 2.6), ...blush(49, 11)] },
    { id: 'hedgehog', pal: { main: '#a0805f', light: '#f3dfc3', dark: '#6b4b36', accent: '#e9a3a0' },
      head: [42, 52, 18, 16], top: [42, 22], neck: 68, mouth: [42, 64],
      shapes: [BODY(), P('M16 54 L10 42 L20 38 L16 26 L28 26 L28 14 L40 21 L46 9 L52 21 L64 14 L63 27 L74 28 L67 39 L74 48 L68 56 Z', 'dark'),
        E(42, 52, 18, 16, 'light'), C(35, 49, 2.8, 'eye'), C(49, 49, 2.8, 'eye'), C(42, 58, 3.2, 'nose'),
        L('M38 63 Q42 66 46 63'), E(31, 57, 3, 2, 'blush'), E(53, 57, 3, 2, 'blush')] },
    { id: 'hippo', pal: { main: '#9c8fb0', light: '#d9cde8', dark: '#6b5f80', accent: '#f0a3ae' },
      head: [42, 50, 22, 22], top: [42, 28], neck: 76, mouth: [42, 69],
      shapes: [BODY(), ...CC(25, 31, 4.5), ...CC(25, 31, 2, 'accent'), E(42, 44, 20, 17), ...CC(32, 34, 6), E(42, 62, 23, 13),
        ...CC(32, 34, 2.7, 'eye'), E(33, 58, 2, 3, 'nose'), E(51, 58, 2, 3, 'nose'), L('M28 66 Q42 72 56 66'),
        P('M33 67 L36 67 L36 70.5 L33 69.6 Z', 'white'), P('M51 67 L48 67 L48 70.5 L51 69.6 Z', 'white'), ...blush(62, 19)] },
    { id: 'hummingbird', pal: { main: '#4fb38a', light: '#b9ecd4', dark: '#2e7a5a', accent: '#e2557a' }, paw: 'wing',
      head: [42, 52, 17, 17], top: [42, 36], neck: 70, mouth: [24, 56],
      shapes: [...PP('M26 72 Q4 56 6 46 Q18 50 31 66 Z', 'light'), P('M18 100 Q20 80 42 76 Q64 80 66 100 Z'), E(42, 52, 17, 17),
        P('M30 60 Q42 74 54 60 Q42 65 30 60 Z', 'accent'), P('M27 53 L3 57 L27 57 Z', 'dark'), ...eyes(49, 6, 2.8), ...blush(57, 11)] },
    { id: 'jellyfish', pal: { main: '#c9a3e8', light: '#ecdcfa', dark: '#9a6fc9', accent: '#f5b3d0' }, paw: 'tentacle',
      head: [42, 40, 28, 20], top: [42, 22], neck: 56, mouth: [42, 51],
      shapes: [T('M22 56 Q16 70 22 82 Q28 92 22 100', 'accent'), T('M34 58 Q30 72 36 84 Q40 94 36 100', 'light'), T('M50 58 Q54 72 48 84 Q44 94 48 100', 'light'), T('M62 56 Q68 70 62 82 Q56 92 60 100', 'accent'),
        P('M14 56 Q14 20 42 20 Q70 20 70 56 Q63 52 56 57 Q49 52 42 57 Q35 52 28 57 Q21 52 14 56 Z'), P('M20 32 Q26 26 32 28', 'light'), L('M20 32 Q26 26 32 28'),
        ...eyes(42, 9, 3.1), smile(48), ...blush(46, 16)] },
    { id: 'kangaroo', pal: { main: '#c48a5a', light: '#efd2b0', dark: '#8a5a34', accent: '#f0a3ae' },
      head: [42, 48, 18, 19], top: [42, 29], mouth: [42, 62],
      shapes: [BODY(), P('M28 88 Q42 100 56 88 L56 100 L28 100 Z', 'light'), C(42, 88, 5.5), ...CC(38, 82, 2), C(40, 87.5, 1, 'eye'), C(44, 87.5, 1, 'eye'),
        L('M28 88 Q42 100 56 88'), ...PP('M31 33 Q24 9 30 5 Q39 11 37 31 Z'), ...PP('M31 29 Q27 13 30 10 Q35 14 35 28 Z', 'accent'),
        E(42, 48, 18, 19), E(42, 58, 10, 8, 'light'), E(42, 55, 3.5, 2.5, 'nose'), L('M39 61 Q42 63 45 61'), ...eyes(45, 7, 2.8)] },
    { id: 'koala', pal: { main: '#9ca2a9', light: '#ebe7e0', dark: '#6b7178', accent: '#e9a3a0' },
      head: [42, 50, 20, 18], top: [42, 33], neck: 69, mouth: [42, 65],
      shapes: [BODY(), C(20, 37, 11), C(64, 37, 11), C(20, 37, 6, 'light'), C(64, 37, 6, 'light'), E(42, 50, 20, 18),
        C(33, 48, 2.7, 'eye'), C(51, 48, 2.7, 'eye'), E(42, 55, 5, 7, 'nose'), L('M38 64 Q42 66 46 64')] },
    { id: 'ladybug', bodyEnd: 9, pal: { main: '#e0453a', light: '#f78f80', dark: '#2b2622' }, paw: 'bug',
      head: [42, 50, 16, 13], top: [42, 37], neck: 64, mouth: [42, 57],
      shapes: [L('M17 76 L7 72 M15 88 L5 90 M67 76 L77 72'), E(42, 82, 28, 22), L('M42 61 L42 100'), ...CC(30, 74, 4.5, 'dark'), ...CC(26, 88, 3.5, 'dark'), ...CC(36, 94, 2.5, 'dark'),
        L('M36 39 Q30 27 24 25 M48 39 Q54 27 60 25'), C(24, 25, 2.5, 'dark'), C(60, 25, 2.5, 'dark'), E(42, 50, 16, 13, 'dark'), ...bigEyes(48, 6, 4), P('M38 55 Q42 58 46 55', 'light')] },
    { id: 'lemur', pal: { main: '#9a9aa2', light: '#f4f2ee', dark: '#2f2d32', accent: '#f2b33a' },
      head: [42, 48, 21, 19], top: [42, 30], mouth: [42, 63],
      shapes: [P('M14 100 Q0 80 6 58 Q10 44 20 46 Q12 60 15 80 Q17 92 23 100 Z', 'light'), L('M3 66 L13 66 M2 76 L14 76 M5 86 L16 86 M9 56 L16 58'),
        BODY(), ...PP('M24 35 L19 21 L33 30 Z'), E(42, 48, 21, 19, 'light'),
        P('M24 44 Q30 36 38 46 L46 46 Q54 36 60 44 Q58 56 50 53 L42 62 L34 53 Q26 56 24 44 Z', 'dark'),
        ...CC(33, 46, 4.6, 'accent'), ...CC(33, 46, 2.3, 'eye'), E(42, 59, 3, 2, 'nose')] },
    { id: 'llama', pal: { main: '#efe0c4', light: '#fffaf0', dark: '#c8b28d', accent: '#e47a8a' },
      head: [42, 46, 15, 22], top: [42, 24], neck: 74, mouth: [42, 63],
      shapes: [P('M12 100 Q14 80 31 76 L33 60 L51 60 L53 76 Q70 80 72 100 Z'), P('M28 27 L23 8 L35 21 Z'), P('M56 27 L61 8 L49 21 Z'),
        E(42, 46, 15, 22), P('M29 31 Q32 22 41 26 Q48 19 55 28 Q53 35 42 33 Q34 37 29 31 Z', 'light'),
        E(42, 58, 9, 8, 'light'), L('M39 57 l1 1.5 M45 57 l-1 1.5 M39 62 Q42 64 45 62'), C(35, 44, 2.7, 'eye'), C(49, 44, 2.7, 'eye'),
        P('M14 92 L70 92 L71 98 L13 98 Z', 'accent')] },
    { id: 'lynx', pal: { main: '#c9a57a', light: '#f3e6d2', dark: '#3a2e26', accent: '#f0a3ae' },
      head: [42, 48, 22, 20], top: [42, 30], mouth: [42, 63],
      shapes: [BODY(), ...PP('M24 35 L22 14 L37 28 Z'), ...PP('M26 31 L25 20 L33 28 Z', 'dark'), L('M22 14 L19 3 M62 14 L65 3'),
        ...PP('M23 50 L11 62 L20 62 L16 71 L30 64 Z', 'light'), E(42, 48, 22, 20), E(42, 58, 10, 7, 'light'),
        C(30, 38, 1.3, 'dark'), C(36, 35, 1.3, 'dark'), C(54, 38, 1.3, 'dark'), C(48, 35, 1.3, 'dark'),
        ...eyes(46, 8, 2.8), P('M40 54 L44 54 L42 57 Z', 'accent'), L('M42 57 Q39 61 36 59 M42 57 Q45 61 48 59'), whiskers] },
    { id: 'manatee', pal: { main: '#9aa7b0', light: '#d6dee3', dark: '#6b7880' }, paw: 'fin',
      head: [42, 50, 24, 20], top: [42, 31], neck: 74, mouth: [42, 68],
      shapes: [P('M8 100 Q6 62 42 54 Q78 62 76 100 Z'), E(42, 50, 24, 20), E(42, 62, 15, 10, 'light'),
        ...CC(36, 60, 1.6, 'nose'), C(34, 65, 0.8, 'eye'), C(38, 67, 0.8, 'eye'), C(50, 65, 0.8, 'eye'), C(46, 67, 0.8, 'eye'),
        ...eyes(47, 10, 2.4), L('M28 38 Q32 36 36 38 M48 38 Q52 36 56 38'), ...blush(56, 18)] },
    { id: 'meerkat', pal: { main: '#cfaa7c', light: '#f3e2c8', dark: '#3a2e26', accent: '#f0a3ae' },
      head: [42, 48, 16, 18], top: [42, 30], neck: 70, mouth: [42, 63],
      shapes: [P('M20 100 Q22 76 42 72 Q62 76 64 100 Z'), P('M30 100 Q32 82 42 79 Q52 82 54 100 Z', 'light'), ...CC(26, 43, 4.5, 'dark'),
        E(42, 48, 16, 18), P('M33 52 Q42 72 51 52 Q42 56 33 52 Z', 'light'), ...EE(35, 46, 4.2, 4.8, 'dark'), ...eyes(46, 7, 2.2),
        E(42, 61, 3, 2, 'nose'), ...blush(54, 10)] },
    { id: 'mole', pal: { main: '#4a4048', light: '#7a6e78', dark: '#2b242a', accent: '#f2a0b0' }, pawRole: 'accent', paw: 'claws',
      head: [42, 50, 21, 20], top: [42, 31], mouth: [42, 65],
      shapes: [BODY(), E(42, 86, 14, 10, 'light'), E(42, 50, 21, 20), L('M32 46 Q35 43.5 38 46 M46 46 Q49 43.5 52 46'),
        P(star(42, 58, 8, 4.5, 8, -90), 'accent'), ...CC(40.5, 58, 1, 'nose'), L('M39 66 Q42 68 45 66'), ...blush(54, 13)] },
    { id: 'mongoose', pal: { main: '#a88e6e', light: '#e2d2b8', dark: '#6b5a44', accent: '#f0a3ae' },
      head: [42, 47, 20, 17], top: [42, 32], mouth: [42, 66],
      shapes: [BODY(), L('M20 86 Q24 80 28 86 M56 86 Q60 80 64 86 M38 92 Q42 86 46 92'), ...CC(26, 37, 4.8), ...CC(26, 37, 2.3, 'accent'),
        P('M22 46 Q22 32 42 32 Q62 32 62 46 Q60 58 46 67 L38 67 Q24 58 22 46 Z'), P('M32 54 Q42 50 52 54 L46 67 L38 67 Z', 'light'),
        ...eyes(46, 8, 2.6), E(42, 64, 3, 2, 'nose'), ...blush(55, 13)] },
    { id: 'moose', pal: { main: '#7a5236', light: '#c9a07a', dark: '#4a3020', accent: '#d9b98a' }, paw: 'hoof',
      head: [42, 50, 15, 20], top: [42, 29], neck: 74, mouth: [42, 68],
      shapes: [BODY(), ...PP('M29 33 Q10 35 6 22 L10 24 L10 15 L14 22 L16 13 L20 22 L22 15 L24 26 Q28 28 31 30 Z', 'accent'), ...PP('M27 41 Q16 37 18 33 Q24 34 31 38 Z'),
        P('M28 40 Q28 30 42 30 Q56 30 56 40 L58 60 Q58 70 42 70 Q26 70 26 60 Z'), E(42, 62, 13, 8.5, 'light'), ...CC(37, 62, 2, 'nose'),
        ...eyes(43, 7, 2.6), P('M38 70 Q42 80 46 70 Z', 'dark')] },
    { id: 'newt', pal: { main: '#f08a3c', light: '#ffcf8a', dark: '#c85a1a', accent: '#8a3a10' },
      head: [42, 50, 22, 16], top: [42, 35], mouth: [42, 59],
      shapes: [BODY(), ...CC(26, 86, 2, 'accent'), C(50, 90, 1.6, 'accent'), C(60, 82, 1.8, 'accent'), C(36, 80, 1.5, 'accent'),
        ...CC(30, 41, 6.5), E(42, 50, 22, 16), ...CC(30, 41, 3.4, 'eye'), L('M24 54 Q42 63 60 54'), C(42, 44, 1.4, 'accent'), C(48, 47, 1.2, 'accent'), ...blush(55, 16)] },
    { id: 'octopus', pal: { main: '#e4708a', light: '#f7b3c3', dark: '#b84a66' }, paw: 'tentacle',
      head: [42, 40, 24, 24], top: [42, 23], neck: 62, mouth: [42, 53],
      shapes: [P('M20 58 Q12 78 4 82 Q10 90 19 81 Q26 70 28 60 Z'), P(mir('M20 58 Q12 78 4 82 Q10 90 19 81 Q26 70 28 60 Z')),
        P('M28 60 Q24 84 16 96 Q26 100 32 88 Q36 76 36 62 Z'), P(mir('M28 60 Q24 84 16 96 Q26 100 32 88 Q36 76 36 62 Z')),
        P('M36 62 Q38 86 34 100 L44 100 Q46 84 44 62 Z'), ...CC(12, 82, 1.4, 'light'), ...CC(24, 88, 1.4, 'light'), C(39, 92, 1.3, 'light'),
        P('M18 50 Q14 16 42 16 Q70 16 66 50 Q62 64 42 64 Q22 64 18 50 Z'), E(32, 26, 5, 3, 'light'), ...eyes(43, 9, 3.4), smile(52), ...blush(50, 16)] },
    { id: 'orca', pal: { main: '#2b2f38', light: '#fbfbf8', dark: '#1d2027' }, paw: 'fin',
      head: [42, 48, 22, 20], top: [42, 27], mouth: [42, 63],
      shapes: [P('M30 34 Q34 18 46 14 Q42 24 46 32 Z'), BODY(), P('M26 100 Q28 82 42 78 Q56 82 58 100 Z', 'light'), E(42, 48, 22, 20),
        ...EE(30, 40, 6, 3.4, 'light'), P('M26 58 Q42 70 58 58 Q56 66 42 68 Q28 66 26 58 Z', 'light'),
        ...eyes(47, 9, 2.6), L('M30 59 Q42 66 54 59'), ...blush(55, 15)] },
    { id: 'ostrich', pal: { main: '#3a3530', light: '#f4f0e8', dark: '#2b2622', accent: '#f0b8a8', x1: '#e8a070' }, paw: 'wing', pawRole: 'light',
      head: [42, 36, 11, 11], top: [42, 25], neck: 58, mouth: [42, 44],
      shapes: [P('M6 100 Q2 76 18 72 Q22 62 34 68 Q42 60 50 68 Q62 62 66 72 Q82 76 78 100 Z'), P('M10 90 Q14 80 22 82 Q20 90 10 90 Z', 'light'), P('M74 90 Q70 80 62 82 Q64 90 74 90 Z', 'light'),
        P('M37 70 L37 42 L47 42 L47 70 Z', 'accent'), E(42, 36, 11, 11, 'accent'), P('M38 26 Q40 22 42 25 Q44 21 46 26', 'accent'), L('M38 26 Q40 22 42 25 Q44 21 46 26'),
        ...CC(37.5, 35, 3.4, 'white'), ...CC(37.5, 35.5, 1.8, 'eye'), L('M33 31 l-1 -1.5 M35 30.5 l0 -1.6 M51 31 l1 -1.5 M49 30.5 l0 -1.6'), P('M35 41 Q42 38 49 41 Q42 46 35 41 Z', 'x1')] },
    { id: 'otter', pal: { main: '#9a6542', light: '#ecd5b4', dark: '#5e3a24', accent: '#c98d63' },
      head: [42, 48, 22, 20], top: [42, 30], neck: 66, mouth: [42, 62],
      shapes: [BODY(), C(24, 33, 5), C(60, 33, 5), E(42, 48, 22, 20), E(42, 58, 11, 8, 'light'),
        C(34, 45, 3, 'eye'), C(50, 45, 3, 'eye'), E(42, 54, 4.5, 3, 'nose'), L('M38 61 Q42 64 46 61'), whiskers] },
    { id: 'panda', pal: { main: '#f6f4ef', light: '#ffffff', dark: '#2b2b2f', accent: '#2b2b2f' }, pawRole: 'dark',
      head: [42, 48, 22, 20], top: [42, 29], neck: 68, mouth: [42, 62],
      shapes: [P('M12 100 Q14 76 42 71 Q70 76 72 100 Z', 'dark'), C(24, 31, 7, 'dark'), C(60, 31, 7, 'dark'), E(42, 48, 22, 20),
        E(33, 46, 5.5, 7, 'dark'), E(51, 46, 5.5, 7, 'dark'), C(33.5, 45.5, 2, 'white'), C(50.5, 45.5, 2, 'white'),
        E(42, 56, 4, 2.8, 'nose'), L('M38 61 Q42 64 46 61'), E(27, 56, 3, 2, 'blush'), E(57, 56, 3, 2, 'blush')] },
    { id: 'pelican', pal: { main: '#fbfbf8', light: '#fffdf8', dark: '#cfcac0', accent: '#f2b33a' }, paw: 'wing', pawRole: 'dark',
      head: [42, 42, 16, 16], top: [42, 26], neck: 78, mouth: [42, 62],
      shapes: [BODY(), P('M38 27 Q40 18 46 22 Q44 24 44 28 Z', 'dark'), E(42, 42, 16, 16),
        P('M35 46 L49 46 L47 52 Q57 60 53 72 Q42 81 31 71 Q27 61 37 52 Z', 'accent'), L('M36 51 L48 51'), ...eyes(40, 6, 2.6), ...blush(46, 12)] },
    { id: 'pig', pal: { main: '#f5b5c0', light: '#fbd8de', dark: '#e08a9a', accent: '#d96a80' }, paw: 'hoof',
      head: [42, 48, 21, 19], top: [42, 30], mouth: [42, 64],
      shapes: [L('M12 92 Q4 90 6 84 Q10 80 12 86'), BODY(), ...PP('M24 37 L19 22 L34 30 Z'), ...PP('M25 33 L23 26 L30 30 Z', 'dark'), E(42, 48, 21, 19),
        E(42, 57, 9, 6.5, 'light'), E(39, 57, 1.5, 2.5, 'nose'), E(45, 57, 1.5, 2.5, 'nose'), ...eyes(45, 9, 2.6), L('M39 64 Q42 66 45 64'), ...blush(55, 15)] },
    { id: 'platypus', pal: { main: '#8a5a3a', light: '#c9905a', dark: '#5a3a24', accent: '#4a5260' },
      head: [42, 46, 20, 18], top: [42, 28], mouth: [42, 62],
      shapes: [P('M2 90 Q2 78 12 78 Q22 78 22 90 L22 100 L2 100 Z', 'dark'), L('M6 84 L18 84 M6 92 L18 92'), BODY(), E(42, 46, 20, 18),
        P('M25 56 Q25 49 42 49 Q59 49 59 56 Q59 67 42 67 Q25 67 25 56 Z', 'accent'), ...CC(38, 53, 1.2, 'light'), L('M28 58 Q42 62 56 58'),
        ...eyes(43, 9, 2.6), ...blush(48, 15)] },
    { id: 'pufferfish', pal: { main: '#f2d16a', light: '#fff1b8', dark: '#c9a33a' }, paw: 'fin',
      head: [42, 56, 26, 26], top: [42, 30], neck: 82, mouth: [42, 69],
      shapes: [P(star(42, 57, 34, 26, 18), 'dark'), C(42, 57, 27), P('M18 64 Q42 90 66 64 Q62 82 42 84 Q22 82 18 64 Z', 'light'),
        C(36, 76, 1.2, 'dark'), C(48, 78, 1.2, 'dark'), C(42, 80, 1.2, 'dark'),
        ...bigEyes(52, 10, 5.2), C(42, 67, 3.2, 'dark'), ...blush(62, 18)] },
    { id: 'raccoon', pal: { main: '#8e8e95', light: '#f0ede6', dark: '#2f2d30', accent: '#2f2d30' },
      head: [42, 47, 22, 19], top: [42, 29], neck: 68, mouth: [42, 62],
      shapes: [BODY(), P('M23 36 L21 17 L36 29 Z'), P('M61 36 L63 17 L48 29 Z'), P('M25 32 L24 22 L31 29 Z', 'dark'), P('M59 32 L60 22 L53 29 Z', 'dark'),
        P('M20 40 Q20 64 42 66 Q64 64 64 40 Q62 28 42 28 Q22 28 20 40 Z'),
        P('M21 46 Q31 38 39 45 L45 45 Q53 38 63 46 Q58 54 48 52 Q42 50 36 52 Q26 54 21 46 Z', 'dark'),
        C(32, 46, 2.8, 'white'), C(52, 46, 2.8, 'white'), C(32, 46, 1.4, 'eye'), C(52, 46, 1.4, 'eye'),
        E(42, 58, 7, 5, 'light'), C(42, 56, 2.8, 'nose')] },
    { id: 'rhino', pal: { main: '#9a9a9e', light: '#cfcfd2', dark: '#6a6a70', accent: '#efe6d6' }, paw: 'hoof',
      head: [42, 48, 20, 20], top: [42, 28], mouth: [42, 66],
      shapes: [BODY(), ...PP('M25 35 L22 21 L33 30 Z'), E(42, 48, 20, 20), E(42, 60, 14, 9, 'light'), ...CC(37, 62, 1.6, 'nose'),
        P('M37 55 Q41 30 48 55 Z', 'accent'), P('M40 40 Q42 32 45 40 Z', 'accent'), ...eyes(45, 11, 2.4), L('M24 52 Q28 54 30 52 M54 52 Q56 54 60 52 M38 66 Q42 68 46 66')] },
    { id: 'seahorse', pal: { main: '#f2a65a', light: '#ffd8a8', dark: '#c8742a', accent: '#9ad0c8' },
      head: [44, 40, 15, 15], top: [44, 24], neck: 56, mouth: [14, 45],
      shapes: [P('M58 62 Q70 70 60 84 Q56 74 52 70 Z', 'accent'), P('M32 52 Q20 66 30 80 Q36 90 32 100 L56 100 Q60 86 52 70 Q60 60 50 50 Z'),
        L('M32 62 L42 60 M28 72 L42 70 M32 82 L46 80 M34 92 L48 92'), P('M30 50 Q40 56 50 50 L50 46 L30 46 Z', 'light'),
        P('M37 27 L39 17 L42 25 L45 15 L47 25 L51 18 L51 28 Z', 'dark'), E(44, 40, 15, 15), P('M32 38 L13 41 L13 48 L32 46 Z'),
        E(13, 44.5, 1.4, 3.5, 'dark'), C(48, 37, 3.2, 'eye'), E(50, 46, 3, 2, 'blush')] },
    { id: 'sheep', pal: { main: '#fbf8f0', light: '#fffdf8', dark: '#4a4246', accent: '#f0b5c0' }, paw: 'hoof', pawRole: 'dark',
      head: [42, 50, 14, 16], top: [42, 28], neck: 70, mouth: [42, 62],
      shapes: [P('M10 100 Q3 84 14 78 Q12 66 26 66 Q32 58 42 62 Q52 58 58 66 Q72 66 70 78 Q81 84 74 100 Z'),
        ...PP('M29 46 Q16 44 15 39 Q23 37 31 42 Z', 'dark'), E(42, 51, 14, 16, 'dark'),
        P('M25 38 Q24 27 33 29 Q37 20 46 26 Q54 24 59 36 Q50 42 42 37 Q34 42 25 38 Z'),
        ...bigEyes(48, 5.5, 3.6), L('M39 58 Q42 60 45 58'), E(31, 55, 2.6, 1.7, 'blush'), E(53, 55, 2.6, 1.7, 'blush')] },
    { id: 'shrimp', pal: { main: '#f4907a', light: '#fbc4b4', dark: '#d06a50' },
      head: [42, 46, 18, 16], top: [42, 30], neck: 64, mouth: [42, 56],
      shapes: [L('M34 34 Q22 16 6 14 M50 34 Q62 16 78 12'), P('M26 58 Q22 76 32 88 Q42 98 56 94 Q66 90 62 80 Q56 86 46 84 Q36 78 40 62 Z'),
        L('M28 70 L40 68 M31 80 L43 76 M40 88 L48 82 M52 91 L54 84'), P('M54 94 Q64 100 72 96 Q66 92 62 86 Z', 'dark'),
        E(42, 46, 18, 16), L('M36 33 L33 26 M48 33 L51 26'), C(33, 25, 3, 'eye'), C(51, 25, 3, 'eye'), ...eyes(47, 7, 2.6), smile(53), ...blush(52, 12)] },
    { id: 'sloth', pal: { main: '#a8957a', light: '#ece1cc', dark: '#5e4e3c', accent: '#3b3230' }, paw: 'claws',
      head: [42, 48, 22, 20], top: [42, 29], mouth: [42, 61],
      shapes: [BODY(), E(42, 48, 22, 20), E(42, 50, 17, 15, 'light'), ...PP('M25 46 Q31 39 38 47 Q34 53 28 52 Z', 'dark'),
        ...eyes(47, 9, 2.3), L('M36 58 Q42 62 48 58'), E(42, 53, 3.5, 2.5, 'nose'), L('M32 32 L36 36 M42 30 L42 35 M52 32 L48 36')] },
    { id: 'snail', pal: { main: '#e2c49a', light: '#f6e6c8', dark: '#b08a5a', accent: '#d9814e' },
      head: [42, 53, 10, 10], top: [42, 38], neck: 68, mouth: [42, 61],
      shapes: [C(22, 74, 20, 'accent'), L('M22 74 Q22 66 28 68 Q34 72 30 80 Q24 86 16 80 Q8 72 14 62 Q22 52 34 58'),
        P('M1 100 Q3 92 18 94 L32 94 L32 62 Q32 44 42 44 Q52 44 52 62 L52 94 Q70 92 76 100 Z'), L('M37 47 L31 29 M47 47 L53 29'),
        C(31, 27, 3.6, 'eye'), C(53, 27, 3.6, 'eye'), smile(59, 4), E(35, 56, 2.4, 1.6, 'blush'), E(49, 56, 2.4, 1.6, 'blush'), ...eyes(52, 4.5, 1.6)] },
    { id: 'squid', pal: { main: '#f0a0a0', light: '#fbd0d0', dark: '#c86a6a' }, paw: 'tentacle',
      head: [42, 44, 18, 22], top: [42, 18], neck: 66, mouth: [42, 61],
      shapes: [T('M30 66 Q26 82 32 98', 'main'), T('M38 68 Q36 84 38 100', 'main'), T('M46 68 Q48 84 46 100', 'main'), T('M54 66 Q58 82 52 98', 'main'),
        T('M26 64 Q14 80 8 96', 'light'), T('M58 64 Q70 80 76 96', 'light'),
        ...PP('M26 30 L12 24 L23 44 Z', 'dark'), P('M23 64 Q20 32 42 8 Q64 32 61 64 Q42 70 23 64 Z'),
        ...bigEyes(52, 8, 5.2), L('M38 61 Q42 63 46 61'), ...blush(58, 14)] },
    { id: 'squirrel', pal: { main: '#c8743a', light: '#f3d4b0', dark: '#8a4a20', accent: '#f0a3ae' },
      head: [42, 50, 18, 17], top: [42, 34], mouth: [42, 64],
      shapes: [P('M18 98 Q0 80 4 56 Q8 30 26 24 Q40 22 38 34 Q24 34 20 52 Q18 72 30 92 Z'), L('M10 56 Q12 40 24 32'), BODY(),
        ...PP('M28 38 L26 22 L36 33 Z'), L('M26 22 L25 17 M58 22 L59 17'), E(42, 50, 18, 17), ...EE(35, 58, 6.5, 5, 'light'),
        ...eyes(47, 7, 2.8), E(42, 55, 2.6, 2, 'nose'), L('M40 59 Q42 61 44 59'), ...blush(56, 12)] },
    { id: 'starfish', pal: { main: '#f28a6a', light: '#fbc0a8', dark: '#c8603f' },
      head: [42, 57, 18, 18], top: [42, 22], neck: 76, mouth: [42, 65],
      shapes: [P(star(42, 60, 42, 19, 5, -90)), P(star(42, 60, 30, 13, 5, -90), 'light'), C(42, 30, 1.4, 'dark'), C(20, 52, 1.4, 'dark'), C(64, 52, 1.4, 'dark'), C(30, 84, 1.4, 'dark'), C(54, 84, 1.4, 'dark'),
        ...eyes(56, 6.5, 3), smile(62), ...blush(61, 11)] },
    { id: 'swan', pal: { main: '#fbfbf8', light: '#fffdf8', dark: '#d8d3ca', accent: '#f08a3a', x1: '#2b2420' }, paw: 'wing', pawRole: 'dark',
      head: [42, 38, 12, 12], top: [42, 26], neck: 60, mouth: [42, 48],
      shapes: [P('M8 100 Q8 80 42 80 Q76 80 76 100 Z'), P('M20 96 Q22 82 50 86 Q34 90 30 98 Z', 'dark'),
        P('M44 82 Q30 72 36 60 Q42 50 38 44 L46 44 Q50 54 44 62 Q40 72 52 80 Z'), E(42, 38, 12, 12),
        P('M37 42 Q42 40 47 42 L44 50 Q42 52 40 50 Z', 'accent'), P('M38.5 42 Q42 40 45.5 42 L44.5 45 L39.5 45 Z', 'x1'), ...eyes(37, 5.5, 2.4), ...blush(43, 9)] },
    { id: 'tapir', pal: { main: '#3b3a40', light: '#f4f2ee', dark: '#25242a', accent: '#56545c' }, paw: 'hoof',
      head: [42, 46, 18, 18], top: [42, 28], mouth: [42, 72],
      shapes: [BODY(), P('M14 92 Q42 80 70 92 L70 100 L14 100 Z', 'light'), ...CC(26, 32, 5.5, 'light'), ...CC(26, 32, 3.5),
        E(42, 46, 18, 18), P('M35 54 Q33 72 42 74 Q51 72 49 54 Z', 'accent'), L('M37 62 Q42 64 47 62 M38 68 Q42 70 46 68'), ...CC(40, 72, 1, 'nose'),
        ...eyes(44, 8, 2.6), ...blush(52, 14)] },
    { id: 'toad', pal: { main: '#a89a5a', light: '#e3dbb0', dark: '#6e6436', accent: '#e0a83a' },
      head: [42, 52, 24, 16], top: [42, 36], mouth: [42, 60],
      shapes: [BODY(), E(43, 92, 16, 10, 'light'), ...CC(30, 39, 8.5), E(42, 52, 24, 16), ...CC(30, 39, 5.5, 'accent'), E(30, 39.5, 3.5, 1.6, 'eye'), E(54, 39.5, 3.5, 1.6, 'eye'),
        C(26, 50, 1.8, 'dark'), C(58, 50, 1.8, 'dark'), C(36, 52, 1.4, 'dark'), C(50, 51, 1.5, 'dark'), C(22, 84, 2, 'dark'), C(62, 86, 2, 'dark'),
        L('M25 56 Q42 64 59 56')] },
    { id: 'tortoise', pal: { main: '#b5c47a', light: '#e3d6a8', dark: '#5a4424', x1: '#9a7646' },
      head: [42, 46, 16, 16], top: [42, 30], neck: 64, mouth: [42, 58],
      shapes: [P('M37 70 L37 56 L47 56 L47 70 Z'), P('M6 100 Q6 66 42 64 Q78 66 78 100 Z', 'x1'),
        P('M30 74 L42 70 L54 74 L54 86 L42 90 L30 86 Z', 'light'), L('M30 74 L18 72 M54 74 L66 72 M30 86 L16 92 M54 86 L68 92 M42 90 L42 100 M42 70 L42 64'),
        E(42, 46, 16, 16), ...eyes(45, 6, 2.6), smile(52, 4), ...blush(51, 10)] },
    { id: 'toucan', pal: { main: '#2b2f38', light: '#fbfbf8', dark: '#1d2027', accent: '#f28a2a', x1: '#f5d04a', x2: '#7ac46a' }, paw: 'wing',
      head: [44, 46, 18, 18], top: [44, 28], mouth: [24, 54],
      shapes: [BODY(), P('M28 100 Q30 82 42 78 Q54 82 56 100 Z', 'light'), E(44, 46, 18, 18), P('M28 52 Q36 62 50 62 Q40 56 36 48 Z', 'light'),
        P('M31 45 Q8 38 2 51 Q6 62 29 58 Z', 'accent'), P('M31 45 Q8 38 2 51 Q12 44 31 50 Z', 'x1'), P('M2 51 Q3 56 7 58 Q4 54 6 50 Z', 'dark'),
        C(49, 43, 4.4, 'x2'), C(49.5, 43, 2.4, 'eye')] },
    { id: 'turkey', pal: { main: '#7a5236', light: '#c9a07a', dark: '#4a3020', accent: '#d9413a', x1: '#e8a33a', x2: '#9ac0d8' }, paw: 'wing',
      head: [42, 48, 14, 15], top: [42, 33], neck: 66, mouth: [42, 56],
      shapes: [P('M5 74 Q3 20 42 13 Q81 20 79 74 Z', 'x1'), P('M11 74 Q11 28 42 21 Q73 28 73 74 Z', 'light'), P('M17 74 Q19 36 42 29 Q65 36 67 74 Z', 'dark'),
        L('M42 13 L42 29 M14 34 L24 42 M70 34 L60 42 M6 56 L18 58 M78 56 L66 58'), BODY(), E(42, 48, 14, 15, 'x2'),
        P('M38 51 L46 51 L42 57 Z', 'x1'), P('M44 52 Q48 58 46 66 Q42 64 43 56 Z', 'accent'), ...eyes(46, 5.5, 2.4)] },
    { id: 'walrus', pal: { main: '#b08060', light: '#e3c3a0', dark: '#7a5236', accent: '#fbf8ef' }, paw: 'fin',
      head: [42, 48, 24, 22], top: [42, 27], mouth: [42, 64],
      shapes: [BODY(), E(42, 48, 24, 22), P('M36 62 L33 82 L37.5 82 L39.5 63 Z', 'accent'), P(mir('M36 62 L33 82 L37.5 82 L39.5 63 Z'), 'accent'),
        ...EE(35.5, 58, 8, 7, 'light'), E(42, 53, 4, 2.6, 'nose'), C(32, 57, 0.8, 'eye'), C(35, 60, 0.8, 'eye'), C(52, 57, 0.8, 'eye'), C(49, 60, 0.8, 'eye'),
        ...eyes(43, 10, 2.6), L('M28 34 Q32 32 36 35 M56 34 Q52 32 48 35')] },
    { id: 'wolf', pal: { main: '#7f8b98', light: '#e8ecf0', dark: '#4c5560', accent: '#4c5560' },
      head: [42, 46, 24, 22], top: [42, 28], neck: 70, mouth: [42, 66],
      shapes: [BODY(), P('M22 33 L20 8 L37 24 Z'), P('M62 33 L64 8 L47 24 Z'), P('M24 29 L23 16 L32 24 Z', 'dark'), P('M60 29 L61 16 L52 24 Z', 'dark'),
        P('M18 34 Q18 56 30 62 L36 70 Q42 74 48 70 L54 62 Q66 56 66 34 Q54 26 42 26 Q30 26 18 34 Z'),
        P('M32 52 Q42 48 52 52 L50 66 Q42 72 34 66 Z', 'light'), L('M27 40 L37 43 M57 40 L47 43'),
        C(33, 46, 2.8, 'eye'), C(51, 46, 2.8, 'eye'), E(42, 58, 4.5, 3, 'nose')] },
    { id: 'wombat', pal: { main: '#8a7660', light: '#c4b09a', dark: '#5a4a3c', accent: '#3b3230' },
      head: [42, 49, 22, 19], top: [42, 30], mouth: [42, 63],
      shapes: [BODY(), E(42, 88, 14, 10, 'light'), ...PP('M24 36 L21 24 L33 31 Z'), ...PP('M25 33 L23 27 L30 31 Z', 'dark'),
        P('M20 44 Q20 30 42 30 Q64 30 64 44 L64 56 Q64 68 42 68 Q20 68 20 56 Z'), E(42, 54, 8, 5.5, 'accent'), ...eyes(44, 10, 2.4), L('M37 62 Q42 65 47 62'), ...blush(55, 16)] },
    { id: 'woodpecker', pal: { main: '#2b2f38', light: '#fbfbf8', dark: '#1d2027', accent: '#d9413a', x1: '#a8a8ae' }, paw: 'wing',
      head: [44, 46, 18, 18], top: [44, 28], mouth: [24, 53],
      shapes: [BODY(), P('M30 100 Q32 84 42 80 Q52 84 54 100 Z', 'light'), E(44, 46, 18, 18), P('M30 35 Q34 13 50 21 Q45 27 51 34 Z', 'accent'),
        P('M28 50 Q40 46 58 52 Q56 58 44 56 Q34 56 28 54 Z', 'light'), P('M28 50 L5 52 L28 55 Z', 'x1'), C(48, 43, 4, 'white'), C(48.5, 43.3, 2.2, 'eye')] },
    { id: 'zebra', pal: { main: '#fbfbf8', light: '#ffffff', dark: '#2b2622', accent: '#56514d' }, paw: 'hoof', pawRole: 'dark',
      head: [42, 48, 17, 21], top: [42, 27], neck: 70, mouth: [42, 66],
      shapes: [BODY(), P('M18 86 Q24 80 28 90 L24 96 Q22 88 18 90 Z', 'dark'), P('M40 76 Q44 80 44 90 L40 92 Q42 84 38 80 Z', 'dark'), P('M58 84 Q64 80 66 90 L62 94 Q62 86 58 88 Z', 'dark'),
        ...PP('M30 34 Q22 15 30 13 Q37 19 36 32 Z'), ...PP('M31 30 Q27 19 30 17 Q34 21 34 29 Z', 'dark'), P('M34 32 Q42 10 50 32 Q42 26 34 32 Z', 'dark'),
        E(42, 48, 17, 21), P('M25 40 Q30 39 34 44 Q30 45 26 44 Z', 'dark'), P(mir('M25 40 Q30 39 34 44 Q30 45 26 44 Z'), 'dark'),
        P('M36 31 Q42 36 48 31 L47 34 Q42 38 37 34 Z', 'dark'), E(42, 61, 12, 8.5, 'accent'), ...CC(38, 60, 1.6, 'nose'), ...eyes(46, 7, 2.8)] },
  ];

  ANIMALS.push(
    { id: 'capybara', pal: { main: '#a8754a', light: '#d8a878', dark: '#6e4a2e', accent: '#3b2a20' },
      head: [42, 48, 20, 20], top: [42, 29], mouth: [42, 64],
      shapes: [BODY(), ...CC(26, 31, 4.5), ...CC(26, 31, 2, 'dark'), P('M22 42 Q22 28 42 28 Q62 28 62 42 L62 58 Q62 69 42 69 Q22 69 22 58 Z'),
        P('M26 54 Q26 48 42 48 Q58 48 58 54 L58 60 Q58 68 42 68 Q26 68 26 60 Z', 'light'), E(37, 55, 2, 3, 'accent'), E(47, 55, 2, 3, 'accent'),
        ...eyes(42, 9, 2.4), L('M30 40 L37 40 M47 40 L54 40 M38 63 Q42 65 46 63'), ...blush(50, 16)] },
    { id: 'caterpillar', pal: { main: '#8cc84a', light: '#d4ee9a', dark: '#4e8a2a', accent: '#f2c14e' }, paw: 'bug',
      head: [42, 50, 19, 18], top: [42, 33], neck: 70, mouth: [42, 60],
      shapes: [C(10, 92, 10), C(24, 88, 11), C(60, 88, 11), C(74, 92, 10), C(42, 86, 12), C(24, 88, 2.4, 'accent'), C(60, 88, 2.4, 'accent'), C(42, 86, 2.6, 'accent'),
        L('M8 100 L8 104 M22 98 L22 102 M58 98 L58 102 M72 100 L72 104'), L('M34 36 Q30 22 24 20 M50 36 Q54 22 60 20'), C(24, 20, 2.8, 'accent'), C(60, 20, 2.8, 'accent'),
        E(42, 50, 19, 18, 'light'), ...bigEyes(47, 7, 4), smile(57), ...blush(54, 13)] },
    { id: 'cricket', pal: { main: '#7aa84a', light: '#c8e08a', dark: '#4a6e2a', accent: '#a8743a' }, paw: 'bug',
      head: [42, 50, 15, 14], top: [42, 36], neck: 66, mouth: [42, 58],
      shapes: [...PP('M22 84 L6 66 L2 94 L6 96 L8 74 L20 92 Z', 'dark'), E(42, 84, 22, 19), L('M42 66 L42 100 M28 76 Q34 90 30 100 M56 76 Q50 90 54 100'),
        L('M36 38 Q22 14 6 10 M48 38 Q62 14 78 10'), E(42, 50, 15, 14, 'light'), ...bigEyes(48, 7, 4.2), L('M38 56 Q42 58 46 56'), ...blush(54, 11)] },
    { id: 'ferret', pal: { main: '#efe4cf', light: '#fffaf0', dark: '#6e5038', accent: '#f0a3ae' },
      head: [42, 48, 19, 17], top: [42, 32], mouth: [42, 63],
      shapes: [BODY('dark'), P('M28 100 Q30 82 42 78 Q54 82 56 100 Z', 'main'), ...CC(26, 35, 5.5), ...CC(26, 35, 2.8, 'accent'), E(42, 48, 19, 17),
        P('M24 46 Q32 38 40 46 L44 46 Q52 38 60 46 Q56 52 48 50 L42 52 L36 50 Q28 52 24 46 Z', 'dark'), ...eyes(46, 8, 2.4),
        E(42, 57, 7, 5, 'light'), E(42, 55, 3, 2.2, 'accent'), L('M39 60 Q42 62 45 60'), whiskers] },
    { id: 'firefly', pal: { main: '#3a3f52', light: '#cfe6f5', dark: '#23262d', accent: '#f6d64a' }, paw: 'bug',
      head: [42, 50, 15, 13], top: [42, 37], neck: 64, mouth: [42, 57],
      shapes: [C(42, 88, 22, 'glow'), ...PP('M34 70 Q10 58 10 46 Q24 46 38 64 Z', 'light'), E(42, 76, 13, 12), E(42, 92, 15, 11, 'accent'), L('M30 90 Q42 96 54 90'),
        L('M36 39 Q32 26 26 22 M48 39 Q52 26 58 22'), C(26, 22, 2.4, 'accent'), C(58, 22, 2.4, 'accent'), E(42, 50, 15, 13, 'dark'), ...bigEyes(48, 6, 4), P('M38 55 Q42 58 46 55', 'accent')] },
    { id: 'frog', pal: { main: '#6fae55', light: '#dcebb0', dark: '#4b7d3a', accent: '#e98a8a' },
      head: [42, 52, 24, 16], top: [42, 33], neck: 68, mouth: [42, 60],
      shapes: [BODY(), E(43, 92, 16, 10, 'light'), C(30, 38, 8.5), C(54, 38, 8.5), E(42, 52, 24, 16),
        C(30, 38, 5.5, 'white'), C(54, 38, 5.5, 'white'), C(30.5, 39, 2.8, 'eye'), C(53.5, 39, 2.8, 'eye'),
        L('M26 55 Q42 66 58 55'), E(25, 58, 3.5, 2.2, 'blush'), E(59, 58, 3.5, 2.2, 'blush')] },
    { id: 'hamster', pal: { main: '#e0a860', light: '#fbefd8', dark: '#b07a3a', accent: '#f0a3ae' },
      head: [42, 52, 24, 21], top: [42, 33], mouth: [42, 66],
      shapes: [BODY(), ...CC(25, 34, 6), ...CC(25, 34, 3, 'accent'), E(42, 52, 24, 21), P('M24 58 Q24 46 34 50 L42 56 L50 50 Q60 46 60 58 Q58 72 42 72 Q26 72 24 58 Z', 'light'),
        ...EE(29, 61, 8, 7, 'light'), ...eyes(48, 9, 2.8), E(42, 56, 2.6, 2, 'accent'), P('M40 62 L44 62 L44 66 L40 66 Z', 'white'), L('M42 62 L42 66'), ...blush(58, 16)] },
    { id: 'kiwi', pal: { main: '#9a7448', light: '#c8a070', dark: '#6a4a2a', accent: '#e8c890' }, paw: 'wing',
      head: [44, 46, 15, 14], top: [44, 32], neck: 62, mouth: [26, 64],
      shapes: [E(44, 78, 32, 25), L('M22 74 Q26 80 24 86 M34 66 Q38 74 36 82 M54 66 Q50 74 52 82 M66 74 Q62 80 64 86 M42 88 Q44 94 42 100'),
        E(44, 46, 16, 15), E(44, 49, 10, 8, 'light'), P('M35 52 Q22 60 12 76 L15.5 77.5 Q26 64 38 56 Z', 'accent'), ...bigEyes(45, 6, 3.6), E(32, 50, 2.6, 1.7, 'blush'), E(54, 50, 2.6, 1.7, 'blush')] },
    { id: 'lobster', pal: { main: '#d6452f', light: '#f08a6a', dark: '#9a2a1a' }, paw: 'claw',
      head: [42, 54, 17, 18], top: [42, 34], neck: 74, mouth: [42, 64],
      shapes: [L('M34 40 Q22 18 4 10 M50 40 Q62 18 80 10'), P('M30 74 L54 74 L52 84 L32 84 Z'), P('M32 84 L52 84 L50 92 L34 92 Z'), P('M34 92 L50 92 L56 100 L28 100 Z', 'dark'),
        L('M24 66 L12 64 M24 72 L12 74 M60 66 L72 64'), P('M20 58 Q4 54 4 40 Q12 46 18 44 L12 34 Q26 36 26 54 Z'),
        L('M36 40 L34 32 M48 40 L50 32'), C(34, 30, 3.4, 'eye'), C(50, 30, 3.4, 'eye'), E(42, 56, 17, 19), E(42, 64, 10, 7, 'light'), smile(60, 5), ...blush(56, 12)] },
    { id: 'magpie', pal: { main: '#24262e', light: '#f6f4ee', dark: '#14161c', accent: '#3a3f4a', x1: '#3a6ec8' }, paw: 'wing', pawRole: 'x1',
      head: [42, 46, 19, 19], top: [42, 27], mouth: [42, 58],
      shapes: [BODY(), P('M24 100 Q26 80 42 76 Q58 80 60 100 Z', 'light'), P('M12 100 Q14 82 24 78 Q22 90 24 100 Z', 'x1'), E(42, 46, 19, 19),
        ...bigEyes(44, 8, 4), P('M36 51 L48 51 L42 60 Z', 'accent'), E(30, 52, 2.6, 1.6, 'blush'), E(54, 52, 2.6, 1.6, 'blush')] },
    { id: 'moth', pal: { main: '#e8dcc0', light: '#c8b08a', dark: '#8a7050', accent: '#5a4a38' }, paw: 'bug',
      head: [42, 50, 15, 14], top: [42, 36], neck: 66, mouth: [42, 58],
      shapes: [...PP('M36 72 Q2 60 4 32 Q22 28 38 58 Z', 'light'), ...PP('M36 76 Q8 84 12 100 L34 100 Z', 'light'), ...CC(18, 46, 5, 'main'), ...CC(18, 46, 2.4, 'dark'),
        E(42, 80, 11, 20), L('M34 74 L50 74 M33 82 L51 82 M34 90 L50 90'),
        L('M36 40 Q26 24 18 22 M30 32 l-4 -1 M26 28 l-3 -2 M48 40 Q58 24 66 22 M54 32 l4 -1 M58 28 l3 -2'),
        E(42, 50, 15, 14), ...bigEyes(48, 6, 4.2), smile(56), ...blush(54, 11)] },
    { id: 'narwhal', pal: { main: '#8aa4b8', light: '#dbe6ee', dark: '#5a7488', accent: '#f4ecd8' }, paw: 'fin',
      head: [42, 48, 22, 20], top: [42, 28], mouth: [42, 64],
      shapes: [BODY(), P('M28 100 Q30 82 42 78 Q54 82 56 100 Z', 'light'), C(20, 88, 2, 'dark'), C(62, 86, 2.4, 'dark'), C(56, 94, 1.6, 'dark'),
        P('M39.5 31 L44.5 31 L42 1 Z', 'accent'), L('M40 26 L44 24 M40.5 20 L43.5 18 M41 14 L43 12 M41.5 8 L42.5 7'),
        E(42, 48, 22, 20), C(30, 38, 1.6, 'dark'), C(54, 36, 2, 'dark'), C(50, 32, 1.3, 'dark'), E(42, 61, 10, 6.5, 'light'), L('M33 61 Q42 66 51 61'), ...eyes(46, 10, 2.9), ...blush(55, 16)] },
    { id: 'owl', pal: { main: '#86684d', light: '#f3e6cf', dark: '#5a4331', accent: '#e8a53a' }, paw: 'wing',
      head: [42, 48, 24, 24], top: [42, 28], neck: 70, mouth: [42, 58],
      shapes: [BODY(), P('M22 34 L17 15 L33 28 Z'), P('M62 34 L67 15 L51 28 Z'), E(42, 48, 24, 23),
        C(33, 46, 10, 'light'), C(51, 46, 10, 'light'), C(33, 46, 4.6, 'eye'), C(51, 46, 4.6, 'eye'),
        P('M38 54 L42 61 L46 54 Z', 'accent'), L('M35 65 l3 3 l3 -3 M43 65 l3 3 l3 -3')] },
    { id: 'parrot', pal: { main: '#d6402f', light: '#fbf3e6', dark: '#2f2b2b', accent: '#e8e0d0', x1: '#3a7ac8', x2: '#4ea84a', x3: '#f2c14e' }, paw: 'wing', pawRole: 'x1',
      head: [42, 46, 19, 20], top: [42, 27], mouth: [42, 60],
      shapes: [BODY(), P('M12 100 Q14 84 26 80 Q24 92 26 100 Z', 'x2'), P('M72 100 Q70 84 58 80 Q60 92 58 100 Z', 'x3'), P('M36 28 Q38 16 44 22 Q48 14 50 28 Z'),
        E(42, 46, 19, 20), ...EE(33, 44, 7, 8, 'light'), L('M28 40 l2 1 M28 46 l2 0 M56 40 l-2 1 M56 46 l-2 0'), ...eyes(44, 9, 2.7),
        P('M36 50 Q42 46 50 50 Q54 58 46 64 Q46 58 42 56 Q38 56 36 50 Z', 'accent'), P('M38 55 Q42 54 45 56 Q44 62 40 60 Z', 'dark')] },
    { id: 'peacock', pal: { main: '#2f6ab8', light: '#7ac4b8', dark: '#1d4a8a', accent: '#e8b040', x1: '#4ea84a', x2: '#2f6ab8' }, paw: 'wing',
      head: [42, 48, 14, 15], top: [42, 33], neck: 66, mouth: [42, 54],
      shapes: [P('M5 76 Q3 20 42 12 Q81 20 79 76 Z', 'x1'), ...[[14, 46], [22, 30], [42, 22], [62, 30], [70, 46], [28, 58], [56, 58], [42, 38]].flatMap(([x, y]) => [E(x, y, 5, 6, 'accent'), C(x, y + 0.5, 2.6, 'x2')]),
        BODY(), E(42, 48, 14, 15), L('M38 34 L34 22 M42 33 L42 20 M46 34 L50 22'), C(34, 21, 1.8, 'x1'), C(42, 19, 1.8, 'x1'), C(50, 21, 1.8, 'x1'),
        P('M30 44 Q36 40 40 46 Q34 48 30 44 Z', 'light'), P(mir('M30 44 Q36 40 40 46 Q34 48 30 44 Z'), 'light'), ...eyes(46, 5.5, 2.3), P('M39 51 L45 51 L42 56 Z', 'accent')] },
    { id: 'seal', pal: { main: '#9a9ca4', light: '#d6d8dc', dark: '#6a6c74' }, paw: 'fin',
      head: [42, 48, 21, 19], top: [42, 30], mouth: [42, 64],
      shapes: [BODY(), C(22, 88, 2, 'dark'), C(60, 84, 2.4, 'dark'), C(54, 94, 1.5, 'dark'), E(42, 48, 21, 19), C(30, 36, 1.5, 'dark'), C(54, 34, 1.8, 'dark'),
        ...EE(37, 57, 6, 5, 'light'), E(42, 53, 3.6, 2.6, 'nose'), C(34, 57, 0.8, 'eye'), C(50, 57, 0.8, 'eye'), L('M28 56 L18 54 M28 59 L18 60 M56 56 L66 54 M56 59 L66 60'),
        ...bigEyes(45, 9, 4.4), L('M39 62 Q42 64 45 62')] },
    { id: 'yak', pal: { main: '#4a3626', light: '#8a6a4a', dark: '#2b1e14', accent: '#efe6d6' }, paw: 'hoof',
      head: [42, 50, 16, 18], top: [42, 28], mouth: [42, 66],
      shapes: [P('M8 100 Q4 70 22 62 L30 82 L36 66 L42 84 L48 66 L54 82 L62 62 Q80 70 76 100 Z', 'dark'), ...PP('M28 36 Q14 34 12 20 Q20 28 30 30 Z', 'accent'),
        E(42, 50, 16, 18), P('M26 44 Q24 30 34 32 Q38 26 42 30 Q46 26 50 32 Q60 30 58 44 Q50 38 42 42 Q34 38 26 44 Z', 'dark'),
        ...PP('M26 44 Q20 60 24 74 Q30 64 30 50 Z', 'dark'), E(42, 62, 10, 7, 'light'), ...CC(38, 62, 1.5, 'nose'), ...eyes(49, 6.5, 2.3), L('M38 67 Q42 69 46 67')] },
    { id: 'mosquito', pal: { main: '#8a8070', light: '#d8d0c0', dark: '#4a4238', accent: '#cfe6f0' }, paw: 'bug',
      head: [42, 48, 15, 14], top: [42, 35], neck: 66, mouth: [30, 60],
      shapes: [...PP('M32 76 Q8 58 3 70 Q8 84 32 82 Z', 'accent'), L('M30 80 L14 72 L8 84 M54 80 L70 72 L76 84'), E(42, 86, 14, 18),
        L('M30 82 Q42 86 54 82 M29 90 Q42 94 55 90 M32 97 Q42 100 52 97'), L('M37 36 Q30 22 24 18 M47 36 Q54 22 60 18'), C(24, 18, 2, 'dark'), C(60, 18, 2, 'dark'),
        E(42, 48, 15, 14), P('M36 55 L15 70 L14 68.6 L34 53 Z', 'dark'), ...bigEyes(46, 7, 4.6), ...blush(54, 10)] },
    { id: 'cat', pal: { main: '#e0a060', light: '#f8e6cc', dark: '#a8683a', accent: '#f0a3ae' },
      head: [42, 47, 20, 18], top: [42, 30], neck: 70, mouth: [42, 60],
      shapes: [BODY(), ...PP('M26 36 L22 14 L38 28 Z'), ...PP('M27 32 L25 19 L34 28 Z', 'accent'), E(42, 47, 20, 18), P('M39 30 L42 38 L45 30 Z', 'dark'),
        ...PP('M22 44 L29 45 L22 47 Z', 'dark'), E(42, 57, 9, 6, 'light'), ...eyes(45, 8, 2.8), P('M40 53 L44 53 L42 55.5 Z', 'nose'),
        L('M42 55.5 L42 57.5 M38 59 Q40.5 60.5 42 57.5 Q43.5 60.5 46 59'), whiskers] },
    { id: 'dog', pal: { main: '#c89a64', light: '#f2e2c8', dark: '#6a4a2e', accent: '#e8707a' },
      head: [42, 46, 19, 18], top: [42, 28], neck: 69, mouth: [42, 61],
      shapes: [BODY(), E(42, 46, 19, 18), ...PP('M25 32 Q12 36 15 60 Q24 58 28 44 Z', 'dark'), P('M46 30 Q56 30 58 40 Q52 44 46 38 Z', 'light'), E(42, 57, 11, 8, 'light'),
        ...eyes(44, 8, 2.8), E(42, 53, 4.5, 3.2, 'nose'), L('M42 56 L42 59 M37 60 Q42 63 47 60'), P('M40 61 Q42 68 45 61 Z', 'accent')] },
    { id: 'fox', pal: { main: '#e07a3a', light: '#fbf3e6', dark: '#3a2a22', accent: '#f6c8a8' },
      head: [42, 46, 20, 18], top: [42, 30], neck: 70, mouth: [42, 63],
      shapes: [BODY(), P('M30 80 Q42 74 54 80 L48 100 L36 100 Z', 'light'), ...PP('M27 36 L20 12 L38 28 Z'), ...PP('M27 32 L23 18 L34 28 Z', 'dark'),
        P('M21 44 Q24 30 42 30 Q60 30 63 44 Q58 56 42 67 Q26 56 21 44 Z'), P('M23 48 Q34 50 42 67 Q30 61 23 48 Z', 'light'), P('M61 48 Q50 50 42 67 Q54 61 61 48 Z', 'light'),
        ...eyes(44, 8, 2.6), E(42, 64, 3, 2.4, 'nose')] },
    { id: 'rabbit', pal: { main: '#d8ccc4', light: '#fbf6f2', dark: '#a8988c', accent: '#f0a3ae' },
      head: [42, 48, 18, 17], top: [42, 31], neck: 69, mouth: [42, 60],
      shapes: [BODY(), ...PP('M33 33 Q25 4 31 1 Q40 5 39 31 Z'), ...PP('M34 31 Q29 9 32 7 Q37 11 37 30 Z', 'accent'), E(42, 48, 18, 17), E(42, 57, 8, 6, 'light'),
        ...eyes(46, 7, 2.7), P('M40.5 54 L43.5 54 L42 56 Z', 'nose'), L('M42 56 L42 58 M39 59 Q42 61 45 59'), P('M40 59.5 L40 63 L44 63 L44 59.5 Z', 'white'), ...blush(54, 12)] },
    { id: 'mouse', pal: { main: '#a8a8b0', light: '#e8e8ee', dark: '#6a6a74', accent: '#f0a3ae' },
      head: [42, 48, 18, 17], top: [42, 31], neck: 69, mouth: [42, 60],
      shapes: [BODY(), ...CC(23, 32, 10), ...CC(23, 32, 6, 'accent'), E(42, 48, 18, 17), E(42, 58, 7, 5, 'light'), ...eyes(46, 7, 2.8), C(42, 55, 2.6, 'nose'),
        whiskers, ...blush(54, 12)] },
    { id: 'lion', pal: { main: '#e0aa50', light: '#f6dca0', dark: '#a8642a', accent: '#c9783a' },
      head: [42, 47, 19, 18], top: [42, 27], neck: 72, mouth: [42, 60],
      shapes: [BODY(), P(star(42, 47, 30, 23, 14), 'accent'), ...CC(27, 31, 5), E(42, 47, 19, 18), E(42, 57, 10, 7, 'light'), ...eyes(44, 8, 2.8),
        P('M38.5 52 L45.5 52 L42 56 Z', 'nose'), L('M42 56 L42 58 M37 59 Q42 62 47 59')] },
    { id: 'tiger', pal: { main: '#e8843a', light: '#fbf3e6', dark: '#2a1e1a', accent: '#f6c8a8' },
      head: [42, 47, 20, 18], top: [42, 29], neck: 70, mouth: [42, 60],
      shapes: [BODY(), P('M22 80 L30 84 L24 88 Z', 'dark'), P('M62 80 L54 84 L60 88 Z', 'dark'), ...CC(25, 31, 6), ...CC(25, 31, 3, 'light'), E(42, 47, 20, 18),
        E(42, 57, 11, 7.5, 'light'), P('M42 29 L39 37 L42 35 L45 37 Z', 'dark'), ...PP('M22 42 L31 44 L22 46 Z', 'dark'), ...PP('M23 50 L31 50 L24 53 Z', 'dark'),
        ...PP('M33 31 L35 37 L37 31 Z', 'dark'), ...eyes(44, 8, 2.8), P('M39 52 L45 52 L42 55.5 Z', 'nose'), L('M42 55.5 L42 58 M37 59 Q42 62 47 59'), whiskers] },
    { id: 'horse', pal: { main: '#8a5a3a', light: '#d8b08a', dark: '#3a2418', accent: '#f0d8c0' }, paw: 'hoof',
      head: [42, 47, 12, 21], top: [42, 27], neck: 76, mouth: [42, 66],
      shapes: [NECKBODY(), P('M40 24 Q28 30 27 54 Q33 42 40 37 Z', 'dark'), ...PP('M32 31 L28 15 L38 26 Z'), P('M30 40 Q30 26 42 26 Q54 26 54 40 L52 58 Q52 71 42 71 Q32 71 32 58 Z'),
        P('M39 27 L42 40 L45 27 Z', 'accent'), E(42, 62, 10, 8, 'light'), ...CC(38, 63, 1.6, 'nose'), L('M38 67 Q42 69 46 67'), ...eyes(42, 9, 2.6)] },
    { id: 'goat', pal: { main: '#e8e2d6', light: '#fbf8f2', dark: '#7a6a5a', accent: '#c9b48a' },
      head: [42, 46, 13, 18], top: [42, 30], neck: 72, mouth: [42, 61],
      shapes: [BODY(), T('M35 32 Q29 18 19 17', 'accent'), T('M49 32 Q55 18 65 17', 'accent'), ...PP('M28 40 Q14 40 12 46 Q20 48 30 45 Z'),
        P('M30 40 Q30 28 42 28 Q54 28 54 40 L50 58 Q42 66 34 58 Z'), P('M38 62 L42 75 L46 62 Z', 'light'), ...eyes(43, 8, 2.6), ...CC(39, 55, 1.4, 'nose'), L('M38 59 Q42 61 46 59')] },
    { id: 'penguin', pal: { main: '#2a2e38', light: '#f6f2ea', dark: '#1a1d24', accent: '#f2a83a' }, paw: 'wing', pawRole: 'main',
      head: [42, 46, 20, 19], top: [42, 27], neck: 66, mouth: [42, 55],
      shapes: [P('M10 100 Q8 64 42 62 Q76 64 74 100 Z'), P('M22 100 Q24 74 42 72 Q60 74 62 100 Z', 'light'), E(42, 46, 20, 19),
        P('M28 50 Q28 36 37 38 Q42 44 47 38 Q56 36 56 50 Q54 60 42 62 Q30 60 28 50 Z', 'light'), ...eyes(46, 7, 2.6), P('M37 52 L47 52 L42 58 Z', 'accent'), ...blush(55, 11)] },
    { id: 'shark', pal: { main: '#7a8a9a', light: '#e6ecf0', dark: '#4a5a6a', accent: '#f0a3ae' }, paw: 'fin',
      head: [42, 48, 22, 19], top: [42, 31], neck: 70, mouth: [42, 60],
      shapes: [BODY(), P('M35 31 Q44 6 55 5 Q50 18 52 31 Z', 'dark'), E(42, 48, 22, 19), P('M22 54 Q42 70 62 54 Q58 65 42 67 Q26 65 22 54 Z', 'light'),
        L('M30 57 Q42 64 54 57'), P('M32 58 L34 62 L36 59 L38 63 L40 60 L42 64 L44 60 L46 63 L48 59 L50 62 L52 58 Q42 63 32 58 Z', 'white'), ...eyes(44, 9, 2.4),
        L('M24 45 L20 43 M24 49 L20 49 M60 45 L64 43')] },
    { id: 'elephant', pal: { main: '#9aa0ac', light: '#c8ccd6', dark: '#6a707c', accent: '#f0b8c0' },
      head: [42, 46, 18, 18], top: [42, 28], neck: 70, mouth: [36, 62],
      shapes: [BODY(), ...PP('M25 34 Q3 29 3 50 Q5 65 25 58 Z'), ...PP('M24 38 Q9 35 9 50 Q11 60 24 55 Z', 'accent'), E(42, 46, 18, 18),
        P('M36 52 Q35 70 29 76 Q27 81 32 80 Q43 76 47 52 Z'), L('M37 60 L45 60 M35 66 L42 67 M33 72 L38 73'), P('M34 57 Q30 65 25 65 Q30 61 33 56 Z', 'white'),
        P('M50 57 Q54 65 59 65 Q54 61 51 56 Z', 'white'), ...eyes(43, 8, 2.6)] },
    { id: 'monkey', pal: { main: '#8a5a3a', light: '#e8c8a0', dark: '#5a3a22', accent: '#e8a08a' },
      head: [42, 46, 19, 18], top: [42, 28], neck: 69, mouth: [42, 59],
      shapes: [BODY(), ...CC(21, 46, 6.5), ...CC(21, 46, 3.6, 'accent'), E(42, 46, 19, 18), P('M28 48 Q28 36 36 38 Q42 42 48 38 Q56 36 56 48 Q56 62 42 64 Q28 62 28 48 Z', 'light'),
        ...eyes(46, 6.5, 2.6), ...CC(40, 54, 1.2, 'nose'), L('M36 58 Q42 62 48 58')] },
    { id: 'eagle', pal: { main: '#6a4a2e', light: '#f6f2ea', dark: '#3a2a1a', accent: '#f2b83a' }, paw: 'wing', pawRole: 'main',
      head: [42, 46, 19, 18], top: [42, 28], neck: 68, mouth: [44, 58],
      shapes: [BODY(), P('M20 76 Q42 66 64 76 L60 80 Q42 72 24 80 Z', 'light'), E(42, 46, 19, 18, 'light'), P('M33 52 Q42 45 54 50 Q52 63 40 65 Q43 58 33 52 Z', 'accent'),
        L('M40 58 Q46 58 52 54'), ...eyes(45, 8, 2.6), L('M27 39 L38 43 M57 39 L46 43')] },
    { id: 'boar', pal: { main: '#7a5a4a', light: '#c8a08a', dark: '#4a3228', accent: '#efe6d6' }, paw: 'hoof',
      head: [42, 46, 20, 18], top: [42, 29], neck: 70, mouth: [42, 62],
      shapes: [BODY(), ...PP('M28 35 L21 19 L37 30 Z'), P('M33 29 L35 22 L38 28 L40 20 L42 28 L44 20 L46 28 L49 22 L51 29 Z', 'dark'), E(42, 46, 20, 18),
        E(42, 57, 10, 7, 'light'), ...CC(38.5, 57, 2, 'nose'), ...PP('M33 61 Q28 55 29 50 Q32 56 35 59 Z', 'accent'), ...eyes(44, 8, 2.4)] },
  );

  // ---------- things
  // kind: hand (held; drawn around the grip at 0/0, which sits at the paw), top (worn on the head,
  // 0/0 = top of the head), neck (0/0 = centre of the neck), mouth (0/0 = mouth), reach (from the
  // paw to the mouth), float (on a string), ride (the animal sits in or on it), front (held with
  // both paws in front of the body), body (worn) and back (carried behind).
  const HAND = [74, 82];
  const ITEMS = [
    { id: 'marshmallow', kind: 'hand', pal: { main: '#fff6ee', light: '#ffd9c4', dark: '#9a6b3f', accent: '#e8b070' },
      s: () => [bar(0, 4, 8, -30, 2.4, 'dark'), P('M-2 -42 Q-2 -48 4 -48 L16 -48 Q22 -48 22 -42 L22 -30 Q22 -24 16 -24 L4 -24 Q-2 -24 -2 -30 Z'),
        P('M-2 -42 Q-2 -48 4 -48 L16 -48 Q22 -48 22 -42 Q12 -38 -2 -42 Z', 'accent'), E(6, -32, 3, 2, 'light')] },
    { id: 'kite', kind: 'float', pal: { main: '#e2557a', light: '#f5d04a', dark: '#5f98c4', accent: '#7ac46a' },
      s: () => [L('M74 82 Q86 60 72 44 Q62 34 80 26'), P('M80 4 L96 20 L80 40 L66 20 Z'), P('M80 4 L96 20 L80 20 Z', 'light'), P('M66 20 L80 20 L80 40 Z', 'dark'),
        L('M80 4 L80 40 M66 20 L96 20'), L('M80 40 Q76 48 82 54 Q88 60 84 66'), P('M78 46 L84 44 L82 50 Z', 'accent'), P('M83 56 L89 56 L86 61 Z', 'accent')] },
    { id: 'frisbee', kind: 'hand', pal: { main: '#ff7a3d', light: '#ffc29a', dark: '#c85a20' },
      s: () => [G('rotate(-20)', [E(4, -12, 19, 6.5), E(4, -13.5, 13, 3.6, 'light'), L('M-10 -10 Q4 -6 18 -10')])] },
    { id: 'lantern', kind: 'hand', pal: { main: '#4a4f57', light: '#ffe39a', accent: '#ff8a2a', dark: '#4a4f57' },
      s: () => [C(2, -26, 16, 'glow'), L('M-2 -40 Q-2 -47 2 -47 Q6 -47 6 -40'), P('M-6 -36 L10 -36 L6 -41 L-2 -41 Z', 'dark'),
        P('M-5 -36 L9 -36 L10 -16 L-6 -16 Z', 'light'), P('M2 -19 Q-4 -26 2 -33 Q8 -26 2 -19 Z', 'accent'), P('M-8 -16 L12 -16 L8 -11 L-4 -11 Z', 'dark'), L('M2 -11 L1 -4')] },
    { id: 'mitten', kind: 'hand', nopaw: true, pal: { main: '#d64545', light: '#fbf3df', dark: '#a83232', accent: '#f4d35e' },
      s: () => [P('M-9 4 L-10 -12 Q-10 -24 0 -24 Q9 -24 9 -12 L9 -9 Q14 -15 17 -10 Q18 -4 9 4 Z'), P('M-11 2 L11 2 L11 10 L-11 10 Z', 'light'),
        L('M-7 2 L-7 10 M-3 2 L-3 10 M1 2 L1 10 M5 2 L5 10'), P(star(-1, -12, 4.5, 2), 'accent')] },
    { id: 'taco', kind: 'hand', pal: { main: '#f2c14e', light: '#7ac46a', dark: '#c99a2e', accent: '#e04a3a', x1: '#8a5a34' },
      s: () => [P('M-14 -22 Q-10 -30 -6 -24 Q-2 -31 3 -24 Q7 -31 11 -24 Q15 -30 19 -24 Q23 -29 26 -22 Z', 'light'), C(-4, -24, 3, 'accent'), C(12, -25, 3, 'accent'), P('M-10 -22 L22 -22 L20 -20 L-8 -20 Z', 'x1'),
        P('M-14 -22 L26 -22 Q26 2 6 2 Q-14 2 -14 -22 Z'), L('M-8 -14 Q6 -6 20 -14')] },
    { id: 'toothbrush', kind: 'reach', pal: { main: '#5fa8d6', light: '#fbfbf8', dark: '#3f7fa8', accent: '#9ad8f0' },
      s: (a) => {
        const [mx, my] = a.mouth;
        const x1 = HAND[0], y1 = HAND[1], x2 = mx + 6, y2 = my + 1;
        const ang = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
        return [bar(x1, y1, x2, y2, 4.5), G(`translate(${x2} ${y2}) rotate(${ang.toFixed(1)})`, [P('M-2 -2.5 L8 -2.5 L8 -9 L-2 -9 Z', 'light'), L('M0 -2.5 L0 -9 M3 -2.5 L3 -9 M6 -2.5 L6 -9')]),
          C(x2 - 4, y2 + 3, 2.2, 'light'), C(x2 + 1, y2 + 5, 1.6, 'light')];
      } },
    { id: 'pretzel', kind: 'hand', pal: { main: '#b5713a', light: '#fbfbf8', dark: '#7a4a24' },
      s: () => [T('M6 -2 Q-14 -6 -12 -22 Q-8 -36 4 -28 Q16 -36 20 -22 Q22 -6 2 -2', 'main'), T('M-6 -10 L14 -26 M14 -10 L-6 -26', 'main'),
        C(-6, -22, 0.9, 'light'), C(16, -20, 0.9, 'light'), C(4, -4, 0.9, 'light'), C(10, -30, 0.9, 'light')] },
    { id: 'balloon', kind: 'float', pal: { main: '#e2557a', light: '#f7a8bd', dark: '#b8365a' },
      s: () => [L('M74 82 Q82 66 76 54 Q72 44 80 40'), E(80, 24, 12, 15), E(75, 18, 3, 5, 'light'), P('M78 39 L82 39 L80 42 Z', 'dark')] },
    { id: 'bathtub', kind: 'ride', pal: { main: '#fbfbf8', light: '#cfe6f5', dark: '#c9a43a', accent: '#f4d35e' },
      s: () => [C(14, 70, 4, 'light'), C(22, 64, 3, 'light'), C(66, 66, 5, 'light'), C(74, 72, 3.5, 'light'), C(58, 62, 2.5, 'light'),
        P('M6 76 L82 76 Q82 98 62 98 L26 98 Q6 98 6 76 Z'), P('M3 72 L85 72 L85 78 L3 78 Z'), P('M18 98 L14 100 L24 100 Z', 'dark'), P('M64 98 L60 100 L70 100 Z', 'dark'),
        E(70, 74, 5, 3.5, 'accent'), C(74, 70, 3, 'accent'), P('M76.5 70 L80 71 L76.5 72 Z', 'dark')] },
    { id: 'turnip', kind: 'hand', pal: { main: '#fbf3f6', light: '#7ac46a', dark: '#9a4a8a', accent: '#b96aa8' },
      s: () => [P('M2 -24 Q-6 -40 -2 -46 Q4 -40 4 -26 Z', 'light'), P('M6 -24 Q10 -42 18 -44 Q16 -34 8 -24 Z', 'light'), C(4, -12, 12),
        P('M-8 -14 Q-6 -24 4 -24 Q14 -24 16 -14 Q4 -18 -8 -14 Z', 'accent'), L('M4 0 L4 6')] },
    { id: 'bongo', kind: 'front', paws: [[26, 80], [58, 80]], pal: { main: '#c98d4a', light: '#f3e6cf', dark: '#8a5a2e', accent: '#d64545' },
      s: () => [P('M18 82 L38 82 L36 100 L20 100 Z'), P('M46 84 L66 84 L64 100 L48 100 Z'), P('M18 88 L38 88 M18 94 L38 94', 'accent'), L('M19 88 L37 88 M47 90 L65 90'),
        E(28, 82, 10, 3.5, 'light'), E(56, 84, 10, 3.5, 'light')] },
    { id: 'dumpling', kind: 'hand', pal: { main: '#fbf6ec', light: '#ffffff', dark: '#d9cdb8' },
      s: () => [P('M-13 -2 Q-14 -20 4 -24 Q22 -20 21 -2 Q4 3 -13 -2 Z'), L('M-6 -18 Q-2 -14 0 -21 Q3 -15 5 -22 Q8 -15 10 -21 Q13 -14 15 -18'), E(-2, -8, 3, 1.8, 'light')] },
    { id: 'flowerpot', kind: 'top', h: 33, pal: { main: '#d9814e', light: '#f4d35e', dark: '#a85a30', accent: '#e2557a', x1: '#7ac46a' },
      s: () => [L('M0 -14 L0 -24'), P('M0 -19 Q7 -23 9 -17 Q4 -15 0 -19 Z', 'x1'), ...[0, 72, 144, 216, 288].map((r) => G(`rotate(${r} 0 -27)`, [E(0, -32, 3, 4.2, 'accent')])), C(0, -27, 2.8, 'light'),
        P('M-11 -10 L11 -10 L8 4 L-8 4 Z'), P('M-13 -15 L13 -15 L13 -9 L-13 -9 Z', 'dark')] },
    { id: 'pineapple', kind: 'hand', pal: { main: '#f2c14e', light: '#7ac46a', dark: '#c98a2e', accent: '#4e9a4a' },
      s: () => [P('M4 -28 L-4 -44 L2 -36 L4 -48 L7 -36 L13 -44 L8 -28 Z', 'light'), E(4, -14, 10, 15), L('M-4 -24 L12 -4 M-6 -14 L8 2 M0 -28 L14 -14 M12 -24 L-4 -4 M14 -14 L0 2 M8 -28 L-6 -14')] },
    { id: 'ruler', kind: 'hand', pal: { main: '#f4d35e', light: '#fff1b8', dark: '#c9a43a' },
      s: () => [G('rotate(18)', [P('M-5 8 L-5 -52 L5 -52 L5 8 Z'), L('M-5 -46 L-1 -46 M-5 -40 L1 -40 M-5 -34 L-1 -34 M-5 -28 L1 -28 M-5 -22 L-1 -22 M-5 -16 L1 -16 M-5 -10 L-1 -10')])] },
    { id: 'paperclip', kind: 'hand', pal: { main: '#9aa7b8', light: '#d6dee3' },
      s: () => [T('M0 0 L0 -34 Q0 -41 6 -41 Q12 -41 12 -34 L12 -8 Q12 -3 8 -3 Q4 -3 4 -8 L4 -30', 'main')] },
    { id: 'waffle', kind: 'hand', pal: { main: '#e8b060', light: '#fff1b8', dark: '#b07a30', accent: '#f4d35e' },
      s: () => [G('rotate(-10 4 -14)', [P('M-12 -30 L20 -30 L20 2 L-12 2 Z'), L('M-4 -30 L-4 2 M4 -30 L4 2 M12 -30 L12 2 M-12 -22 L20 -22 M-12 -14 L20 -14 M-12 -6 L20 -6'),
        P('M0 -22 L8 -22 L8 -14 L0 -14 Z', 'accent'), P('M6 -18 L8 -14 L5 -10 Z', 'accent')])] },
    { id: 'banjo', kind: 'hand', pal: { main: '#8a5a34', light: '#e3b56b', accent: '#fbfbf8', dark: '#3a2a20' },
      s: () => [G('translate(-9 0)', [P('M15 -18 L27 -62 L31 -61 L19 -16 Z'), P('M26 -61 L28 -72 L33 -71 L31 -60 Z', 'dark'), C(11, -5, 14, 'light'), C(11, -5, 10.5, 'accent'),
        L('M9 4 L28 -61 M13 4 L30 -60'), P('M7 2 L16 2 L15 6 L8 6 Z', 'dark')])] },
    { id: 'tambourine', kind: 'hand', pal: { main: '#d64545', light: '#fbf3df', dark: '#a83232', accent: '#f2c14e' },
      s: () => [C(6, -16, 14), C(6, -16, 10.5, 'light'), ...[0, 60, 120, 180, 240, 300].map((r) => G(`rotate(${r} 6 -16)`, [E(6, -30, 3, 1.8, 'accent')])), L('M2 -18 Q6 -22 10 -18')] },
    { id: 'meatball', kind: 'hand', pal: { main: '#8a4a2e', light: '#b8b8c0', dark: '#5a2e1c', accent: '#d64545' },
      s: () => [bar(0, 4, 4, -20, 2.6, 'light'), P('M-1 -19 L9 -19 L9 -26 L7 -26 L7 -21 L5 -21 L5 -26 L3 -26 L3 -21 L1 -21 L1 -26 L-1 -26 Z', 'light'),
        C(4, -34, 9.5), P('M-4 -38 Q4 -46 12 -38 Q10 -34 4 -36 Q-2 -34 -4 -38 Z', 'accent'), C(1, -31, 1.2, 'dark'), C(8, -30, 1, 'dark')] },
    { id: 'sock', kind: 'top', h: 20, pal: { main: '#7ac4b8', light: '#fbfbf8', dark: '#4e9a8e', accent: '#e2557a' },
      s: () => [P('M-16 0 Q-15 -18 2 -19 Q16 -19 22 -10 Q31 -8 29 0 Q25 5 16 1 Z'), P('M22 -10 Q31 -8 29 0 Q25 5 18 1 Q22 -4 22 -10 Z', 'accent'),
        P('M-17 -1 L17 -1 L17 6 L-17 6 Z', 'light'), L('M-13 -1 L-13 6 M-7 -1 L-7 6 M-1 -1 L-1 6 M5 -1 L5 6 M11 -1 L11 6'), L('M-12 -10 L12 -12')] },
    { id: 'ukulele', kind: 'hand', pal: { main: '#8a5a34', light: '#e8b870', dark: '#3a2a20' },
      s: () => [G('translate(-6 2)', [P('M4 -18 L20 -52 L24 -50 L9 -16 Z'), P('M19 -52 L22 -60 L27 -58 L24 -50 Z', 'dark'),
        P('M-6 6 Q-17 2 -13 -8 Q-11 -14 -4 -14 Q-6 -22 2 -24 Q11 -24 11 -16 Q17 -12 15 -4 Q13 6 -6 6 Z', 'light'), C(1, -8, 3, 'dark'), L('M-2 2 L22 -52 M1 3 L24 -51')])] },
    { id: 'pumpkin', kind: 'hand', pal: { main: '#f08a24', light: '#ffc070', dark: '#b85a10', accent: '#4e9a4a' },
      s: () => [P('M3 -26 Q2 -32 6 -34 L8 -32 Q5 -30 6 -26 Z', 'accent'), E(4, -14, 15, 12), E(4, -14, 7, 12, 'light'), L('M4 -26 L4 -2 M-6 -24 Q-14 -14 -6 -4 M14 -24 Q22 -14 14 -4')] },
    { id: 'sponge', kind: 'hand', pal: { main: '#f4d35e', light: '#fff1b8', dark: '#c9a43a', accent: '#4e9a4a' },
      s: () => [G('rotate(-12 4 -12)', [P('M-10 -26 L18 -26 L18 2 L-10 2 Z'), P('M-10 -30 L18 -30 L18 -24 L-10 -24 Z', 'accent'),
        C(-4, -18, 2, 'dark'), C(8, -16, 2.5, 'dark'), C(2, -8, 1.8, 'dark'), C(13, -6, 1.6, 'dark'), C(-5, -4, 1.4, 'dark')])] },
    { id: 'tractor', kind: 'ride', pal: { main: '#d64545', light: '#cfe6f5', dark: '#2f2b2b', accent: '#f4d35e' },
      s: () => [P('M64 62 L66 46 L70 46 L68 62 Z', 'dark'), P('M10 74 L80 74 L84 90 L8 90 Z'), P('M58 66 L78 66 L80 74 L58 74 Z'), L('M64 66 L64 74'),
        C(24, 88, 12, 'dark'), C(24, 88, 5, 'accent'), C(74, 92, 7.5, 'dark'), C(74, 92, 3, 'accent')] },
    { id: 'sweater', kind: 'body', pal: { main: '#6b8fd6', light: '#c9d8f5', dark: '#3f5fa8', accent: '#f4d35e' },
      s: () => [P('M12 100 Q14 76 42 71 Q70 76 72 100 Z'), P('M29 74 Q42 81 55 74 L56 79 Q42 86 28 79 Z', 'light'),
        P('M16 90 L22 85 L28 90 L34 85 L40 90 L46 85 L52 90 L58 85 L64 90 L70 85 L71 90 L64 95 L58 90 L52 95 L46 90 L40 95 L34 90 L28 95 L22 90 L16 95 Z', 'accent')] },
    { id: 'teapot', kind: 'hand', pal: { main: '#5f98c4', light: '#a9d3ee', accent: '#fbfbf8', dark: '#3f6f94' },
      s: () => [L('M-8 -22 Q-18 -20 -10 -8'), P('M18 -18 Q26 -20 27 -32 L23 -32 Q22 -22 17 -22 Z'), P('M-10 -12 Q-12 -28 4 -30 Q20 -28 18 -12 Q16 -2 4 -2 Q-8 -2 -10 -12 Z'),
        P('M-4 -28 Q4 -36 12 -28 Z', 'light'), C(4, -35, 2.5, 'light'), C(-1, -16, 2, 'accent'), C(8, -13, 2, 'accent'), C(4, -22, 1.6, 'accent')] },
    { id: 'coconut', kind: 'hand', pal: { main: '#8a5a34', light: '#fbf6ec', dark: '#5a3a20', accent: '#e2557a', x1: '#7ac4b8' },
      s: () => [T('M8 -12 L18 -40', 'accent'), P('M14 -38 Q22 -48 30 -38 Z', 'x1'), L('M22 -42 L18 -40'),
        P('M-12 -12 Q-12 6 4 6 Q20 6 20 -12 Z'), E(4, -12, 16, 4, 'light'), L('M-6 -4 L-4 0 M8 -2 L10 2 M14 -6 L16 -2')] },
    { id: 'noodle', kind: 'mouth', pal: { main: '#f4d58a', light: '#fff1c8', dark: '#c9a43a' },
      s: () => [T('M-2 0 Q-6 8 0 14 Q6 20 0 26 Q-4 30 0 34', 'main'), T('M3 0 Q8 8 4 14', 'main')] },
    { id: 'accordion', kind: 'front', paws: [[18, 82], [66, 82]], pal: { main: '#d64545', light: '#fbf3df', dark: '#a83232', accent: '#2f2b2b' },
      s: () => [P('M28 78 L32 76 L36 78 L40 76 L44 78 L48 76 L52 78 L56 76 L56 98 L52 96 L48 98 L44 96 L40 98 L36 96 L32 98 L28 96 Z', 'light'),
        L('M32 76 L32 98 M36 78 L36 96 M40 76 L40 98 M44 78 L44 96 M48 76 L48 98 M52 78 L52 96'),
        P('M16 74 L28 74 L28 100 L16 100 Z'), P('M56 74 L68 74 L68 100 L56 100 Z'), C(20, 80, 1.3, 'light'), C(24, 84, 1.3, 'light'), C(20, 88, 1.3, 'light'),
        C(64, 80, 1.3, 'accent'), C(60, 84, 1.3, 'accent'), C(64, 88, 1.3, 'accent')] },
    { id: 'kettle', kind: 'hand', pal: { main: '#e07a5a', light: '#fbfbf8', dark: '#2f2b2b', accent: '#9ad0f0' },
      s: () => [P('M-10 4 L-8 -24 L12 -24 L15 4 Z'), P('M-8 -24 L-14 -30 L-13 -34 L-6 -28 Z'), P('M12 -20 Q22 -20 22 -8 Q22 0 14 -1 L14 -5 Q18 -5 18 -9 Q18 -16 12 -16 Z', 'dark'),
        P('M-12 4 L17 4 L17 8 L-12 8 Z', 'dark'), P('M-4 -18 L2 -18 L2 -4 L-4 -4 Z', 'accent'), L('M10 -28 Q12 -34 8 -38 M4 -28 Q6 -32 3 -36')] },
    { id: 'muffin', kind: 'hand', pal: { main: '#9a6038', light: '#f7c8d0', dark: '#6a3a20', accent: '#6b3fa0' },
      s: () => [P('M-9 2 L-12 -14 L14 -14 L11 2 Z', 'light'), L('M-6 -14 L-5 2 M0 -14 L0 2 M6 -14 L5 2'),
        P('M-15 -14 Q-17 -27 -5 -27 Q1 -35 9 -27 Q21 -27 17 -14 Z'), C(-4, -21, 1.8, 'accent'), C(5, -25, 1.8, 'accent'), C(10, -18, 1.6, 'accent')] },
    { id: 'cheese', kind: 'hand', pal: { main: '#f5c842', light: '#ffe58a', dark: '#c99a1e' },
      s: () => [P('M-13 2 L23 2 L23 -18 Z'), P('M-13 2 L23 -18 L17 -24 L-17 -2 Z', 'light'), C(15, -4, 2.6, 'dark'), C(19, -11, 1.8, 'dark'), C(6, -1, 1.6, 'dark'), C(6, -12, 1.4, 'dark')] },
    { id: 'kazoo', kind: 'mouth', pal: { main: '#e2557a', light: '#f7a8bd', dark: '#b8365a', accent: '#f4d35e' },
      s: () => [P('M2 -3 L20 -5 L22 0 L20 5 L2 3 Z'), C(11, -5, 3, 'accent'), L('M24 -6 L28 -8 M24 0 L29 0 M24 6 L28 8')] },
    { id: 'marble', kind: 'hand', pal: { main: '#5fa8d6', light: '#d6f0fa', dark: '#3f7fa8', accent: '#e2557a' },
      s: () => [C(4, -9, 9.5), P('M-3 -12 Q4 -2 11 -10 Q6 -4 -1 -6 Z', 'accent'), P('M-2 -14 Q4 -20 10 -14', 'light'), C(0, -14, 2, 'white')] },
    { id: 'postcard', kind: 'hand', pal: { main: '#fbf6ec', light: '#9ad0f0', dark: '#c9b89a', accent: '#e2557a' },
      s: () => [G('rotate(-14 6 -14)', [P('M-12 -30 L24 -30 L24 -2 L-12 -2 Z'), L('M6 -26 L6 -6 M-9 -22 L3 -22 M-9 -16 L3 -16 M-9 -10 L1 -10 M9 -14 L21 -14 M9 -9 L21 -9'),
        P('M14 -27 L21 -27 L21 -19 L14 -19 Z', 'accent'), P('M16 -25 L19 -25 L19 -21 L16 -21 Z', 'light')])] },
    { id: 'domino', kind: 'hand', pal: { main: '#fbfbf8', light: '#ffffff', dark: '#2f2b2b' },
      s: () => [G('rotate(12 2 -14)', [P('M-6 4 L-6 -32 Q-6 -36 -2 -36 L10 -36 Q14 -36 14 -32 L14 4 Q14 8 10 8 L-2 8 Q-6 8 -6 4 Z'), L('M-6 -14 L14 -14'),
        C(4, -25, 1.8, 'dark'), C(0, -30, 1.6, 'dark'), C(8, -20, 1.6, 'dark'), C(0, -6, 1.6, 'dark'), C(8, -6, 1.6, 'dark'), C(0, 1, 1.6, 'dark'), C(8, 1, 1.6, 'dark')])] },
    { id: 'popcorn', kind: 'hand', pal: { main: '#fbfbf8', light: '#fff4c8', dark: '#c9a43a', accent: '#e04a3a' },
      s: () => [C(-6, -26, 5, 'light'), C(2, -30, 5.5, 'light'), C(10, -27, 5, 'light'), C(16, -24, 4, 'light'), C(-2, -22, 4.5, 'light'), C(8, -22, 4.5, 'light'),
        P('M-11 4 L-14 -22 L18 -22 L15 4 Z'), P('M-7 4 L-8 -22 L-2 -22 L-1 4 Z', 'accent'), P('M5 4 L6 -22 L12 -22 L10 4 Z', 'accent')] },
    { id: 'rocket', kind: 'ride', pal: { main: '#eef0f5', light: '#9ad0f0', dark: '#c8ccd6', accent: '#e04a3a', x1: '#f4a62a' },
      s: () => [P('M10 88 Q-2 80 -2 88 Q-2 96 10 88 Z', 'x1'), P('M10 86 Q2 84 2 88 Q2 92 10 90 Z', 'accent'),
        P('M22 78 L12 70 L18 80 Z', 'accent'), P('M22 98 L12 106 L18 96 Z', 'accent'),
        P('M10 88 Q12 78 26 78 L66 78 Q86 80 96 88 Q86 96 66 98 L26 98 Q12 98 10 88 Z'), P('M76 80 Q90 82 96 88 Q90 94 76 96 Z', 'accent'),
        C(62, 88, 5, 'light'), C(46, 88, 3.5, 'light')] },
    { id: 'suitcase', kind: 'hand', pal: { main: '#b5713a', light: '#e8c890', dark: '#7a4a24', accent: '#e2557a', x1: '#5fa8d6' },
      s: () => [G('translate(-8 0)', [P('M6 -40 L6 -46 Q6 -49 9 -49 L15 -49 Q18 -49 18 -46 L18 -40', 'dark'), L('M6 -40 L6 -46 Q6 -49 9 -49 L15 -49 Q18 -49 18 -46 L18 -40'),
        P('M-4 -40 Q-4 -42 -2 -42 L26 -42 Q28 -42 28 -40 L28 -6 Q28 -4 26 -4 L-2 -4 Q-4 -4 -4 -6 Z'), L('M4 -42 L4 -4 M20 -42 L20 -4'),
        C(12, -30, 4, 'accent'), P('M8 -16 L16 -18 L18 -12 L10 -10 Z', 'x1')])] },
    { id: 'umbrella', kind: 'hand', pal: { main: '#4d7bd6', light: '#9cb9ee', accent: '#4d7bd6', dark: '#3559a8' },
      s: () => [L('M0 -70 L0 -2 M0 -70 L0 -75'), P('M-24 -52 Q-22 -72 0 -72 Q22 -72 24 -52 Q16 -56 8 -52 Q0 -56 -8 -52 Q-16 -56 -24 -52 Z'),
        P('M0 -72 Q-4 -64 -8 -52 Q-4 -54 0 -53 Z', 'light'), L('M0 -72 L8 -52'), L('M0 -2 Q0 4 -4 4')] },
    { id: 'donut', kind: 'hand', pal: { main: '#e0a868', light: '#f7a8bd', dark: '#b07a30', accent: '#6b3fa0', x1: '#5fa8d6' },
      s: () => [C(4, -12, 13), P('M-8 -14 Q-8 -24 4 -24 Q16 -24 16 -14 Q14 -8 12 -12 Q10 -6 6 -10 Q2 -6 -2 -10 Q-6 -6 -8 -14 Z', 'light'), C(4, -13, 4, 'hole'),
        bar(-4, -18, -2, -16, 1.2, 'accent'), bar(8, -21, 10, -20, 1.2, 'x1'), bar(12, -15, 13, -17, 1.2, 'accent'), bar(0, -21, 2, -22, 1.2, 'x1')] },
    { id: 'teaspoon', kind: 'hand', pal: { main: '#c8ccd6', light: '#eef0f5', dark: '#9aa0ab' },
      s: () => [G('rotate(14)', [P('M-1.6 6 L-1.6 -30 L1.6 -30 L1.6 6 Z'), E(0, -38, 5, 8), E(-1.5, -40, 1.6, 4, 'light')])] },
    { id: 'biscuit', kind: 'hand', pal: { main: '#e8b870', light: '#f6d8a0', dark: '#b07a30' },
      s: () => [G('rotate(-8 4 -12)', [P(star(4, -12, 15, 13.2, 14, 0)), P('M-6 -22 L14 -22 L14 -2 L-6 -2 Z', 'light'),
        C(-1, -17, 1, 'dark'), C(4, -17, 1, 'dark'), C(9, -17, 1, 'dark'), C(-1, -7, 1, 'dark'), C(4, -7, 1, 'dark'), C(9, -7, 1, 'dark')])] },
    { id: 'burrito', kind: 'hand', pal: { main: '#f0d9a8', light: '#c8ccd6', dark: '#c9a86a', accent: '#7ac46a', x1: '#e04a3a' },
      s: () => [G('rotate(24)', [P('M-8 -36 Q-8 -42 0 -42 Q8 -42 8 -36 L8 6 L-8 6 Z'), E(0, -38, 7, 3.5, 'accent'), C(-2, -39, 1.8, 'x1'), C(3, -38, 1.5, 'x1'),
        P('M-9 -10 L9 -10 L9 8 Q0 10 -9 8 Z', 'light'), L('M-8 -26 L8 -20 M-8 -18 L8 -12')])] },
    { id: 'avocado', kind: 'hand', pal: { main: '#4e8a3a', light: '#d6ec9a', dark: '#2e5a24', accent: '#8a5a34' },
      s: () => [P('M4 -36 Q-2 -36 -4 -26 Q-14 -16 -10 -4 Q-4 6 6 6 Q16 6 20 -4 Q24 -16 14 -26 Q12 -36 4 -36 Z'),
        P('M4 -31 Q0 -31 -1 -24 Q-9 -16 -6 -6 Q-2 2 6 2 Q14 2 16 -6 Q19 -16 11 -24 Q9 -31 4 -31 Z', 'light'), C(5, -8, 6.5, 'accent'), E(3, -10, 2, 1.4, 'white')] },
    { id: 'bowtie', kind: 'neck', pal: { main: '#d64545', light: '#fbfbf8', dark: '#a83232' },
      s: () => [P('M-3 0 L-16 -7 L-16 9 L-3 3 Z'), P('M3 0 L16 -7 L16 9 L3 3 Z'), P('M-3 -2 L3 -2 L3 5 L-3 5 Z', 'dark'),
        C(-11, 1, 1.4, 'light'), C(-7, -2, 1.1, 'light'), C(-8, 5, 1.1, 'light'), C(11, 1, 1.4, 'light'), C(7, -2, 1.1, 'light'), C(8, 5, 1.1, 'light')] },
    { id: 'trombone', kind: 'hand', pal: { main: '#f2c14e', light: '#fff1b8', dark: '#c99a2e' },
      s: () => [G('translate(-5 0)', [T('M-4 6 L-4 -44 Q-4 -50 2 -50 Q8 -50 8 -44 L8 -6', 'main'), T('M2 -6 L2 -36', 'main'), T('M-4 -10 L8 -10', 'main'),
        P('M6 -8 L20 -30 Q26 -28 26 -22 L10 -4 Z'), E(23, -26, 4, 6, 'light')])] },
    { id: 'saucepan', kind: 'top', h: 17, pal: { main: '#c8ccd6', light: '#eef0f5', dark: '#2f2b2b' },
      s: () => [P('M15 -2 L36 -9 L37 -4 L16 3 Z', 'dark'), P('M-15 4 L-13 -12 Q0 -16 13 -12 L15 4 Z'), P('M-17 1 L17 1 L17 6 L-17 6 Z'), P('M-9 -10 Q-4 -12 0 -11 L-1 -2 L-10 -2 Z', 'light')] },
    { id: 'backpack', kind: 'back', pal: { main: '#e2a03a', light: '#f6d28a', dark: '#a8701e', accent: '#5a3a20' },
      under: () => [P('M54 66 Q54 56 64 56 L78 56 Q86 56 86 66 L86 94 L54 94 Z'), P('M60 72 L82 72 L82 88 L60 88 Z', 'light'), L('M60 76 L82 76'), C(71, 80, 1.6, 'accent')],
      s: () => [P('M52 70 L58 68 L60 100 L54 100 Z', 'accent'), P('M26 72 L32 70 L30 100 L24 100 Z', 'accent')] },
    { id: 'pancake', kind: 'hand', pal: { main: '#e8b060', light: '#fbfbf8', dark: '#b07a30', accent: '#f4d35e', x1: '#a85a20' },
      s: () => [E(4, -2, 17, 4.5, 'light'), E(4, -7, 13, 3.6), E(4, -12, 13, 3.6), E(4, -17, 13, 3.6), P('M0 -22 L8 -22 L8 -18 L0 -18 Z', 'accent'),
        P('M-6 -19 Q4 -24 14 -19 Q16 -14 14 -10 Q12 -14 10 -15 Q6 -12 4 -16 Q0 -13 -2 -16 Q-6 -14 -6 -19 Z', 'x1')] },
    { id: 'xylophone', kind: 'front', paws: [[22, 76], [62, 76]], pal: { main: '#8a5a34', light: '#e2557a', dark: '#5a3a20', x1: '#f08a24', x2: '#f4d35e', x3: '#7ac46a', x4: '#5fa8d6', x5: '#9b59d0' },
      s: () => [P('M14 86 L70 82 L70 86 L14 90 Z'), P('M14 96 L70 92 L70 96 L14 100 Z'),
        P('M16 78 L23 78 L23 100 L16 100 Z', 'light'), P('M25 79 L32 79 L32 99 L25 99 Z', 'x1'), P('M34 80 L41 80 L41 98 L34 98 Z', 'x2'),
        P('M43 81 L50 81 L50 97 L43 97 Z', 'x3'), P('M52 82 L59 82 L59 96 L52 96 Z', 'x4'), P('M61 83 L68 83 L68 95 L61 95 Z', 'x5'),
        bar(22, 76, 30, 64, 1.8, 'dark'), C(31, 63, 2.5, 'x2'), bar(62, 76, 54, 64, 1.8, 'dark'), C(53, 63, 2.5, 'x2')] },
    { id: 'pillow', kind: 'front', paws: [[22, 80], [62, 80]], pal: { main: '#9ad0f0', light: '#d6f0fa', dark: '#5fa8d6', accent: '#fbfbf8' },
      s: () => [P('M18 76 Q42 72 66 76 Q70 88 66 100 L18 100 Q14 88 18 76 Z'), P('M18 76 L13 72 L20 74 Z'), P('M66 76 L71 72 L64 74 Z'),
        L('M26 84 Q42 90 58 84'), C(42, 88, 1.5, 'dark'), P(star(32, 94, 3, 1.4), 'accent'), P(star(54, 94, 3, 1.4), 'accent')] },
    { id: 'beanie', kind: 'top', h: 25, pal: { main: '#e2557a', light: '#fbfbf8', dark: '#b8365a' },
      s: () => [C(0, -19, 5, 'light'), P('M-17 4 Q-17 -16 0 -16 Q17 -16 17 4 Z'), L('M-8 -12 L-9 0 M0 -16 L0 0 M8 -12 L9 0'), P('M-18 -1 L18 -1 L18 6 L-18 6 Z', 'dark')] },
    { id: 'ladle', kind: 'hand', pal: { main: '#c8ccd6', light: '#eef0f5', dark: '#9aa0ab', accent: '#e07a3a' },
      s: () => [bar(0, 6, 6, -36, 3, 'main'), P('M-4 -38 Q-4 -28 6 -28 Q16 -28 16 -38 Z'), E(6, -38, 10, 2.6, 'accent'), L('M10 -44 Q12 -48 9 -52')] },
    { id: 'slipper', kind: 'hand', pal: { main: '#f7a8bd', light: '#fbfbf8', dark: '#9a5a6a', accent: '#e2557a' },
      s: () => [G('translate(-5 0)', [G('rotate(-16 4 -10)', [P('M-14 -2 Q-16 -12 -6 -12 L14 -12 Q26 -10 26 -2 Z', 'dark'), P('M-12 -4 Q-14 -18 0 -20 Q12 -20 22 -8 Q24 -4 20 -4 Z'),
        E(-4, -22, 3, 7, 'light'), E(4, -22, 3, 7, 'light'), C(-1, -14, 1.2, 'eye'), C(5, -14, 1.2, 'eye'), C(2, -11, 1.3, 'accent')])])] },
    { id: 'radish', kind: 'hand', pal: { main: '#e04a6a', light: '#7ac46a', dark: '#b8304a', accent: '#fbfbf8' },
      s: () => [P('M2 -22 Q-6 -36 -2 -42 Q4 -36 4 -24 Z', 'light'), P('M5 -22 Q10 -38 18 -40 Q16 -30 7 -22 Z', 'light'),
        C(4, -12, 10), P('M-2 -4 Q4 2 10 -4 Q8 4 4 10 Q0 4 -2 -4 Z', 'accent'), E(0, -15, 2, 3, 'light')] },
    { id: 'bucket', kind: 'top', h: 27, pal: { main: '#5fa8d6', light: '#9ad0f0', dark: '#3f7fa8' },
      s: () => [L('M-14 0 Q-20 -24 0 -26'), P('M-14 4 L-11 -16 L11 -16 L14 4 Z'), P('M-15 1 L15 1 L15 6 L-15 6 Z', 'dark'), P('M-6 -14 L-3 -14 L-4 0 L-8 0 Z', 'light')] },
    { id: 'bagpipe', kind: 'hand', pal: { main: '#d64545', light: '#2f6a3a', dark: '#a83232', accent: '#3a2a20', x1: '#f4d35e' },
      s: () => [T('M-6 -14 L-14 -44', 'accent'), T('M0 -16 L-4 -50', 'accent'), T('M6 -14 L8 -40', 'accent'), C(-14, -45, 2, 'x1'), C(-4, -51, 2, 'x1'), C(8, -41, 2, 'x1'),
        E(0, -6, 14, 11), L('M-12 -10 L12 -10 M-13 -2 L13 -2 M-6 -16 L-6 4 M6 -16 L6 4'), T('M10 2 L18 14', 'accent')] },
    { id: 'lamp', kind: 'hand', pal: { main: '#2f6a8a', light: '#ffe39a', dark: '#1d4a62', accent: '#fff6c8' },
      s: () => [C(4, -20, 18, 'glow'), E(4, 0, 10, 3), bar(4, 0, 4, -26, 2.5), P('M-8 -26 L16 -26 L11 -42 L-3 -42 Z', 'light'), E(4, -26, 12, 2, 'accent')] },
    { id: 'cowbell', kind: 'neck', pal: { main: '#f2c14e', light: '#fff1b8', dark: '#c99a2e', accent: '#8a5a34' },
      s: () => [P('M-21 -1 Q0 6 21 -1 L22 4 Q0 11 -22 4 Z', 'accent'), P('M-6 6 L6 6 L10 20 L-10 20 Z'), P('M-10 20 L10 20 L10 22 L-10 22 Z', 'dark'), C(0, 23, 2.2, 'dark'), P('M-3 9 L-1 9 L-3 17 L-5 17 Z', 'light')] },
    { id: 'broom', kind: 'hand', pal: { main: '#9b6b3f', light: '#e9c46a', accent: '#b04a3a', dark: '#7a522e' },
      s: () => [G('translate(-6 6) scale(.9)', [P('M-8 18 L16 -60 L20 -59 L-4 18 Z'), P('M14 -56 Q6 -72 11 -81 L27 -79 Q29 -68 23 -53 Z', 'light'),
        L('M16 -74 L18 -57 M20 -76 L20 -55 M24 -75 L22 -56'), P('M13 -57 L24 -54 L23 -49 L12 -52 Z', 'accent')])] },
    { id: 'skateboard', kind: 'hand', pal: { main: '#6b3fa0', light: '#f4d35e', dark: '#2f2b2b', accent: '#e2557a' },
      s: () => [G('rotate(10)', [P('M-6 8 L-6 -40 Q-6 -48 2 -48 Q10 -48 10 -40 L10 8 Q10 16 2 16 Q-6 16 -6 8 Z'), P('M-6 -22 L10 -30 L10 -24 L-6 -16 Z', 'light'),
        P(star(2, -36, 4, 1.8), 'accent'), C(12, -36, 2.6, 'dark'), C(12, 4, 2.6, 'dark')])] },
    { id: 'cactus', kind: 'hand', pal: { main: '#4e9a4a', light: '#9ad07a', dark: '#2e6a2e', accent: '#d9814e', x1: '#e2557a' },
      s: () => [P('M-1 -10 L-1 -40 Q-1 -46 4 -46 Q9 -46 9 -40 L9 -10 Z'), P('M-1 -26 L-6 -26 Q-10 -26 -10 -30 L-10 -36 Q-10 -39 -7 -39 Q-4 -39 -4 -36 L-4 -32 L-1 -32 Z'),
        P('M9 -22 L14 -22 Q17 -22 17 -26 L17 -32 Q17 -35 14 -35 Q11 -35 11 -32 L11 -28 L9 -28 Z'), C(4, -47, 2.6, 'x1'),
        L('M2 -40 L1 -42 M6 -34 L7 -36 M2 -24 L1 -26 M6 -18 L7 -20'), P('M-7 -10 L15 -10 L12 4 L-4 4 Z', 'accent'), P('M-9 -13 L17 -13 L17 -9 L-9 -9 Z', 'accent')] },
    { id: 'potato', kind: 'hand', pal: { main: '#c9a06a', light: '#e8c890', dark: '#8a6a3a', accent: '#e9a3a0' },
      s: () => [G('rotate(-10 4 -12)', [P('M-10 -10 Q-12 -24 2 -26 Q16 -28 18 -16 Q20 -2 6 2 Q-8 4 -10 -10 Z'), C(0, -15, 1.4, 'eye'), C(9, -16, 1.4, 'eye'),
        L('M2 -10 Q4.5 -8 7 -10'), C(-5, -5, 0.9, 'dark'), C(13, -6, 0.9, 'dark'), C(6, -23, 0.9, 'dark'), E(-3, -11, 1.8, 1.2, 'blush'), E(12, -12, 1.8, 1.2, 'blush')])] },
    { id: 'sandwich', kind: 'hand', pal: { main: '#f0d9a8', light: '#7ac46a', dark: '#c9a06a', accent: '#e04a3a', x1: '#f4d35e' },
      s: () => [P('M-12 -6 L22 -6 L4 -32 Z', 'dark'), P('M-14 -4 L24 -4 L22 -8 L-12 -8 Z', 'x1'), P('M-15 -2 Q-12 -6 -9 -3 Q-6 -7 -2 -3 Q2 -7 6 -3 Q10 -7 14 -3 Q18 -7 22 -3 Q24 -5 25 -2 Z', 'light'),
        P('M-6 -2 L2 -2 L2 1 L-6 1 Z', 'accent'), P('M8 -2 L16 -2 L16 1 L8 1 Z', 'accent'), P('M-14 1 L24 1 L24 5 L-14 5 Z')] },
    { id: 'scooter', kind: 'ride', paws: [[74, 66]], pal: { main: '#5fa8d6', light: '#d6f0fa', dark: '#2f2b2b', accent: '#e2557a' },
      s: () => [P('M10 90 L72 90 L72 95 L10 95 Z'), bar(70, 93, 76, 66, 3.2), P('M68 64 L84 64 L84 68 L68 68 Z', 'accent'),
        C(16, 96, 4.5, 'dark'), C(70, 96, 4.5, 'dark'), C(16, 96, 1.6, 'light'), C(70, 96, 1.6, 'light')] },
    { id: 'plunger', kind: 'hand', pal: { main: '#b5713a', light: '#f08a8a', dark: '#c84040' },
      s: () => [bar(-2, 8, 6, -32, 3), P('M-6 -30 Q-4 -46 10 -44 Q20 -42 18 -28 Z', 'dark'), E(6, -29, 12, 3, 'dark'), P('M0 -40 Q4 -44 8 -42', 'light')] },
    { id: 'eraser', kind: 'hand', pal: { main: '#f7a8bd', light: '#fbd0dc', dark: '#c87890', accent: '#5f7fd6' },
      s: () => [G('rotate(-18 4 -10)', [P('M-10 -18 L18 -18 L18 -2 L-10 -2 Z'), P('M-10 -18 L-6 -22 L22 -22 L18 -18 Z', 'light'), P('M18 -18 L22 -22 L22 -6 L18 -2 Z', 'dark'),
        P('M2 -18 L10 -18 L10 -2 L2 -2 Z', 'accent'), P('M2 -18 L6 -22 L14 -22 L10 -18 Z', 'accent')])] },
    { id: 'toaster', kind: 'hand', pal: { main: '#c8ccd6', light: '#eef0f5', dark: '#2f2b2b', accent: '#e8b060' },
      s: () => [P('M0 -38 L8 -38 L8 -26 L0 -26 Z', 'accent'), P('M12 -36 L20 -36 L20 -26 L12 -26 Z', 'accent'),
        P('M-4 -28 Q-4 -32 0 -32 L22 -32 Q26 -32 26 -28 L26 -2 L-4 -2 Z'), L('M0 -30 L8 -30 M12 -30 L20 -30'), P('M-6 -2 L28 -2 L28 2 L-6 2 Z', 'dark'),
        P('M26 -20 L30 -20 L30 -16 L26 -16 Z', 'dark'), E(8, -16, 5, 3, 'light')] },
    { id: 'pencil', kind: 'hand', pal: { main: '#f4c430', light: '#f0d9a8', dark: '#2f2b2b', accent: '#f7a8bd', x1: '#c8ccd6' },
      s: () => [G('rotate(16)', [P('M-3 10 L-3 -40 L3 -40 L3 10 Z'), L('M0 10 L0 -40'), P('M-3 -40 L0 -50 L3 -40 Z', 'light'), P('M-1 -46 L0 -50 L1 -46 Z', 'dark'),
        P('M-3 10 L3 10 L3 14 L-3 14 Z', 'x1'), P('M-3 14 L3 14 L3 18 Q0 20 -3 18 Z', 'accent')])] },
    { id: 'shovel', kind: 'hand', pal: { main: '#9b6b3f', light: '#d6dee3', dark: '#9aa7b0' },
      s: () => [bar(-8, 16, 8, -40, 3.2), P('M-12 18 L-4 18 L-4 22 L-12 22 Z', 'dark'), P('M2 -40 Q0 -54 10 -62 Q20 -54 16 -38 Z', 'light'), L('M8 -40 L10 -56')] },
    { id: 'teacup', kind: 'hand', pal: { main: '#fbfbf8', light: '#9ad0f0', dark: '#5fa8d6', accent: '#b07a40' },
      s: () => [L('M0 -20 Q-3 -25 0 -29 M6 -20 Q3 -25 6 -29'), E(4, 0, 15, 3.6, 'light'), P('M-7 -2 L-8 -15 L16 -15 L15 -2 Q4 2 -7 -2 Z'),
        L('M15 -12 Q22 -12 21 -7 Q20 -3 14 -4'), E(4, -15, 12, 2.6, 'accent'), C(4, -8, 2, 'dark')] },
  ];

  ITEMS.push(
    { id: 'hairbrush', kind: 'hand', pal: { main: '#b5713a', light: '#f7a8bd', dark: '#2f2b2b' },
      s: () => [G('rotate(14)', [P('M-2 6 L-2 -22 L4 -22 L4 6 Z'), E(1, -34, 9, 13), E(1, -34, 6.5, 10, 'light'),
        ...[-38, -32, -26].flatMap((y) => [C(-2, y, 0.9, 'dark'), C(1, y - 3, 0.9, 'dark'), C(4, y, 0.9, 'dark')])])] },
    { id: 'doormat', kind: 'ride', pal: { main: '#c98a4a', light: '#e8c890', dark: '#8a5a2e', accent: '#d64545' },
      s: () => [P('M2 86 L82 86 L96 100 L-12 100 Z'), P('M8 89 L76 89 L84 97 L0 97 Z', 'light'), L('M14 89 L10 97 M26 89 L24 97 M38 89 L37 97 M50 89 L51 97 M62 89 L64 97 M72 89 L76 97'),
        P(star(42, 93, 3.4, 1.6), 'accent')] },
    { id: 'clock', kind: 'hand', pal: { main: '#d64545', light: '#fbf6ec', dark: '#2f2b2b', accent: '#f2c14e' },
      s: () => [C(-4, -32, 5, 'accent'), C(14, -32, 5, 'accent'), L('M-1 -28 L1 -25 M11 -28 L9 -25'), L('M-2 -2 L-5 4 M12 -2 L15 4'), C(5, -14, 13),
        C(5, -14, 10, 'light'), L('M5 -14 L5 -21 M5 -14 L10 -11'), C(5, -14, 1.2, 'dark'), C(5, -22, 0.8, 'dark'), C(5, -6, 0.8, 'dark'), C(-3, -14, 0.8, 'dark'), C(13, -14, 0.8, 'dark')] },
    { id: 'yoyo', kind: 'hand', pal: { main: '#3a7ac8', light: '#f2c14e', dark: '#1d4a8a' },
      s: () => [L('M0 -4 Q12 -16 14 -30'), C(16, -38, 9), C(16, -38, 4, 'light'), C(16, -38, 1.4, 'dark')] },
    { id: 'croissant', kind: 'hand', pal: { main: '#e0a050', light: '#f6d090', dark: '#a8682a' },
      s: () => [P('M-14 -6 Q-12 -28 6 -30 Q24 -28 26 -6 Q20 -14 14 -12 Q10 -22 6 -22 Q2 -22 -2 -12 Q-8 -14 -14 -6 Z'),
        L('M-2 -12 Q0 -22 6 -22 M14 -12 Q12 -22 6 -22 M-8 -13 Q-6 -24 2 -27 M20 -13 Q18 -24 10 -27'), E(6, -26, 3, 1.5, 'light')] },
    { id: 'blanket', kind: 'body', pal: { main: '#c85a4a', light: '#f2c14e', dark: '#8a3a2a', accent: '#f6efe0' },
      s: () => [P('M10 100 Q10 78 26 72 Q42 80 58 72 Q74 78 74 100 Z'), L('M18 100 L22 78 M30 100 L32 76 M42 100 L42 78 M54 100 L52 76 M66 100 L62 78'),
        P('M12 86 Q42 94 72 86 L72 90 Q42 98 12 90 Z', 'light'), P('M26 72 Q42 82 58 72 L56 78 Q42 86 28 78 Z', 'accent')] },
    { id: 'rake', kind: 'hand', pal: { main: '#9b6b3f', light: '#c8ccd6', dark: '#6a6c74', accent: '#e07a3a' },
      s: () => [bar(-6, 16, 10, -46, 3), P('M-6 -46 L26 -54 L27 -50 L-5 -42 Z', 'light'), L('M-4 -43 L-6 -36 M2 -45 L0 -38 M8 -46 L6 -39 M14 -48 L12 -41 M20 -49 L18 -42 M26 -51 L24 -44'),
        P('M20 -64 Q28 -66 30 -58 Q24 -56 20 -64 Z', 'accent')] },
    { id: 'wheelbarrow', kind: 'ride', paws: [[16, 80]], pal: { main: '#4e8a5a', light: '#c8ccd6', dark: '#2f2b2b', accent: '#8a5a34' },
      s: () => [bar(2, 78, 20, 84, 3, 'accent'), P('M14 76 L78 76 L70 94 L22 94 Z'), P('M12 74 L80 74 L80 78 L12 78 Z', 'light'), L('M24 80 L68 80'),
        bar(30, 94, 26, 100, 2.5, 'dark'), C(74, 94, 7, 'dark'), C(74, 94, 2.6, 'light')] },
  );

  // ---------- fantasy classes
  // A class dresses the animal and gives it something to do. Parts: top (on the head like a hat, 0/0 =
  // top of the head, h = its height), neck (0/0 = centre of the neck), face (on the eyes: mask, patch,
  // glasses), body (robe or armour, only on animals with the plain body) and gear(anchors), which returns
  // { under, over, paws } in picture coordinates. Gear stays out of the face: things are held at the
  // sides, in front of the body below the chin, or above the head; both paws are drawn where they hold.
  // Name: "Necromancer Cow" / "Nekromanten-Kuh". pals: colour variants, picked by the avatar's id.
  const put = (x, y, deg, s, shapes) => G(`translate(${x} ${y})${deg ? ` rotate(${deg})` : ''}${s !== 1 ? ` scale(${s})` : ''}`, shapes);
  const leaf = (x, y, r = 'main', deg = 0) => G(`rotate(${deg} ${x} ${y})`, [P(`M${x - 5} ${y} Q${x} ${y - 4} ${x + 5} ${y} Q${x} ${y + 4} ${x - 5} ${y} Z`, r)]);
  const ROBE = (r = 'main') => P('M12 100 Q14 76 42 71 Q70 76 72 100 Z', r);
  const LP = [14, 84]; // the left paw at rest; HAND is the right one
  // Held things, drawn with the grip at 0/0 and pointing up.
  const SWORD = (n = 46) => [P(`M-3 -8 L-3 -${n} L0 -${n + 6} L3 -${n} L3 -8 Z`, 'light'), L(`M0 -11 L0 -${n}`), bar(-9, -7, 9, -7, 3.4, 'dark'), bar(0, -5, 0, 6, 3, 'x1'), C(0, 8, 2.6, 'accent')];
  const ROUND_SHIELD = (r) => [C(0, 0, r, 'dark'), C(0, 0, r - 3, 'x1'), L(`M${-r * 0.45} ${-r * 0.82} L${-r * 0.45} ${r * 0.82} M${r * 0.45} ${-r * 0.82} L${r * 0.45} ${r * 0.82} M0 ${3 - r} L0 ${r - 3}`),
    C(0, 0, r * 0.3, 'light'), C(0, 1 - r * 0.62, 1, 'light'), C(0, r * 0.62 - 1, 1, 'light'), C(1 - r * 0.62, 0, 1, 'light'), C(r * 0.62 - 1, 0, 1, 'light')];
  const KITE = () => [P('M-17 -21 L17 -21 Q17 6 0 24 Q-17 6 -17 -21 Z', 'accent'), P('M-17 -8 L0 3 L17 -8 L17 -1 L0 10 L-17 -1 Z', 'light')];
  const AXE = (n, k = 1) => [bar(0, 6, 0, -n, 3.4, 'x1'), L(`M-2 ${-n * 0.45} L2 ${-n * 0.45 + 2} M-2 ${-n * 0.5} L2 ${-n * 0.5 + 2}`),
    P(`M0 ${-n + 6} Q${16 * k} ${-n - 8 * k} ${20 * k} ${-n + 14 * k} Q${12 * k} ${-n + 9 * k} 0 ${-n + 14 * k} Z`, 'light'),
    P(`M0 ${-n + 6} Q${-16 * k} ${-n - 8 * k} ${-20 * k} ${-n + 14 * k} Q${-12 * k} ${-n + 9 * k} 0 ${-n + 14 * k} Z`, 'light')];
  const FLASK = (r = 'accent') => [P('M-3 -24 L3 -24 L3 -15 Q11 -12 11 -3 Q11 7 0 7 Q-11 7 -11 -3 Q-11 -12 -3 -15 Z', 'white'), P('M-10 -2 Q0 1 10 -2 Q10 7 0 7 Q-10 7 -10 -2 Z', r),
    E(0, -25, 4, 1.6, 'dark'), E(-4, -6, 1.6, 2.4, 'white')];
  const FLAME = (s = 1) => [P(`M${-8 * s} 0 Q${-10 * s} ${-12 * s} ${-2 * s} ${-20 * s} Q${-2 * s} ${-12 * s} ${4 * s} ${-12 * s} Q${2 * s} ${-20 * s} ${10 * s} ${-26 * s} Q${8 * s} ${-16 * s} ${13 * s} ${-10 * s} Q${16 * s} ${2 * s} ${3 * s} ${4 * s} Q${-6 * s} ${4 * s} ${-8 * s} 0 Z`, 'accent'),
    P(`M${-3 * s} ${-2 * s} Q${-4 * s} ${-8 * s} ${1 * s} ${-12 * s} Q${2 * s} ${-7 * s} ${5 * s} ${-6 * s} Q${6 * s} ${-10 * s} ${9 * s} ${-12 * s} Q${10 * s} ${-4 * s} ${8 * s} 0 Q${2 * s} ${3 * s} ${-3 * s} ${-2 * s} Z`, 'light')];
  const sparkle = (x, y, k = 1, r = 'light') => P(`M${x} ${y - 4 * k} l${k} ${3 * k} l${3 * k} ${k} l${-3 * k} ${k} l${-k} ${3 * k} l${-k} ${-3 * k} l${-3 * k} ${-k} l${3 * k} ${-k} Z`, r);
  const heart = (x, y, k = 1, r = 'accent') => P(`M${x} ${y + 4 * k} Q${x - 7 * k} ${y - 1 * k} ${x - 3.5 * k} ${y - 4 * k} Q${x - 1 * k} ${y - 5 * k} ${x} ${y - 2 * k} Q${x + 1 * k} ${y - 5 * k} ${x + 3.5 * k} ${y - 4 * k} Q${x + 7 * k} ${y - 1 * k} ${x} ${y + 4 * k} Z`, r);
  // On the eyes: a mask band with the eyes looking through, an eye patch, round glasses.
  const MASK = (an) => {
    const e = an.eyes;
    if (e.length < 2) return [];
    const x0 = Math.min(...e.map((q) => q.cx - q.rx)) - 4, x1 = Math.max(...e.map((q) => q.cx + q.rx)) + 4;
    const y = e.reduce((s, q) => s + q.cy, 0) / e.length, r = Math.max(...e.map((q) => q.ry)) + 2.6;
    return [P(`M${f2(x0)} ${f2(y - r)} Q${f2((x0 + x1) / 2)} ${f2(y - r - 2)} ${f2(x1)} ${f2(y - r)} L${f2(x1 + 2)} ${f2(y + r - 1)} Q${f2((x0 + x1) / 2)} ${f2(y + r - 3)} ${f2(x0 - 2)} ${f2(y + r - 1)} Z`, 'dark'),
      ...e.flatMap((q) => [E(q.cx, q.cy, q.rx, q.ry, 'white'), C(q.cx + q.rx * 0.15, q.cy, Math.min(q.rx, q.ry) * 0.55, 'eye')])];
  };
  const PATCH = (an) => {
    const q = an.eyes.filter((e) => e.cx < an.head[0]).sort((a, b) => a.cx - b.cx)[0] || an.eyes[0];
    if (!q) return [];
    const [hx, hy, rx, ry] = an.head;
    return [L(`M${f2(q.cx - 2)} ${f2(q.cy - q.ry - 1)} L${f2(hx + rx * 0.7)} ${f2(hy - ry * 0.7)} M${f2(q.cx - q.rx)} ${f2(q.cy)} L${f2(hx - rx)} ${f2(q.cy - 2)}`),
      E(q.cx, q.cy, f2(q.rx + 2.2), f2(q.ry + 2.2), 'dark')];
  };
  const GLASSES = (an) => {
    const e = an.eyes;
    if (e.length < 2) return [];
    const [a, b] = e.slice().sort((p, q) => p.cx - q.cx);
    const r = Math.max(a.rx, a.ry, b.rx, b.ry) + 2.2;
    return [C(a.cx, a.cy, f2(r), 'lens'), C(b.cx, b.cy, f2(r), 'lens'), L(`M${f2(a.cx + r)} ${f2(a.cy)} Q${f2((a.cx + b.cx) / 2)} ${f2(a.cy - 2)} ${f2(b.cx - r)} ${f2(b.cy)}`)];
  };
  const STEEL = { main: '#9aa3ad', light: '#e6ebef', dark: '#5a4a3a', accent: '#c9a43a', x1: '#8a5a34' };
  const CLASSES = [
    // ---- fighters
    { id: 'warrior', mood: 'grumpy', pal: STEEL,
      top: { h: 22, s: () => [P('M-15 -6 Q-28 -8 -29 -24 Q-22 -14 -14 -13 Z', 'white'), P('M15 -6 Q28 -8 29 -24 Q22 -14 14 -13 Z', 'white'),
        P('M-17 4 Q-17 -16 0 -16 Q17 -16 17 4 Z'), L('M0 -16 L0 1'), P('M-18 1 L18 1 L18 6 L-18 6 Z', 'dark')] },
      gear: () => ({ over: [put(20, 85, 0, 1, ROUND_SHIELD(17)), put(77, 66, 14, 1, SWORD(44))], paws: [[77, 66]] }) },
    { id: 'knight', mood: 'smug', pals: [{ main: '#b8c0c8', light: '#e6ebef', dark: '#5a626c', accent: '#2f5fa8', x1: '#c43a3a' }, { main: '#b8c0c8', light: '#f4d35e', dark: '#5a626c', accent: '#a8283a', x1: '#2f5fa8' }],
      top: { h: 26, s: () => [P('M0 -17 Q-2 -30 10 -34 Q6 -26 14 -26 Q8 -20 2 -16 Z', 'x1'), P('M-17 6 Q-18 -16 0 -18 Q18 -16 17 6 Z'), P('M-16 -2 Q0 -8 16 -2 L16 3 Q0 -3 -16 3 Z', 'dark')] },
      body: () => [P('M16 100 Q17 80 42 75 Q67 80 68 100 Z'), L('M42 77 L42 100 M28 88 Q42 94 56 88')],
      gear: () => ({ over: [put(75, 88, 16, 1, [P('M-3 0 L0 -82 L3 0 Z', 'light'), P('M-7 2 L7 2 L4 -12 L-4 -12 Z', 'dark'), P('M-1 -54 L-1 -64 L12 -60 Z', 'x1')]), put(23, 85, 0, 1, KITE())], paws: [[75, 84]] }) },
    { id: 'paladin', mood: 'smug', pal: { main: '#f1ead8', light: '#ffe39a', dark: '#8a929c', accent: '#e7c06a', x1: '#7a522e' },
      top: { h: 12, s: () => [C(0, -6, 14, 'glow'), T('M-13 -6 Q-13 -11 0 -11 Q13 -11 13 -6 Q13 -1 0 -1 Q-13 -1 -13 -6 Z', 'accent')] },
      body: () => [P('M14 100 Q16 78 42 74 Q68 78 70 100 Z', 'dark'), P('M28 100 L30 76 Q42 80 54 76 L56 100 Z'), P(star(42, 88, 6, 2.6, 8), 'accent')],
      gear: () => ({ over: [put(77, 70, 12, 1, [C(0, -46, 15, 'glow'), bar(0, 8, 0, -40, 3.2, 'x1'), P('M-13 -54 L13 -54 L13 -38 L-13 -38 Z', 'dark'), L('M-13 -46 L13 -46'), P('M-3 -54 L3 -54 L3 -38 L-3 -38 Z', 'accent')]),
        C(11, 56, 7, 'glow'), sparkle(11, 52, 1.1), sparkle(4, 60, 0.5), sparkle(19, 46, 0.5)], paws: [[77, 70], [11, 64]] }) },
    { id: 'barbarian', mood: 'grumpy', pal: { main: '#8a5a34', light: '#cfd6dc', dark: '#5e3c22', accent: '#a8324a', x1: '#6a4a2a' },
      top: { h: 8, s: () => [P('M-18 0 L18 0 L18 6 L-18 6 Z', 'accent'), P('M16 1 Q24 2 26 8 Q20 7 16 6 Z', 'accent')] },
      neck: () => [L('M-14 -2 Q0 8 14 -2'), P('M-9 3 L-7 9 L-5 3 Z', 'white'), P('M-2 5 L0 12 L2 5 Z', 'white'), P('M5 3 L7 9 L9 3 Z', 'white')],
      gear: () => ({ over: [put(36, 102, 38, 1, AXE(92, 1.1))], paws: [[47, 87], [61, 70]] }) },
    { id: 'berserker', mood: 'grumpy', pal: { main: '#6a4a3a', light: '#d8dde3', dark: '#3a2a22', accent: '#c9783a', x1: '#7a522e' },
      top: { h: 18, s: () => [P('M-18 4 Q-20 -10 -8 -14 Q0 -18 8 -14 Q20 -10 18 4 Q10 0 0 1 Q-10 0 -18 4 Z', 'accent'), L('M-12 -6 L-10 -1 M-4 -12 L-3 -4 M5 -12 L4 -4 M12 -7 L10 -1')] },
      body: () => [P('M12 100 Q12 78 26 72 Q34 80 42 78 Q50 80 58 72 Q72 78 72 100 Z', 'accent'), L('M20 82 L22 90 M30 84 L31 92 M54 84 L53 92 M64 82 L62 90')],
      gear: () => ({ over: [put(12, 64, -24, 0.62, AXE(44, 0.9)), put(73, 64, 24, 0.62, AXE(44, 0.9))], paws: [[12, 64], [73, 64]] }) },
    { id: 'gladiator', mood: 'grumpy', pal: { main: '#c99a2e', light: '#e6ebef', dark: '#8a6a1e', accent: '#c43a3a', x1: '#7a522e' },
      top: { h: 30, s: () => [P('M-14 -10 Q-12 -28 0 -30 Q12 -28 14 -10 Q8 -16 0 -16 Q-8 -16 -14 -10 Z', 'accent'), L('M-8 -22 L-6 -14 M0 -28 L0 -16 M8 -22 L6 -14'),
        P('M-17 6 Q-18 -14 0 -16 Q18 -14 17 6 Z'), P('M-18 2 L18 2 L18 6 L-18 6 Z', 'dark')] },
      gear: () => ({ over: [P('M2 80 Q13 74 26 80 L29 100 L0 100 Z', 'dark'), L('M6 82 L4 100 M12 79 L12 100 M19 79 L21 100 M25 82 L28 100 M2 87 L27 85 M1 94 L29 92'),
        put(77, 92, 6, 1, [bar(0, 8, 0, -56, 2.6, 'x1'), P('M-9 -56 L9 -56 L9 -52 L-9 -52 Z', 'light'), P('M-9 -56 L-11 -68 L-6 -56 Z', 'light'), P('M-1.6 -56 L0 -72 L1.6 -56 Z', 'light'), P('M9 -56 L11 -68 L6 -56 Z', 'light')])],
      paws: [[14, 78], [77, 80]] }) },
    { id: 'samurai', mood: 'grumpy', pal: { main: '#a8283a', light: '#e6ebef', dark: '#2a2a33', accent: '#e7c06a', x1: '#2a2a33' },
      top: { h: 22, s: () => [P('M-10 -10 Q-20 -26 -24 -30 Q-12 -22 0 -14 Q12 -22 24 -30 Q20 -26 10 -10 Z', 'accent'), P('M-18 6 Q-18 -14 0 -16 Q18 -14 18 6 Z', 'dark'), P('M-20 2 L20 2 L22 8 L-22 8 Z')] },
      body: () => [ROBE('dark'), P('M16 84 L68 84 L69 89 L15 89 Z'), P('M15 93 L69 93 L70 98 L14 98 Z'), L('M28 76 L28 100 M42 78 L42 100 M56 76 L56 100')],
      gear: () => ({ over: [put(55, 92, 26, 1, [bar(0, 2, 0, -14, 3.6, 'x1'), L('M-1.6 -3 L1.6 -5 M-1.6 -8 L1.6 -10'), E(0, -15, 5.5, 2, 'accent'), P('M-2.2 -16 Q-4 -50 3 -78 Q2 -50 2.2 -16 Z', 'light')])],
        paws: [[57, 88], [61, 79]] }) },
    { id: 'fencer', mood: 'smug', pals: [{ main: '#2f5fa8', light: '#e6ebef', dark: '#1d3a6a', accent: '#f4d35e', x1: '#c43a3a' }, { main: '#6a2a5a', light: '#e6ebef', dark: '#3a1a34', accent: '#e7c06a', x1: '#7ac4b8' }],
      top: { h: 14, s: () => [P('M6 -6 Q24 -24 36 -24 Q28 -14 10 -2 Z', 'x1'), P('M-24 2 Q-20 -4 -10 -6 Q-8 -14 0 -14 Q8 -14 10 -6 Q20 -4 24 2 Q0 6 -24 2 Z'), P('M-10 -5 L10 -5 L10 -2 L-10 -2 Z', 'accent')] },
      body: () => [ROBE(), P('M34 72 L42 82 L50 72 Q42 76 34 72 Z', 'light'), L('M42 82 L42 100')],
      gear: () => ({ over: [put(72, 78, 66, 1, [bar(0, 0, 0, -34, 1.4, 'light'), T('M-5 2 Q0 -6 5 2', 'accent'), bar(0, 2, 0, 8, 2.6, 'dark')])], paws: [[72, 78], [9, 62]] }) },
    { id: 'valkyrie', mood: 'smug', pal: { main: '#c8ccd6', light: '#fbf8f2', dark: '#6a707c', accent: '#e7c06a', x1: '#8a5a34' },
      top: { h: 18, s: () => [P('M-15 -4 Q-30 -10 -32 -22 Q-26 -16 -22 -18 Q-28 -10 -16 -10 Z', 'light'), P('M15 -4 Q30 -10 32 -22 Q26 -16 22 -18 Q28 -10 16 -10 Z', 'light'),
        P('M-17 5 Q-17 -15 0 -15 Q17 -15 17 5 Z'), P('M-18 1 L18 1 L18 5 L-18 5 Z', 'accent')] },
      gear: () => ({ under: [P('M18 78 Q2 66 0 44 Q8 52 10 46 Q14 58 16 54 Q18 66 24 72 Z', 'light'), P('M66 78 Q82 66 84 44 Q76 52 74 46 Q70 58 68 54 Q66 66 60 72 Z', 'light'),
        L('M8 54 Q12 64 18 72 M76 54 Q72 64 66 72')],
        over: [put(75, 92, 18, 1, [bar(0, 8, 0, -66, 2.6, 'x1'), P('M-4 -64 L0 -78 L4 -64 Z', 'light')])], paws: [[75, 82]] }) },
    { id: 'pirate', mood: 'sly', pal: { main: '#2b2633', light: '#e6ebef', dark: '#1a1720', accent: '#e7c06a', x1: '#a8283a' },
      top: { h: 16, s: () => [P('M-24 2 Q-16 -2 -14 -12 Q0 -20 14 -12 Q16 -2 24 2 Q0 -6 -24 2 Z'), P('M-4 -12 L4 -12 L0 -6 Z', 'light'), L('M-24 2 Q0 -6 24 2')] },
      face: PATCH, body: () => [ROBE('x1'), P('M30 74 L42 100 L54 74 Q42 79 30 74 Z', 'light'), C(36, 86, 1.6, 'accent'), C(48, 86, 1.6, 'accent')],
      gear: () => ({ over: [put(77, 68, 22, 1, [P('M-3 -6 Q-6 -30 4 -46 Q6 -28 3 -6 Z', 'light'), T('M-7 -6 Q0 -2 7 -6', 'accent'), bar(0, -4, 0, 6, 3, 'dark')])], paws: [[77, 68], LP] }) },
    { id: 'monk', mood: 'wary', pal: { main: '#e07a2a', light: '#f4d35e', dark: '#8a3a1a', accent: '#6a3a1a' },
      neck: () => [L('M-15 -2 Q0 9 15 -2'), ...[-12, -8, -4, 0, 4, 8, 12].map((x) => C(x, 2.4 - Math.abs(x) * 0.18 + 2.6, 1.8, 'accent'))],
      body: () => [ROBE(), P('M26 74 L64 98 L58 100 L22 78 Z', 'dark')],
      gear: () => ({ over: [P('M8 60 q-4 3 -3 7', 'fx'), P('M4 58 q-5 4 -4 10', 'fx'), P('M78 62 q4 3 3 7', 'fx'), P('M82 60 q5 4 4 10', 'fx')], paws: [[16, 64], [70, 66]] }) },
    { id: 'ninja', mood: 'grumpy', pal: { main: '#2b2b33', light: '#d8dde3', dark: '#15151a', accent: '#c43a3a' },
      top: { h: 8, s: () => [P('M16 1 Q26 -2 30 6 Q24 4 20 4 Z', 'accent'), P('M-18 0 L18 0 L18 5 L-18 5 Z', 'accent'), P('M-4 0.5 L4 0.5 L4 4.5 L-4 4.5 Z', 'light')] },
      body: () => [ROBE(), L('M30 74 L46 100')],
      gear: () => ({ over: [put(90, 34, 20, 1, [P(star(0, 0, 7, 2, 4), 'light'), C(0, 0, 1.4, 'dark')]), put(76, 16, -10, 0.8, [P(star(0, 0, 7, 2, 4), 'light'), C(0, 0, 1.4, 'dark')]),
        P('M74 48 L82 40 M70 44 L74 26', 'fx'), put(14, 84, 10, 0.9, [P(star(0, -6, 7, 2, 4), 'light'), C(0, -6, 1.4, 'dark')])], paws: [[76, 58], LP] }) },
    { id: 'rogue', mood: 'sly', pal: { main: '#3d3a4a', light: '#d8dde3', dark: '#25222e', accent: '#b04a3a' },
      face: MASK,
      top: { h: 14, s: () => [P('M-17 5 Q-17 -12 0 -13 Q17 -12 17 5 Z'), P('M15 0 Q22 -2 26 4 Q20 4 16 4 Z'), C(-6, -5, 1.4, 'accent'), C(5, -8, 1.4, 'accent')] },
      gear: () => { const dagger = [P('M-2.4 -4 L-2.4 -26 L0 -31 L2.4 -26 L2.4 -4 Z', 'light'), L('M0 -7 L0 -26'), bar(-6, -4, 6, -4, 3, 'dark'), bar(0, -2, 0, 6, 2.6, 'dark')];
        return { over: [put(13, 82, -28, 1, dagger), put(75, 82, 28, 1, dagger)], paws: [[13, 82], [75, 82]] }; } },
    { id: 'thief', mood: 'sly', pal: { main: '#5a4a3a', light: '#d8c8a8', dark: '#2a2420', accent: '#e7c06a' },
      face: MASK,
      top: { h: 10, s: () => [P('M-17 5 Q-17 -9 0 -10 Q17 -9 17 5 Z'), P('M-17 3 L24 3 Q26 6 22 7 L-17 7 Z', 'dark')] },
      gear: () => ({ under: [P('M58 70 Q50 48 62 34 Q74 26 86 36 Q96 52 86 70 Q72 78 58 70 Z', 'light'), L('M60 40 Q72 46 84 40')],
        over: [P('M64 38 L68 30 L74 36 Z', 'light'), ...[[66, 92], [72, 96], [60, 97]].map(([x, y]) => E(x, y, 3.4, 2, 'accent')), C(80, 92, 3, 'accent'), P('M76 66 L72 50', 'line')],
        paws: [[72, 50], LP] }) },
    { id: 'archer', mood: 'wary', pals: [{ main: '#4f7a3a', light: '#d8dde3', dark: '#3a5a2a', accent: '#c43a3a', x1: '#8a5a34' }, { main: '#7a5a2a', light: '#d8dde3', dark: '#4a3a1a', accent: '#3a8a6a', x1: '#5a3a22' }],
      top: { h: 16, s: () => [P('M6 -8 Q18 -26 24 -30 Q20 -18 8 -6 Z', 'accent'), P('M-17 4 Q-12 -10 4 -12 Q14 -10 22 -2 Q10 -2 17 4 Z'), P('M-17 2 L17 2 L17 5 L-17 5 Z', 'dark')] },
      gear: () => ({ under: [bar(62, 66, 70, 96, 9, 'x1'), P('M60 66 L58 58 L62 62 L64 56 L66 62 L68 57 L68 66 Z', 'accent')],
        over: [T('M10 54 Q-6 80 10 106', 'x1'), L('M10 54 L40 80 L10 106'), bar(40, 80, -2, 80, 1.6, 'dark'), P('M-2 77 L-8 80 L-2 83 Z', 'light'), P('M40 80 L45 76 L43 80 L45 84 Z', 'accent')],
        paws: [[4, 80], [40, 80]] }) },
    { id: 'hunter', mood: 'wary', pal: { main: '#6a5a3a', light: '#d8dde3', dark: '#3a2a1a', accent: '#c9a43a', x1: '#8a5a34' },
      top: { h: 12, s: () => [E(0, 2, 24, 4, 'dark'), P('M-14 2 Q-14 -12 0 -12 Q14 -12 14 2 Z'), P('M-14 -2 L14 -2 L14 2 L-14 2 Z', 'accent')] },
      gear: () => ({ over: [bar(24, 88, 76, 82, 5, 'x1'), T('M72 64 Q80 83 72 102', 'dark'), L('M72 64 L62 83 L72 102'), bar(62, 83, 90, 80, 1.6, 'dark'), P('M90 77 L96 79.5 L90 82 Z', 'light')],
        paws: [[32, 88], [60, 85]] }) },
    { id: 'king', mood: 'smug', pal: { main: '#a8283a', light: '#fbf8f2', dark: '#6a1a24', accent: '#e7c06a', x1: '#3a6ac4' },
      top: { h: 18, s: () => [P('M-15 4 L-17 -14 L-8 -6 L0 -18 L8 -6 L17 -14 L15 4 Z', 'accent'), C(0, -2, 2.2, 'x1'), C(-9, -1, 1.6, 'main'), C(9, -1, 1.6, 'main')] },
      body: () => [ROBE(), P('M14 84 Q14 74 26 72 Q34 78 42 78 Q50 78 58 72 Q70 74 70 84 Q56 80 42 82 Q28 80 14 84 Z', 'light'), C(26, 78, 1, 'dark'), C(42, 81, 1, 'dark'), C(58, 78, 1, 'dark')],
      gear: () => ({ over: [put(76, 84, 8, 1, [bar(0, 6, 0, -40, 3, 'accent'), C(0, -44, 5, 'accent'), C(0, -44, 2.4, 'x1'), sparkle(0, -54, 0.9)]),
        C(15, 79, 7, 'accent'), L('M8 79 L22 79 M15 72 L15 86'), C(15, 71, 1.6, 'accent')], paws: [[76, 82], [15, 86]] }) },
    // ---- magic
    { id: 'wizard', mood: 'smug', pals: [{ main: '#3f4fa8', light: '#f4d35e', dark: '#2a2f6a', accent: '#c9a43a', x1: '#7a522e' }, { main: '#6a3a8a', light: '#9ad8f0', dark: '#3a2460', accent: '#e7c06a', x1: '#7a522e' }],
      top: { h: 36, s: () => [E(0, 2, 21, 4.5, 'dark'), P('M-13 1 Q-8 -16 4 -34 Q8 -32 7 -28 Q4 -16 13 1 Z'), P('M-12.5 -3 Q0 0 12.5 -3 L13 1 Q0 4 -13 1 Z', 'accent'),
        P(star(-3, -14, 3.2, 1.3), 'light'), P(star(5, -23, 2.4, 1), 'light')] },
      body: () => [ROBE(), P(star(30, 88, 3, 1.2), 'light'), P(star(54, 92, 2.5, 1), 'light'), P('M34 72 L42 80 L50 72', 'line')],
      gear: () => ({ over: [put(77, 98, 4, 1, [T('M0 0 Q-3 -40 0 -74', 'x1'), C(0, -80, 7, 'glow'), P('M0 -88 L5 -80 L0 -72 L-5 -80 Z', 'light')]),
        C(12, 52, 8, 'glow'), C(12, 52, 4.5, 'light'), sparkle(5, 42, 0.8), sparkle(20, 44, 0.6), sparkle(18, 60, 0.5)], paws: [[77, 80], [12, 64]] }) },
    { id: 'witch', mood: 'sly', pals: [{ main: '#2b2633', light: '#7ad07a', dark: '#1a1720', accent: '#8a4fc4', x1: '#e7c06a', x2: '#9b6b3f' }, { main: '#2b2633', light: '#f4a03a', dark: '#1a1720', accent: '#3a9a6a', x1: '#e7c06a', x2: '#9b6b3f' }],
      top: { h: 32, s: () => [E(0, 2, 24, 4.5, 'dark'), P('M-12 1 Q-9 -18 2 -28 Q8 -32 16 -28 Q8 -26 6 -20 Q4 -10 12 1 Z'), P('M-11.5 -4 Q0 -1 11.5 -4 L12 1 Q0 4 -12 1 Z', 'accent'),
        P('M-3 -4.5 L3 -4.5 L3 1.5 L-3 1.5 Z', 'x1')] },
      gear: () => ({ over: [bar(-4, 98, 80, 82, 3.6, 'x2'), P('M78 76 Q92 72 100 66 L100 98 Q92 92 78 88 Z', 'x1'), L('M82 80 L100 74 M82 84 L100 86 M82 82 L100 80'), bar(76, 75, 80, 89, 3, 'accent'),
        ...bubbles([[8, 70, 1.6], [4, 62, 1.2], [10, 56, 0.9]])], paws: [[30, 93], [56, 88]] }) },
    { id: 'necromancer', mood: 'sly', pal: { main: '#3a2f45', light: '#9ef07a', dark: '#1f1a26', accent: '#e9e2cf', x1: '#4a3a2a' },
      body: () => [ROBE(), P('M26 74 L31 64 L40 76 Z', 'dark'), P('M58 74 L53 64 L44 76 Z', 'dark'), C(42, 80, 3, 'accent'), L('M42 83 L42 100')],
      gear: () => ({ over: [put(77, 100, 4, 1, [bar(0, 0, 0, -66, 3, 'x1'), C(0, -74, 10, 'glow'), P('M-7 -74 Q-7 -84 0 -84 Q7 -84 7 -74 Q7 -70 4 -69 L4 -66 L-4 -66 L-4 -69 Q-7 -70 -7 -74 Z', 'accent'),
        C(-2.6, -75, 1.9, 'eye'), C(2.6, -75, 1.9, 'eye'), L('M-1.5 -66 L-1.5 -69 M1.5 -66 L1.5 -69')]),
        C(12, 46, 9, 'glow'), P('M4 52 Q3 38 12 36 Q21 38 20 52 L17 49 L14 53 L11 49 L8 53 Z', 'white'), C(9.5, 44, 1.5, 'eye'), C(14.5, 44, 1.5, 'eye'), E(12, 48.5, 1.6, 1.1, 'eye'),
        P('M10 62 q-3 -4 0 -6', 'pale'), P('M15 61 q3 -4 0 -6', 'pale')], paws: [[77, 80], [12, 66]] }) },
    { id: 'pyromancer', mood: 'smug', pal: { main: '#a8321a', light: '#ffd36a', dark: '#5a1a0a', accent: '#ff7a2a' },
      top: { h: 14, s: () => [P('M-8 -2 Q-12 -10 -6 -14 Q-6 -8 -2 -8 Q-4 -14 2 -18 Q2 -10 7 -8 Q8 -12 10 -12 Q11 -6 8 -2 Z', 'accent'), P('M-16 4 L-16 -2 L16 -2 L16 4 Z', 'dark')] },
      body: () => [ROBE(), P('M38 72 L42 100 L46 72 Z', 'light')],
      gear: () => ({ over: [C(43, 84, 15, 'glow'), put(43, 92, 0, 1, FLAME(1.05)), sparkle(28, 72, 0.6), sparkle(60, 70, 0.7)], paws: [[29, 88], [57, 88]] }) },
    { id: 'cryomancer', mood: 'wary', pal: { main: '#3a7ab8', light: '#e6f6ff', dark: '#1d4a7a', accent: '#9ad8f0', x1: '#c8ccd6' },
      top: { h: 16, s: () => [P('M-15 4 L-12 -8 L-7 0 L-3 -16 L0 -2 L3 -16 L7 0 L12 -8 L15 4 Z', 'accent')] },
      body: () => [ROBE(), P(star(42, 88, 5, 1.2, 6), 'light')],
      gear: () => ({ over: [put(77, 98, 2, 1, [bar(0, 0, 0, -64, 2.6, 'x1'), P('M0 -86 L6 -72 L0 -64 L-6 -72 Z', 'accent'), P('M-6 -72 L-12 -78 L-5 -76 Z', 'accent'), P('M6 -72 L12 -78 L5 -76 Z', 'accent')]),
        P('M10 44 L14 52 L10 60 L6 52 Z', 'accent'), P('M4 66 L7 71 L4 76 L1 71 Z', 'accent'), P('M18 34 L20 38 L18 42 L16 38 Z', 'accent'), sparkle(16, 62, 0.6)], paws: [[77, 80], [12, 66]] }) },
    { id: 'stormcaller', mood: 'grumpy', pal: { main: '#4a5a7a', light: '#fff1a0', dark: '#2a3448', accent: '#c8d0e0' },
      top: { h: 26, s: () => [P('M-20 -14 Q-22 -24 -12 -24 Q-10 -34 2 -32 Q12 -36 16 -26 Q26 -26 24 -16 Q22 -10 14 -12 L-14 -12 Q-22 -10 -20 -14 Z', 'accent'),
        P('M-6 -12 L-8 -4 M2 -12 L0 -3 M10 -12 L8 -5', 'pale')] },
      body: () => [ROBE()],
      gear: () => ({ over: [P('M76 10 L70 30 L77 30 L71 52 L84 26 L77 26 L83 10 Z', 'light'), C(76, 56, 6, 'glow'), P('M66 50 l-4 -2 M86 50 l4 -2 M68 60 l-4 2 M84 60 l4 2', 'fx')], paws: [[76, 58], LP] }) },
    { id: 'druid', mood: 'wary', pal: { main: '#5f8a3f', light: '#b8e07a', dark: '#3f6a2a', accent: '#e0b04a', x1: '#7a5a3a' },
      top: { h: 18, s: () => [T('M-8 0 Q-11 -10 -17 -18 M-11 -8 Q-17 -8 -21 -12', 'x1'), T('M8 0 Q11 -10 17 -18 M11 -8 Q17 -8 21 -12', 'x1'),
        leaf(-15, 2), leaf(-7, 0, 'light'), leaf(1, 1), leaf(9, 0, 'light'), leaf(16, 2)] },
      body: () => [ROBE('dark'), leaf(30, 86, 'light', 30), leaf(54, 90, 'light', -20)],
      gear: () => ({ over: [put(12, 100, -3, 1, [T('M0 0 Q-4 -24 2 -46 Q6 -60 -2 -70', 'x1'), leaf(-6, -60), leaf(7, -64, 'light'), C(-2, -72, 4, 'glow'), C(-2, -72, 2.2, 'accent')]),
        C(76, 72, 9, 'glow'), bar(76, 80, 76, 68, 1.6, 'dark'), leaf(71, 68, 'main', -30), leaf(81, 66, 'light', 30), leaf(76, 61, 'main', -80), C(76, 58, 2, 'accent')], paws: [[12, 80], [76, 82]] }) },
    { id: 'seer', mood: 'sleepy', pal: { main: '#5a3a8a', light: '#b8a8f0', dark: '#3a2460', accent: '#e7c06a' },
      top: { h: 14, s: () => [P('M-18 4 Q-20 -14 0 -16 Q20 -14 18 4 Z'), L('M-16 -4 Q0 -14 16 0 M-14 2 Q2 -8 17 -6'), P('M-3 -10 L0 -15 L3 -10 L0 -5 Z', 'accent')] },
      body: () => [ROBE(), P('M30 72 L42 78 L54 72', 'line')],
      gear: () => ({ over: [C(42, 86, 17, 'glow'), P('M30 100 L54 100 L50 94 L34 94 Z', 'dark'), C(42, 84, 12.5, 'light'), E(37, 79, 3.4, 4.4, 'white'), P('M40 89 q3 -5 8 -3', 'fx'),
        sparkle(22, 70, 0.6), sparkle(64, 68, 0.7)], paws: [[29, 90], [55, 90]] }) },
    { id: 'alchemist', mood: 'wary', pal: { main: '#7a5a3a', light: '#9ad8f0', dark: '#4a3420', accent: '#7ad07a', x1: '#e07a3a' },
      top: { h: 8, s: () => [P('M-18 -2 L18 -2 L18 2 L-18 2 Z', 'dark'), C(-7, 0, 6), C(7, 0, 6), C(-7, 0, 4, 'lens'), C(7, 0, 4, 'lens')] },
      body: () => [P('M24 100 L26 74 Q42 78 58 74 L60 100 Z', 'light'), P('M26 74 L22 68 M58 74 L62 68', 'line'), P('M34 86 L50 86 L50 94 L34 94 Z', 'dark')],
      gear: () => ({ over: [put(22, 84, -58, 1, FLASK('x1')), P('M34 72 Q44 70 52 80', 'x1'), put(62, 92, 0, 1, FLASK('accent')), ...bubbles([[60, 72, 1.3], [64, 66, 1], [61, 61, 0.8]])],
        paws: [[20, 88], [62, 96]] }) },
    { id: 'bard', mood: 'smug', pals: [{ main: '#a8324a', light: '#f4d35e', dark: '#3a2a1a', accent: '#7ac4b8', x1: '#c08040' }, { main: '#2f6a4a', light: '#f4d35e', dark: '#3a2a1a', accent: '#e2557a', x1: '#c08040' }],
      top: { h: 12, s: () => [P('M8 -5 Q22 -26 34 -30 Q26 -16 10 -2 Z', 'light'), E(0, -3, 17, 7), P('M-17 -2 Q0 5 17 -2 Q16 3 0 5 Q-16 3 -17 -2 Z', 'dark')] },
      body: () => [ROBE(), P('M34 72 L42 84 L50 72 Q42 76 34 72 Z', 'light')],
      gear: () => ({ over: [put(36, 90, 58, 1, [bar(0, -12, 0, -50, 4, 'x1'), P('M-4 -50 L4 -50 L5 -58 L-5 -58 Z', 'dark'), P('M-14 -6 Q-16 -24 0 -24 Q16 -24 14 -6 Q12 8 0 8 Q-12 8 -14 -6 Z', 'x1'),
        C(0, -10, 3.6, 'hole'), L('M-1.6 2 L-1.6 -52 M1.6 2 L1.6 -52')]), ...notes(8, 66), ...notes(74, 40)], paws: [[73, 66], [40, 84]] }) },
    { id: 'cleric', mood: 'sleepy', pal: { main: '#f1ead8', light: '#e7c06a', dark: '#8a7a5a', accent: '#a8324a' },
      top: { h: 28, s: () => [P('M-12 4 L-12 -14 Q-6 -24 0 -28 Q6 -24 12 -14 L12 4 Z'), P('M-1.5 -26 L1.5 -26 L1.5 4 L-1.5 4 Z', 'light'), P('M-12 -2 L12 -2 L12 4 L-12 4 Z', 'light')] },
      body: () => [ROBE(), P('M38 72 L46 72 L46 100 L38 100 Z', 'light')],
      gear: () => ({ over: [C(43, 82, 15, 'glow'), P('M25 82 L43 85 L61 82 L61 99 L43 101 L25 99 Z', 'accent'), P('M27 81 Q35 78 43 82 L43 98 Q35 95 27 97 Z', 'white'), P('M59 81 Q51 78 43 82 L43 98 Q51 95 59 97 Z', 'white'),
        L('M30 85 L39 86 M30 89 L39 90 M30 93 L38 94 M47 86 L56 85 M47 90 L56 89 M47 94 L55 93'), sparkle(43, 70, 1)], paws: [[24, 92], [62, 92]] }) },
    { id: 'healer', mood: 'smug', pal: { main: '#f6f2ea', light: '#9ad8a0', dark: '#6a8a7a', accent: '#e2557a', x1: '#c8a06a' },
      top: { h: 10, s: () => [P('M-18 4 Q-18 -10 0 -11 Q18 -10 18 4 Z'), P('M-18 2 L18 2 L18 5 L-18 5 Z', 'light'), heart(0, -4, 0.8)] },
      body: () => [ROBE(), heart(42, 88, 1.2)],
      gear: () => ({ over: [put(76, 84, 10, 1, [bar(0, 6, 0, -30, 2.4, 'x1'), heart(0, -36, 1.4)]), put(14, 90, 0, 0.9, FLASK('accent')), heart(6, 66, 0.7), heart(84, 44, 0.8), heart(24, 62, 0.5)],
        paws: [[76, 82], [14, 92]] }) },
    { id: 'summoner', mood: 'sleepy', pal: { main: '#4a2a6a', light: '#d8a8ff', dark: '#2a1a40', accent: '#ff7ac8' },
      top: { h: 6, s: () => [P('M-18 2 Q0 -6 18 2 L18 5 Q0 -2 -18 5 Z', 'accent'), P('M-3 -3 L0 -8 L3 -3 L0 2 Z', 'light')] },
      body: () => [ROBE()],
      gear: () => ({ over: [E(42, 96, 34, 6, 'glow'), T('M8 96 Q8 90 42 90 Q76 90 76 96 Q76 102 42 102 Q8 102 8 96 Z', 'accent'), P(star(42, 96, 7, 3, 5), 'light'),
        ...[[18, 94], [66, 94], [30, 99], [54, 99]].map(([x, y]) => C(x, y, 1, 'light')), sparkle(10, 52, 0.8, 'accent'), sparkle(74, 50, 0.8, 'accent'), C(10, 62, 5, 'glow'), C(74, 62, 5, 'glow')],
        paws: [[10, 64], [74, 64]] }) },
    { id: 'shaman', mood: 'sly', pal: { main: '#c4743a', light: '#f1ead8', dark: '#6a3a1a', accent: '#3fa8a8' },
      top: { h: 20, s: () => [...[-50, -25, 0, 25, 50].map((a, i) => G(`rotate(${a} 0 2)`, [P('M-3 0 Q-4 -14 0 -20 Q4 -14 3 0 Z', i % 2 ? 'light' : 'accent'), L('M0 -2 L0 -17')])),
        P('M-17 0 L17 0 L17 5 L-17 5 Z'), C(-8, 2.5, 1.3, 'accent'), C(0, 2.5, 1.3, 'light'), C(8, 2.5, 1.3, 'accent')] },
      gear: () => ({ over: [C(18, 84, 14, 'dark'), C(18, 84, 11.5, 'light'), L('M10 78 L26 90 M10 90 L26 78'), put(74, 66, -40, 1, [bar(0, 6, 0, -20, 2.2, 'dark'), C(0, -22, 3.4, 'accent')]),
        P('M30 72 q4 2 4 6', 'fx'), P('M33 68 q5 3 5 9', 'fx')], paws: [[8, 88], [74, 66]] }) },
    { id: 'chronomancer', mood: 'sleepy', pal: { main: '#2a5a6a', light: '#f4d35e', dark: '#163a44', accent: '#e7c06a', x1: '#7a522e' },
      top: { h: 14, s: () => [P('M-18 4 Q-18 -12 0 -14 Q18 -12 18 4 Z'), C(0, -5, 4.5, 'accent'), L('M0 -5 L0 -8 M0 -5 L2 -4')] },
      body: () => [ROBE()],
      gear: () => ({ over: [P('M30 72 L56 72 L56 75 L30 75 Z', 'x1'), P('M30 99 L56 99 L56 102 L30 102 Z', 'x1'), P('M32 75 Q32 84 43 87 Q54 84 54 75 Z', 'white'),
        P('M32 99 Q32 90 43 87 Q54 90 54 99 Z', 'white'), P('M36 79 Q43 84 50 79 Z', 'light'), P('M35 99 Q43 92 51 99 Z', 'light'), L('M43 86 L43 95'),
        C(10, 50, 7, 'pale'), L('M10 50 L10 45 M10 50 L13 52'), C(76, 44, 5, 'pale'), L('M76 44 L76 40.5 M76 44 L78 45')], paws: [[29, 87], [57, 87]] }) },
    { id: 'astrologer', mood: 'wary', pal: { main: '#1d2a5a', light: '#f4d35e', dark: '#0f1a3a', accent: '#c8ccd6', x1: '#c99a2e' },
      top: { h: 34, s: () => [E(0, 2, 20, 4, 'dark'), P('M-12 1 Q-6 -16 2 -32 Q10 -16 12 1 Z'), P('M-2 -18 Q4 -14 2 -8 Q8 -12 4 -18 Q2 -20 -2 -18 Z', 'light'), P(star(-4, -6, 2.4, 1), 'light')] },
      body: () => [ROBE(), P(star(30, 90, 3, 1.2), 'light'), P(star(54, 86, 2.2, 0.9), 'light')],
      gear: (an) => {
        const q = an.eyes.filter((e) => e.cx >= an.head[0]).sort((a, b) => b.cx - a.cx)[0] || { cx: an.head[0] + 8, cy: an.head[1] - 2, rx: 3, ry: 3 };
        const x0 = q.cx + q.rx + 1, y0 = q.cy;
        return { over: [put(f2(x0), f2(y0), 62, 1, [P('M-3 0 L3 0 L4 -14 L-4 -14 Z', 'x1'), P('M-4 -14 L4 -14 L5 -30 L-5 -30 Z', 'accent'), P('M-5 -30 L5 -30 L6.5 -44 L-6.5 -44 Z', 'x1'), E(0, -44, 6.5, 2, 'light')]),
          sparkle(94, 8, 1), sparkle(84, 4, 0.6)], paws: [[f2(x0 + 12), f2(y0 - 6)], [f2(x0 + 26), f2(y0 - 13)]] };
      } },
    { id: 'scholar', mood: 'wary', pal: { main: '#3a3a4a', light: '#f1e6c8', dark: '#1a1a24', accent: '#c9a43a', x1: '#8a5a34' },
      face: GLASSES,
      top: { h: 10, s: () => [P('M-20 -6 L0 -12 L20 -6 L0 0 Z', 'dark'), P('M-12 -4 L12 -4 L12 3 L-12 3 Z', 'dark'), P('M14 -6 L16 6', 'accent'), C(16, 7, 1.6, 'accent')] },
      gear: () => ({ over: [P('M28 76 L58 76 L58 100 L28 100 Z', 'light'), bar(24, 75, 62, 75, 5, 'x1'), L('M32 81 L54 81 M32 85 L52 85 M32 89 L54 89 M32 93 L50 93 M32 97 L53 97')],
        paws: [[24, 76], [62, 76]] }) },
    // ---- odd ones
    { id: 'jester', mood: 'smug', pal: { main: '#c43a6a', light: '#f4d35e', dark: '#3a5ac4', accent: '#7ac46a' },
      top: { h: 24, s: () => [P('M-16 4 Q-18 -6 -10 -10 Q-20 -14 -24 -24 Q-10 -20 0 -10 Q10 -20 24 -24 Q20 -14 10 -10 Q18 -6 16 4 Z'),
        P('M0 -10 Q10 -20 24 -24 Q20 -14 10 -10 Q18 -6 16 4 L0 4 Z', 'dark'), C(-24, -24, 2.8, 'light'), C(24, -24, 2.8, 'light'), P('M-17 1 L17 1 L17 5 L-17 5 Z', 'light')] },
      body: () => [ROBE(), P('M42 72 L42 100 L72 100 Q70 76 42 72 Z', 'dark')],
      gear: () => ({ over: [P('M12 54 Q12 24 34 16', 'pale'), P('M50 14 Q72 22 72 54', 'pale'), C(12, 44, 4.2, 'light'), C(30, 12, 4.2, 'accent'), C(66, 20, 4.2, 'main')], paws: [[12, 62], [72, 62]] }) },
    { id: 'vampire', mood: 'smug', pal: { main: '#2b2633', light: '#efe8e0', dark: '#1e1a24', accent: '#b02a3a', x1: '#e7c06a' },
      body: () => [ROBE('dark'), P('M22 76 Q14 60 18 46 Q26 60 36 70 Z', 'accent'), P('M62 76 Q70 60 66 46 Q58 60 48 70 Z', 'accent'), P('M34 72 L42 86 L50 72 Q42 77 34 72 Z', 'light')],
      gear: () => ({ under: [P('M8 70 Q-2 86 2 100 L82 100 Q86 86 76 70 Q60 84 42 84 Q24 84 8 70 Z', 'dark'), P('M10 74 Q4 88 6 100 L78 100 Q80 88 74 74 Q58 88 42 88 Q26 88 10 74 Z', 'accent')],
        over: [P('M6 66 L2 60 M78 66 L82 60', 'line')], paws: [[8, 70], [76, 70]] }) },
    { id: 'dragonrider', mood: 'smug', pal: { main: '#4a8a4a', light: '#c8e8a0', dark: '#2a5a2a', accent: '#e07a3a', x1: '#8a5a34' },
      top: { h: 10, s: () => [P('M-17 6 Q-17 -12 0 -12 Q17 -12 17 6 Z', 'x1'), C(-7, 0, 5, 'dark'), C(7, 0, 5, 'dark'), C(-7, 0, 3.4, 'lens'), C(7, 0, 3.4, 'lens')] },
      gear: () => ({ under: [P('M14 84 Q0 60 2 40 Q10 50 16 46 Q16 58 22 56 Q22 68 28 76 Z', 'light'), L('M4 46 Q12 62 22 76 M16 50 Q18 64 24 72')],
        over: [P('M4 100 Q6 84 30 84 L70 82 Q86 80 88 70 L94 74 Q92 90 74 94 L60 100 Z'), P('M10 100 Q14 92 40 92 L70 90 Q60 98 50 100 Z', 'light'),
          P('M84 72 Q82 60 90 56 Q98 58 98 66 Q98 74 90 76 Z'), P('M88 57 L86 48 L91 55 Z', 'accent'), P('M94 58 L96 49 L97 58 Z', 'accent'), C(92, 63, 1.8, 'eye'), P('M96 70 l3 1', 'line'),
          P('M8 92 L2 86 L10 88 Z', 'accent'), P('M34 86 L36 81 L40 85 L43 80 L46 84 L49 80 L52 84 Z', 'accent'), L('M36 86 Q60 76 88 68 M52 85 Q70 78 88 68')],
        paws: [[36, 86], [52, 85]] }) },
    { id: 'blacksmith', mood: 'grumpy', pal: { main: '#6a4a3a', light: '#c8ccd6', dark: '#2a2a2e', accent: '#ff9a3a', x1: '#7a522e' },
      top: { h: 6, s: () => [P('M-18 0 L18 0 L18 5 L-18 5 Z', 'dark'), P('M14 1 Q22 0 24 6 Q18 6 16 5 Z', 'dark')] },
      body: () => [P('M22 100 L24 76 Q42 80 60 76 L62 100 Z', 'x1'), P('M24 76 L20 70 M60 76 L64 70', 'line')],
      gear: () => ({ over: [P('M44 88 L84 88 Q86 92 80 92 L74 92 L72 98 L78 100 L50 100 L56 98 L54 92 Q46 92 44 88 Z', 'dark'), E(64, 85, 4, 2, 'accent'),
        put(77, 64, 24, 1, [bar(0, 6, 0, -20, 2.6, 'x1'), P('M-7 -28 L7 -28 L7 -20 L-7 -20 Z', 'light')]),
        P('M58 80 l-4 -5 M64 78 l0 -6 M70 80 l4 -5', 'fx'), C(54, 74, 0.9, 'gold'), C(73, 73, 0.9, 'gold')], paws: [[77, 64], [46, 88]] }) },
    { id: 'tamer', mood: 'smug', pal: { main: '#a8283a', light: '#f4d35e', dark: '#1a1a24', accent: '#e07a3a', x1: '#6a4a2a' },
      top: { h: 26, s: () => [E(0, 2, 20, 4, 'dark'), P('M-12 2 L-12 -22 L12 -22 L12 2 Z', 'dark'), P('M-12 -6 L12 -6 L12 -1 L-12 -1 Z')] },
      body: () => [ROBE(), C(36, 82, 1.6, 'light'), C(36, 90, 1.6, 'light'), C(48, 82, 1.6, 'light'), C(48, 90, 1.6, 'light')],
      gear: () => ({ over: [bar(75, 82, 80, 66, 3, 'x1'), P('M80 66 Q92 40 74 30 Q60 24 66 10', 'line'), P('M62 8 l-4 -3 M66 4 l0 -4 M70 7 l4 -3', 'fx'),
        P('M4 100 Q2 86 12 82 Q20 80 26 86 Q30 94 28 100 Z', 'accent'), P('M8 84 L6 76 L12 82 Z', 'accent'), P('M20 82 L24 75 L24 84 Z', 'accent'), C(12, 89, 1.5, 'eye'), C(21, 89, 1.5, 'eye'),
        P('M13 94 L16 97 L19 94', 'line')], paws: [[75, 82], LP] }) },
    { id: 'bomber', mood: 'sly', pal: { main: '#6a5a3a', light: '#ffd36a', dark: '#2a2a33', accent: '#ff7a2a', x1: '#c8a06a' },
      top: { h: 8, s: () => [P('M-18 -2 L18 -2 L18 2 L-18 2 Z', 'dark'), C(-7, 0, 6, 'x1'), C(7, 0, 6, 'x1'), C(-7, 0, 4, 'lens'), C(7, 0, 4, 'lens')] },
      gear: () => ({ over: [C(42, 87, 13, 'dark'), E(37, 82, 3.4, 4.4, 'light'), P('M38 75 L46 75 L46 79 L38 79 Z', 'x1'), P('M42 75 Q44 68 52 70 Q58 72 60 66', 'line'),
        C(61, 64, 4, 'glow'), sparkle(61, 64, 1.1), sparkle(67, 58, 0.5)], paws: [[28, 90], [56, 90]] }) },
  ];
  const CLASS_NAMES = {
    warrior: ['Warrior', 'Krieger-'], knight: ['Knight', 'Ritter-'], paladin: ['Paladin', 'Paladin-'], barbarian: ['Barbarian', 'Barbaren-'], berserker: ['Berserker', 'Berserker-'],
    gladiator: ['Gladiator', 'Gladiatoren-'], samurai: ['Samurai', 'Samurai-'], fencer: ['Fencer', 'Fechter-'], valkyrie: ['Valkyrie', 'Walküren-'],
    pirate: ['Pirate', 'Piraten-'], monk: ['Monk', 'Mönchs-'], ninja: ['Ninja', 'Ninja-'], rogue: ['Rogue', 'Schurken-'], thief: ['Thief', 'Diebes-'],
    archer: ['Archer', 'Bogenschützen-'], hunter: ['Hunter', 'Jäger-'], king: ['King', 'Königs-'], wizard: ['Wizard', 'Zauberer-'], witch: ['Witch', 'Hexen-'],
    necromancer: ['Necromancer', 'Nekromanten-'], pyromancer: ['Pyromancer', 'Feuermagier-'], cryomancer: ['Cryomancer', 'Eismagier-'],
    stormcaller: ['Stormcaller', 'Sturmmagier-'], druid: ['Druid', 'Druiden-'], seer: ['Seer', 'Seher-'], alchemist: ['Alchemist', 'Alchemisten-'],
    bard: ['Bard', 'Barden-'], cleric: ['Cleric', 'Priester-'], healer: ['Healer', 'Heiler-'], summoner: ['Summoner', 'Beschwörer-'], shaman: ['Shaman', 'Schamanen-'],
    chronomancer: ['Chronomancer', 'Zeitmagier-'], astrologer: ['Astrologer', 'Sterndeuter-'], scholar: ['Scholar', 'Gelehrten-'], jester: ['Jester', 'Narren-'],
    vampire: ['Vampire', 'Vampir-'], dragonrider: ['Dragonrider', 'Drachenreiter-'], blacksmith: ['Blacksmith', 'Schmiede-'], tamer: ['Tamer', 'Bändiger-'],
    bomber: ['Bomber', 'Sprengmeister-'],
  };

  // ---------- how a thing is used
  // A use places the thing where the animal actually does something with it (eats it, plays it,
  // sweeps with it, wears it …) and says where the paws go and how the animal looks while doing it.
  // fit(A, B, T, P) moves a thing so that its own point A lands on T and B on P.
  const fit = (A, B, T, P) => {
    const la = Math.atan2(B[1] - A[1], B[0] - A[0]);
    const lb = Math.atan2(P[1] - T[1], P[0] - T[0]);
    const r = lb - la;
    const s = Math.hypot(P[0] - T[0], P[1] - T[1]) / (Math.hypot(B[0] - A[0], B[1] - A[1]) || 1);
    const c = Math.cos(r), n = Math.sin(r);
    const f = (v) => +v.toFixed(2);
    const pt = ([x, y]) => {
      const dx = (x - A[0]) * s, dy = (y - A[1]) * s;
      return [f(T[0] + dx * c - dy * n), f(T[1] + dx * n + dy * c)];
    };
    const tr = `translate(${f(T[0])} ${f(T[1])}) rotate(${f((r * 180) / Math.PI)}) scale(${f(s)}) translate(${f(-A[0])} ${f(-A[1])})`;
    return { tr, pt };
  };
  // The same with a plain scale and turn around A.
  const at = (A, T, deg = 0, s = 1) => {
    const r = (deg * Math.PI) / 180;
    return fit(A, [A[0] + Math.cos(r), A[1] + Math.sin(r)], T, [T[0] + Math.cos(r) * s, T[1] + Math.sin(r) * s]);
  };
  // Where the eyes are, so that things stay clear of them.
  const eyeTop = (an) => (an.eyes.length ? Math.min(...an.eyes.map((e) => e.cy - e.ry)) : an.head[1] - an.head[3] * 0.3);
  const eyeLow = (an) => {
    const r = an.eyes.filter((e) => e.cx >= an.head[0] - 2);
    return r.length ? Math.max(...r.map((e) => e.cy + e.ry)) : an.head[1];
  };
  // The top edge of a thing's own drawing (rough: transforms inside it are ignored).
  const topOf = (shapes) => {
    let y = 1e9;
    for (const [tag, at, kids] of shapes) {
      if (tag === 'g') y = Math.min(y, topOf(kids));
      else if (tag === 'circle') y = Math.min(y, at.cy - at.r);
      else if (tag === 'ellipse') y = Math.min(y, at.cy - at.ry);
      else if (tag === 'path' && !/[a-y]/.test(at.d.replace(/[zZ]/g, ''))) {
        const n = (at.d.match(/-?\d*\.?\d+/g) || []).map(Number);
        for (let i = 1; i < n.length; i += 2) y = Math.min(y, n[i]);
      }
    }
    return y;
  };
  const place = (t, an, x, extra = {}, flip = false) => ['g', { transform: x.tr, ...extra }, flip ? [G('scale(-1 1)', t.s(an))] : t.s(an)];
  const BITE = { mask: 'url(#vlp-bite)' };
  // Little effects that are not part of the thing: music notes, motion and sound lines, steam, crumbs.
  const note = (x, y, k = 1) => [C(x, y, 1.5 * k, 'gold'), P(`M${x + 1.3 * k} ${y} L${x + 1.3 * k} ${y - 6 * k} L${x + 4 * k} ${y - 4.5 * k}`, 'fx')];
  const notes = (x, y) => [...note(x, y), ...note(x + 7, y - 7, 0.8)];
  const zz = (x, y) => [P(`M${x} ${y} l3 0 l-3 3 l3 0`, 'pale'), P(`M${x + 5} ${y - 6} l2.2 0 l-2.2 2.2 l2.2 0`, 'pale')];
  const shake = (x, y, r = 10) => [P(`M${x - r} ${y - r * 0.4} q-2 ${r * 0.4} 0 ${r * 0.8}`, 'fx'), P(`M${x + r} ${y - r * 0.4} q2 ${r * 0.4} 0 ${r * 0.8}`, 'fx'),
    P(`M${x - r - 3} ${y - r * 0.6} q-3 ${r * 0.6} 0 ${r * 1.2}`, 'fx'), P(`M${x + r + 3} ${y - r * 0.6} q3 ${r * 0.6} 0 ${r * 1.2}`, 'fx')];
  const steam = (x, y) => [P(`M${x} ${y} q-3 -4 0 -8 q3 -4 0 -8`, 'pale'), P(`M${x + 5} ${y - 2} q-3 -4 0 -8 q3 -4 0 -8`, 'pale')];
  const crumbs = (x, y) => [C(x, y, 0.9, 'dark'), C(x + 2.5, y + 2, 0.7, 'dark'), C(x - 1, y + 3.5, 0.6, 'dark')];
  const bubbles = (pts) => pts.map(([x, y, r]) => C(x, y, r, 'bubble'));

  // Food is held at the mouth with a bite taken out of it.
  const eat = (A = [4, -14], s = 0.62, deg = -8) => (an) => {
    const [mx, my] = an.mouth;
    const k = s * 1.2;
    const T = [mx + 12, clamp(Math.max(my - 2, eyeLow(an) + 1.5 + (A[1] - topOf(I[an.tid].s(an))) * k), 0, 90)];
    return { over: [place(I[an.tid], an, at(A, T, deg, k), BITE), ...crumbs(mx + 2, my + 5)], paws: [[T[0] + 4, T[1] + 10]], mood: 'sly' };
  };
  const USE = {
    // ---- eaten
    marshmallow: (an) => {
      const [mx, my] = an.mouth;
      const y = Math.max(my - 2, eyeLow(an) + 8);
      const x = fit([10, -36], [0, 4], [mx + 10, y], [mx + 24, y + 26]);
      return { over: [place(I.marshmallow, an, x, BITE), ...crumbs(mx + 2, my + 5)], paws: [x.pt([2, -6])], mood: 'sly' };
    },
    taco: eat([6, -12], 0.58), pretzel: eat([4, -16], 0.58), turnip: eat([4, -12], 0.6), dumpling: eat([4, -10], 0.66),
    pineapple: eat([4, -18], 0.5), waffle: eat([4, -14], 0.55), muffin: eat([2, -14], 0.6), cheese: eat([6, -8], 0.62),
    donut: eat([4, -12], 0.62), biscuit: eat([4, -12], 0.6), avocado: eat([5, -14], 0.58), radish: eat([4, -14], 0.6),
    sandwich: eat([5, -12], 0.6), croissant: eat([6, -16], 0.6), pancake: eat([4, -10], 0.55),
    burrito: eat([2, -18], 0.55, -40),
    meatball: (an) => {
      const [mx, my] = an.mouth;
      const y = Math.max(my - 1, eyeLow(an) + 9);
      const x = fit([4, -34], [0, 4], [mx + 10, y], [mx + 26, y + 23]);
      return { over: [place(I.meatball, an, x, BITE), ...crumbs(mx + 2, my + 5)], paws: [x.pt([1, -2])], mood: 'sly' };
    },
    popcorn: (an) => {
      const [mx, my] = an.mouth;
      return { over: [place(I.popcorn, an, at([2, -10], [60, 88], -6, 0.8)), C(mx + 4, my - 6, 2.4, 'light'), C(mx + 10, my - 14, 2, 'light'), C(mx + 15, my - 6, 2.2, 'light'),
        P(`M${mx + 18} ${my + 8} q-4 -10 -10 -12`, 'pale')], paws: [[52, 90], [68, 90]], mood: 'sly' };
    },
    coconut: (an) => {
      const [mx, my] = an.mouth;
      return { over: [P('M44 86 Q44 102 58 102 Q72 102 72 86 Z'), E(58, 86, 14, 3.6, 'light'), L('M50 92 L52 95 M62 94 L64 97'),
        T(`M62 85 L${mx + 8} ${my + 2} L${mx + 1} ${my + 1}`, 'accent'), P('M66 86 Q72 76 80 84 Z', 'x1')], paws: [[46, 92], [72, 94]], mood: 'sly' };
    },
    // ---- drunk or put in the mouth
    teacup: (an) => {
      const [mx, my] = an.mouth;
      const x = at([4, -9], [mx + 9, my + 2], -24, 0.66);
      return { over: [place(I.teacup, an, x), ...steam(mx + 14, my - 10)], paws: [x.pt([20, -6])], mood: 'smug' };
    },
    ladle: (an) => {
      const [mx, my] = an.mouth;
      const x = fit([6, -33], [0, 4], [mx + 6, my + 2], [mx + 26, my + 28]);
      return { over: [place(I.ladle, an, x), ...steam(mx + 10, my - 8)], paws: [x.pt([2, -8])], mood: 'sly' };
    },
    teaspoon: (an) => {
      const [mx, my] = an.mouth;
      const x = fit([9.2, -36.9], [-1.5, 6], [mx + 1, my + 1], [mx + 22, my + 12]);
      return { over: [place(I.teaspoon, an, x)], mood: 'sly' };
    },
    teapot: (an) => {
      const [mx, my] = an.mouth;
      const x = fit([-25, -32], [-4, -16], [mx + 2, my], [mx + 24, Math.max(my + 6, eyeLow(an) + 16)]);
      return { over: [place(I.teapot, an, x, {}, true), ...steam(mx + 30, my - 22)], paws: [x.pt([14, -13])], mood: 'sly' };
    },
    frisbee: (an) => {
      const [mx, my] = an.mouth;
      return { over: [place(I.frisbee, an, at([4, -12], [mx + 8, my + 3], 14, 0.8)), P(`M${mx + 30} ${my - 8} l6 -3 M${mx + 31} ${my - 2} l7 0`, 'fx')], mood: 'smug' };
    },
    slipper: (an) => {
      const [mx, my] = an.mouth;
      return { over: [place(I.slipper, an, at([4, -12], [mx + 8, my + 3], -6, 0.62))], mood: 'sly' };
    },
    // drawing a little landscape on a sheet of paper
    pencil: (an) => {
      const x = fit([13.8, -48.1], [-5, 17.3], [80, 90], [68, 60]);
      return { over: [P('M48 84 L92 79 L95 99 L50 100 Z', 'paper'), L('M54 95 L60 88 L64 92 L70 84 L76 93 M57 85 a2.5 2.5 0 1 0 .1 0'), place(I.pencil, an, x)],
        paws: [x.pt([-1, 2])], mood: 'wary' };
    },
    // a sock puppet on the paw
    sock: () => ({ over: [P('M63 97 L65 66 Q65 53 76 51 Q89 51 89 64 L87 97 Z'), P('M65 64 Q65 53 76 51 Q89 51 89 64 Q78 59 65 64 Z', 'accent'),
      L('M67 71 Q77 76 87 71'), C(71, 62, 2.8, 'light'), C(82, 61, 2.8, 'light'), C(71.5, 62.3, 1.3, 'eye'), C(81.5, 61.3, 1.3, 'eye'),
      P('M62 88 L88 88 L88 97 L62 97 Z', 'light'), L('M66 88 L66 97 M71 88 L71 97 M76 88 L76 97 M81 88 L81 97 M86 88 L86 97'), P('M92 64 l5 -3 M93 70 l6 0', 'fx')], mood: 'smug' }),
    // riding a rocket through the night
    rocket: (an) => {
      const r = I.rocket.s(an);
      return { over: [P('M-4 86 l-10 -2 M-2 94 l-12 2 M2 74 l-10 -4', 'fx'), G('translate(4 4) rotate(-9 48 88)', [...r, P('M10 84 Q-10 80 -14 88 Q-10 96 10 92 Z', 'x1'), P('M10 86 Q-2 84 -4 88 Q-2 92 10 90 Z', 'accent')]),
        P('M4 70 l-8 -1 M6 62 l-9 -2 M2 78 l-7 0', 'fx')], paws: [[28, 80], [60, 74]], mood: 'smug' };
    },
    kazoo: (an) => ({ over: [G(`translate(${an.mouth[0]} ${an.mouth[1]})`, I.kazoo.s(an)), ...notes(an.mouth[0] + 32, an.mouth[1] - 6)], mood: 'smug' }),
    noodle: (an) => ({ over: [G(`translate(${an.mouth[0]} ${an.mouth[1]})`, I.noodle.s(an)), P(`M${an.mouth[0] + 7} ${an.mouth[1] + 4} q4 1 6 -2 M${an.mouth[0] + 8} ${an.mouth[1] + 9} q4 1 6 -2`, 'pale')], mood: 'sly' }),
    toothbrush: (an) => ({ over: I.toothbrush.s(an).concat(bubbles([[an.mouth[0] - 6, an.mouth[1] + 4, 1.6], [an.mouth[0] - 9, an.mouth[1] + 1, 1.1]])), paws: [HAND], mood: 'grumpy' }),
    // ---- played
    trombone: (an) => {
      const [mx, my] = an.mouth;
      const tr = `translate(${mx} ${my}) rotate(12)`;
      const x = fit([0, 0], [1, 0], [mx, my], [mx + Math.cos(0.21), my + Math.sin(0.21)]);
      return {
        over: [G(tr, [T('M2 -1 L24 -6', 'main'), T('M2 1.5 L34 1.5', 'main'), T('M2 6.5 L34 6.5', 'main'), T('M34 1.5 Q40 4 34 6.5', 'main'), T('M22 1.5 L22 6.5', 'main'),
          P('M22 -8.5 L28 -9 L44 -19 Q48 -9 44 1 L28 -5 Z'), E(44, -9, 3, 10, 'light'), E(44, -9, 1.6, 7, 'dark'), C(1, 0, 2.6, 'dark')]),
        ...notes(x.pt([50, -16])[0], x.pt([50, -16])[1])],
        paws: [x.pt([22, 4])], mood: 'smug',
      };
    },
    bagpipe: (an) => {
      const [mx, my] = an.mouth;
      return { over: [T('M70 72 L84 44', 'accent'), T('M74 74 L92 52', 'accent'), C(84, 43, 2.2, 'x1'), C(92, 51, 2.2, 'x1'),
        T(`M58 80 Q${mx + 14} ${my + 10} ${mx + 1} ${my + 1}`, 'accent'), E(68, 86, 14, 11), L('M56 82 L80 82 M55 90 L81 90 M62 76 L62 96 M74 76 L74 96'),
        T('M60 94 L52 100', 'accent'), ...notes(86, 32)], paws: [[56, 90], [78, 92]], mood: 'smug' };
    },
    banjo: (an) => {
      const x = fit([2, -5], [19, -70], [54, 88], [10, 72]);
      return { over: [place(I.banjo, an, x), ...notes(80, 70)], paws: [x.pt([6, 2]), x.pt([12, -42])], mood: 'smug' };
    },
    ukulele: (an) => {
      const x = fit([-5, -6], [18, -56], [54, 88], [12, 74]);
      return { over: [place(I.ukulele, an, x), ...notes(78, 70)], paws: [x.pt([-2, 0]), x.pt([10, -36])], mood: 'smug' };
    },
    tambourine: () => {
      const x = at([6, -16], [76, 58], 18, 0.8);
      return { over: [place(I.tambourine, {}, x), ...shake(76, 58, 13)], paws: [x.pt([6, -4])], mood: 'smug' };
    },
    xylophone: (an) => ({ over: [...I.xylophone.s(an), ...notes(80, 64)], paws: I.xylophone.paws, mood: 'smug' }),
    accordion: (an) => ({ over: [...I.accordion.s(an), ...notes(80, 64)], paws: I.accordion.paws, mood: 'smug' }),
    bongo: (an) => ({ over: [...I.bongo.s(an), P('M22 74 l-3 -4 M30 73 l2 -5 M52 76 l-2 -5 M60 76 l3 -4', 'fx')], paws: I.bongo.paws, mood: 'grumpy' }),
    cowbell: (an) => ({ over: [G(`translate(42 ${an.neck})`, I.cowbell.s(an)), P(`M30 ${an.neck + 22} l-4 2 M54 ${an.neck + 22} l4 2 M31 ${an.neck + 27} l-5 0 M53 ${an.neck + 27} l5 0`, 'fx')], mood: 'grumpy' }),
    // ---- on or at the head
    umbrella: (an) => {
      const x = fit([0, -72], [0, 0], [30, Math.max(4, an.top[1] - 12)], [78, 98]);
      return { under: [place(I.umbrella, an, x)], over: [P('M8 34 l-2 6 M16 44 l-2 6 M88 30 l-2 6 M94 44 l-2 6 M6 58 l-2 6', 'pale')], paws: [x.pt([0, -14])], mood: 'grumpy' };
    },
    plunger: (an) => ({ over: [G(`translate(${an.head[0] + 3} ${an.top[1] + 3}) rotate(18) scale(.85)`, [bar(0, -10, 0, -38, 3.2, 'main'), C(0, -39, 2.2, 'main'),
      P('M-10 3 Q-10 -11 0 -12 Q10 -11 10 3 Z', 'dark'), E(0, 3, 11, 2.6, 'dark'), P('M-6 -6 Q-3 -10 1 -10', 'light')]), P(`M${an.head[0] - 12} ${an.top[1] - 4} l-3 -3 M${an.head[0] + 16} ${an.top[1] - 2} l4 -2`, 'fx')], mood: 'grumpy' }),
    hairbrush: (an) => {
      const [hx, hy, rx] = an.head;
      const ty = Math.min(an.top[1] + 3, eyeTop(an) - 6);
      const x = fit([9.2, -32.8], [0, 0], [hx + 6, ty], [hx + rx + 14, ty + 26]);
      return { over: [place(I.hairbrush, an, x), P(`M${hx - 8} ${an.top[1] - 4} q8 -6 16 -4 M${hx - 4} ${an.top[1] - 9} q6 -4 12 -2`, 'fx')], paws: [x.pt([1, -4])], mood: 'smug' };
    },
    marble: (an) => {
      const e = an.eyes.length ? an.eyes.reduce((m, v) => (v.cx > m.cx ? v : m)) : { cx: an.head[0] + 8, cy: an.head[1] - 2 };
      return { over: [C(e.cx + 1, e.cy, 6.5, 'lens'), P(`M${e.cx - 2} ${e.cy - 3} q2 -2 5 -1`, 'pale')], paws: [[e.cx + 4, e.cy + 11]], mood: 'wary', lens: true };
    },
    clock: (an) => {
      const [hx, hy, rx, ry] = an.head;
      const c = [Math.min(86, hx + rx + 2), Math.max(15, hy - ry - 1)];
      const x = at([5, -14], c, 14, 0.75);
      return { over: [place(I.clock, an, x), ...shake(c[0], c[1], 12)], paws: [x.pt([5, 0])], mood: 'grumpy' };
    },
    lantern: (an) => {
      const x = fit([2, -46], [2, -4], [74, 30], [74, 64]);
      return { over: [place(I.lantern, an, x)], paws: [[74, 30]], mood: 'wary' };
    },
    lamp: (an) => ({ over: [place(I.lamp, an, at([4, 0], [72, 92], 0, 1))], paws: [[72, 80]], mood: 'wary' }),
    ruler: (an) => {
      const [hx, , rx] = an.head;
      const xr = Math.min(90, hx + rx + 10);
      const x = fit([16.1, -49.5], [-2.5, 7.6], [xr, an.top[1] - 4], [xr, 98]);
      return { over: [place(I.ruler, an, x), P(`M${hx} ${an.top[1] - 4} L${xr - 3} ${an.top[1] - 4}`, 'fx')], paws: [x.pt([5, -18])], mood: 'wary' };
    },
    paperclip: (an) => {
      const [hx, , rx] = an.head;
      return { over: [place(I.paperclip, an, fit([0, 0], [6, -41], [hx - rx * 0.4, eyeTop(an) - 3], [hx - rx * 0.4 - 10, eyeTop(an) - 26]))], mood: 'smug' };
    },
    domino: (an) => {
      const [hx] = an.head;
      return { over: [place(I.domino, an, fit([4, 8], [4, -36], [hx + 3, an.top[1] + 2], [hx + 7, an.top[1] - 24])), P(`M${hx - 10} ${an.top[1] - 14} l-3 -2 M${hx + 18} ${an.top[1] - 14} l3 -2`, 'fx')], mood: 'wary' };
    },
    sponge: (an) => {
      const [hx, hy, rx] = an.head;
      const c = [Math.min(88, hx + rx + 6), Math.max(hy + 8, eyeLow(an) + 10)];
      return { over: [place(I.sponge, an, at([4, -12], c, -20, 0.7)), ...bubbles([[c[0] + 11, c[1] - 9, 2.4], [c[0] + 7, c[1] - 17, 1.8], [c[0] + 13, c[1] - 21, 1.4], [hx - rx - 3, hy - 8, 2]])],
        paws: [[c[0] + 2, c[1] + 9]], mood: 'grumpy' };
    },
    eraser: () => ({ over: [place(I.eraser, {}, at([4, -10], [62, 88], -24, 0.8)), C(52, 96, 1, 'dark'), C(48, 93, 0.8, 'dark'), C(55, 99, 0.8, 'dark'), P('M40 88 l4 6 M44 86 l3 7', 'pale')], paws: [[64, 84]], mood: 'grumpy' }),
    postcard: (an) => {
      const [hx, hy, , ry] = an.head;
      return { over: [place(I.postcard, an, at([6, -16], [hx + 2, Math.min(84, hy + ry + 8)], -6, 0.9))], paws: [[hx - 16, Math.min(92, hy + ry + 14)], [hx + 20, Math.min(92, hy + ry + 14)]], mood: 'wary' };
    },
    potato: (an) => {
      const [hx, hy, rx] = an.head;
      const c = [Math.min(84, hx + rx + 6), hy + 4];
      return { over: [place(I.potato, an, at([4, -12], c, 0, 0.8))], paws: [[c[0], c[1] + 10]], mood: 'wary' };
    },
    toaster: () => ({ over: [place(I.toaster, {}, at([11, -14], [58, 88], 0, 0.85)), P('M66 46 L74 44 L76 52 L68 54 Z', 'toast'), P('M78 34 L85 30 L89 37 L82 41 Z', 'toast'),
      P('M64 58 l-2 4 M72 58 l0 5 M80 56 l2 4', 'fx')], paws: [[46, 86]], mood: 'wary' }),
    kettle: (an) => ({ over: [G(`translate(${HAND[0] - 2} ${HAND[1]}) scale(.9)`, I.kettle.s(an)), ...steam(82, 44), ...steam(88, 34)], paws: [HAND], mood: 'grumpy' }),
    yoyo: (an) => {
      const x = fit([0, -4], [16, -38], [72, 62], [74, 94]);
      return { over: [place(I.yoyo, an, x), P('M84 86 q4 4 0 10 M88 84 q5 6 0 14', 'fx')], paws: [[72, 62]], mood: 'smug' };
    },
    mitten: () => ({ over: [place(I.mitten, {}, at([0, -10], [74, 60], 12, 0.85)), P('M88 48 q4 6 0 12 M92 44 q6 9 0 18', 'fx')], mood: 'smug' }),
    cactus: () => ({ over: [place(I.cactus, {}, at([4, -20], [60, 84], -4, 0.85)), P('M48 66 l-3 -4 M70 62 l3 -4 M74 74 l5 -1', 'fx')], paws: [[52, 88], [68, 90]], mood: 'grumpy' }),
    pumpkin: () => ({ over: [place(I.pumpkin, {}, at([4, -14], [58, 86], 0, 1.05)), P('M48 82 L52 78 L55 83 Z', 'carve'), P('M60 82 L64 78 L67 83 Z', 'carve'),
      P('M49 90 L53 88 L56 91 L59 88 L62 91 L65 88 L68 90 L64 94 L54 94 Z', 'carve')], paws: [[42, 88], [74, 90]], mood: 'sly' }),
    // ---- tools in use
    broom: () => {
      const x = fit([11.1, -54.3], [-13.2, 22.2], [16, 94], [86, 62]);
      return { over: [place(I.broom, {}, x), C(8, 96, 3, 'dust'), C(4, 90, 2, 'dust'), C(26, 98, 2.4, 'dust')], paws: [x.pt([0, -6]), x.pt([-8, 10])], mood: 'grumpy' };
    },
    rake: () => {
      const x = fit([10, -50], [-6, 16], [18, 94], [80, 52]);
      return { over: [place(I.rake, {}, x), P('M6 98 q3 -4 6 0 q-3 3 -6 0 Z', 'leaf'), P('M30 99 q3 -4 6 0 q-3 3 -6 0 Z', 'leaf')], paws: [x.pt([0, -10]), x.pt([-4, 6])], mood: 'grumpy' };
    },
    shovel: () => {
      const x = fit([8, -50], [-8, 16], [20, 94], [80, 54]);
      return { over: [place(I.shovel, {}, x), C(8, 92, 2.4, 'dirt'), C(14, 86, 1.8, 'dirt'), C(4, 84, 1.4, 'dirt')], paws: [x.pt([0, -12]), x.pt([-5, 6])], mood: 'grumpy' };
    },
    skateboard: () => ({ over: [P('M4 90 Q2 86 8 87 L76 87 Q82 86 80 90 L78 93 L6 93 Z'), P('M10 88 L74 88', 'light'), C(18, 97, 3, 'dark'), C(66, 97, 3, 'dark'),
      P('M84 70 l8 0 M86 78 l8 0', 'fx')], mood: 'smug' }),
    pillow: (an) => ({ over: [...I.pillow.s(an), ...zz(an.head[0] + an.head[2] + 2, an.top[1] + 6)], paws: I.pillow.paws, mood: 'sleepy' }),
  };
  // Moods the thing gives when it has no use of its own.
  const MOOD = { blanket: 'sleepy', sweater: 'smug', bathtub: 'grumpy', sock: 'grumpy', bucket: 'grumpy', saucepan: 'grumpy', bowtie: 'smug', flowerpot: 'smug', beanie: 'sly',
    suitcase: 'wary', rocket: 'smug', tractor: 'smug', scooter: 'smug', doormat: 'grumpy', wheelbarrow: 'sly', balloon: 'wary', kite: 'smug', backpack: 'wary' };

  // ---------- names: [English, German]
  const ANIMAL_NAMES = {
    aardvark: ['Aardvark', 'Erdferkel'],
    anteater: ['Anteater', 'Ameisenbär'],
    armadillo: ['Armadillo', 'Gürteltier'],
    axolotl: ['Axolotl', 'Axolotl'],
    badger: ['Badger', 'Dachs'],
    bat: ['Bat', 'Fledermaus'],
    bear: ['Bear', 'Bär'],
    beetle: ['Beetle', 'Käfer'],
    bison: ['Bison', 'Bison'],
    bumblebee: ['Bumblebee', 'Hummel'],
    capybara: ['Capybara', 'Capybara'],
    caterpillar: ['Caterpillar', 'Raupe'],
    chameleon: ['Chameleon', 'Chamäleon'],
    chicken: ['Chicken', 'Huhn'],
    chinchilla: ['Chinchilla', 'Chinchilla'],
    cow: ['Cow', 'Kuh'],
    crab: ['Crab', 'Krabbe'],
    cricket: ['Cricket', 'Grille'],
    crocodile: ['Crocodile', 'Krokodil'],
    crow: ['Crow', 'Krähe'],
    dolphin: ['Dolphin', 'Delfin'],
    donkey: ['Donkey', 'Esel'],
    duck: ['Duck', 'Ente'],
    ferret: ['Ferret', 'Frettchen'],
    firefly: ['Firefly', 'Glühwürmchen'],
    flamingo: ['Flamingo', 'Flamingo'],
    frog: ['Frog', 'Frosch'],
    gecko: ['Gecko', 'Gecko'],
    giraffe: ['Giraffe', 'Giraffe'],
    goldfish: ['Goldfish', 'Goldfisch'],
    goose: ['Goose', 'Gans'],
    hamster: ['Hamster', 'Hamster'],
    hedgehog: ['Hedgehog', 'Igel'],
    hippo: ['Hippo', 'Nilpferd'],
    hummingbird: ['Hummingbird', 'Kolibri'],
    jellyfish: ['Jellyfish', 'Qualle'],
    kangaroo: ['Kangaroo', 'Känguru'],
    kiwi: ['Kiwi', 'Kiwi'],
    koala: ['Koala', 'Koala'],
    ladybug: ['Ladybug', 'Marienkäfer'],
    lemur: ['Lemur', 'Lemur'],
    llama: ['Llama', 'Lama'],
    lobster: ['Lobster', 'Hummer'],
    lynx: ['Lynx', 'Luchs'],
    magpie: ['Magpie', 'Elster'],
    manatee: ['Manatee', 'Seekuh'],
    meerkat: ['Meerkat', 'Erdmännchen'],
    mole: ['Mole', 'Maulwurf'],
    mongoose: ['Mongoose', 'Mungo'],
    moose: ['Moose', 'Elch'],
    moth: ['Moth', 'Motte'],
    narwhal: ['Narwhal', 'Narwal'],
    newt: ['Newt', 'Molch'],
    octopus: ['Octopus', 'Krake'],
    orca: ['Orca', 'Orca'],
    ostrich: ['Ostrich', 'Strauß'],
    otter: ['Otter', 'Otter'],
    owl: ['Owl', 'Eule'],
    panda: ['Panda', 'Panda'],
    parrot: ['Parrot', 'Papagei'],
    peacock: ['Peacock', 'Pfau'],
    pelican: ['Pelican', 'Pelikan'],
    pig: ['Pig', 'Schwein'],
    platypus: ['Platypus', 'Schnabeltier'],
    pufferfish: ['Pufferfish', 'Kugelfisch'],
    raccoon: ['Raccoon', 'Waschbär'],
    rhino: ['Rhino', 'Nashorn'],
    seahorse: ['Seahorse', 'Seepferdchen'],
    seal: ['Seal', 'Robbe'],
    sheep: ['Sheep', 'Schaf'],
    shrimp: ['Shrimp', 'Garnele'],
    sloth: ['Sloth', 'Faultier'],
    snail: ['Snail', 'Schnecke'],
    squid: ['Squid', 'Tintenfisch'],
    squirrel: ['Squirrel', 'Eichhörnchen'],
    starfish: ['Starfish', 'Seestern'],
    swan: ['Swan', 'Schwan'],
    tapir: ['Tapir', 'Tapir'],
    toad: ['Toad', 'Kröte'],
    tortoise: ['Tortoise', 'Schildkröte'],
    toucan: ['Toucan', 'Tukan'],
    turkey: ['Turkey', 'Truthahn'],
    walrus: ['Walrus', 'Walross'],
    wolf: ['Wolf', 'Wolf'],
    wombat: ['Wombat', 'Wombat'],
    woodpecker: ['Woodpecker', 'Specht'],
    yak: ['Yak', 'Yak'],
    zebra: ['Zebra', 'Zebra'],
    mosquito: ['Mosquito', 'Moskito'],
    cat: ['Cat', 'Katze'],
    dog: ['Dog', 'Hund'],
    fox: ['Fox', 'Fuchs'],
    rabbit: ['Rabbit', 'Hase'],
    mouse: ['Mouse', 'Maus'],
    lion: ['Lion', 'Löwe'],
    tiger: ['Tiger', 'Tiger'],
    horse: ['Horse', 'Pferd'],
    goat: ['Goat', 'Ziege'],
    penguin: ['Penguin', 'Pinguin'],
    shark: ['Shark', 'Hai'],
    elephant: ['Elephant', 'Elefant'],
    monkey: ['Monkey', 'Affe'],
    eagle: ['Eagle', 'Adler'],
    boar: ['Boar', 'Wildschwein'],
  };
  const THING_NAMES = {
    balloon: ['Balloon', 'Luftballon'],
    plunger: ['Plunger', 'Pömpel'],
    sweater: ['Sweater', 'Pullover'],
    cowbell: ['Cowbell', 'Kuhglocke'],
    dumpling: ['Dumpling', 'Knödel'],
    hairbrush: ['Hairbrush', 'Haarbürste'],
    xylophone: ['Xylophone', 'Xylofon'],
    flowerpot: ['Flowerpot', 'Blumentopf'],
    pillow: ['Pillow', 'Kissen'],
    broom: ['Broom', 'Besen'],
    teapot: ['Teapot', 'Teekanne'],
    donut: ['Donut', 'Donut'],
    lamp: ['Lamp', 'Lampe'],
    sponge: ['Sponge', 'Schwamm'],
    eraser: ['Eraser', 'Radiergummi'],
    ladle: ['Ladle', 'Schöpfkelle'],
    coconut: ['Coconut', 'Kokosnuss'],
    doormat: ['Doormat', 'Fußmatte'],
    cheese: ['Cheese', 'Käse'],
    radish: ['Radish', 'Radieschen'],
    noodle: ['Noodle', 'Nudel'],
    rocket: ['Rocket', 'Rakete'],
    sock: ['Sock', 'Socke'],
    cactus: ['Cactus', 'Kaktus'],
    beanie: ['Beanie', 'Mütze'],
    muffin: ['Muffin', 'Muffin'],
    clock: ['Clock', 'Wecker'],
    postcard: ['Postcard', 'Postkarte'],
    tractor: ['Tractor', 'Traktor'],
    biscuit: ['Biscuit', 'Keks'],
    scooter: ['Scooter', 'Roller'],
    yoyo: ['Yo-Yo', 'Jojo'],
    pancake: ['Pancake', 'Pfannkuchen'],
    popcorn: ['Popcorn', 'Popcorn'],
    mitten: ['Mitten', 'Fäustling'],
    accordion: ['Accordion', 'Akkordeon'],
    meatball: ['Meatball', 'Frikadelle'],
    toaster: ['Toaster', 'Toaster'],
    croissant: ['Croissant', 'Croissant'],
    kite: ['Kite', 'Drachen'],
    waffle: ['Waffle', 'Waffel'],
    pencil: ['Pencil', 'Bleistift'],
    slipper: ['Slipper', 'Hausschuh'],
    bagpipe: ['Bagpipe', 'Dudelsack'],
    blanket: ['Blanket', 'Kuscheldecke'],
    domino: ['Domino', 'Dominostein'],
    paperclip: ['Paperclip', 'Büroklammer'],
    skateboard: ['Skateboard', 'Skateboard'],
    trombone: ['Trombone', 'Posaune'],
    banjo: ['Banjo', 'Banjo'],
    kettle: ['Kettle', 'Wasserkocher'],
    umbrella: ['Umbrella', 'Regenschirm'],
    sandwich: ['Sandwich', 'Butterbrot'],
    suitcase: ['Suitcase', 'Koffer'],
    pretzel: ['Pretzel', 'Brezel'],
    marble: ['Marble', 'Murmel'],
    pineapple: ['Pineapple', 'Ananas'],
    lantern: ['Lantern', 'Laterne'],
    bathtub: ['Bathtub', 'Badewanne'],
    potato: ['Potato', 'Kartoffel'],
    avocado: ['Avocado', 'Avocado'],
    rake: ['Rake', 'Harke'],
    burrito: ['Burrito', 'Burrito'],
    marshmallow: ['Marshmallow', 'Marshmallow'],
    teaspoon: ['Teaspoon', 'Teelöffel'],
    ruler: ['Ruler', 'Lineal'],
    toothbrush: ['Toothbrush', 'Zahnbürste'],
    saucepan: ['Saucepan', 'Kochtopf'],
    shovel: ['Shovel', 'Schaufel'],
    backpack: ['Backpack', 'Rucksack'],
    bongo: ['Bongo', 'Bongo'],
    tambourine: ['Tambourine', 'Tamburin'],
    bowtie: ['Bowtie', 'Fliege'],
    turnip: ['Turnip', 'Rübe'],
    bucket: ['Bucket', 'Eimer'],
    frisbee: ['Frisbee', 'Frisbee'],
    teacup: ['Teacup', 'Teetasse'],
    kazoo: ['Kazoo', 'Kazoo'],
    taco: ['Taco', 'Taco'],
    wheelbarrow: ['Wheelbarrow', 'Schubkarre'],
    pumpkin: ['Pumpkin', 'Kürbis'],
    ukulele: ['Ukulele', 'Ukulele'],
  };
  // The 200 combinations, drawn once by lot from the animal and thing name lists
  // (only words that work in English and German, names of at most 28 characters).
  const COMBOS = [
    'aardvark-balloon', 'aardvark-plunger', 'aardvark-sweater', 'anteater-cowbell', 'anteater-dumpling', 'armadillo-hairbrush',
    'armadillo-xylophone', 'axolotl-dumpling', 'axolotl-flowerpot', 'axolotl-pillow', 'badger-broom', 'badger-flowerpot',
    'badger-teapot', 'bat-donut', 'bat-teapot', 'bear-lamp', 'beetle-sponge', 'bison-eraser',
    'bison-ladle', 'bison-teapot', 'bumblebee-coconut', 'bumblebee-doormat', 'capybara-cheese', 'capybara-radish',
    'capybara-sweater', 'caterpillar-noodle', 'caterpillar-pillow', 'caterpillar-rocket', 'chameleon-radish', 'chameleon-sock',
    'chicken-cactus', 'chicken-eraser', 'chinchilla-beanie', 'chinchilla-cheese', 'chinchilla-muffin', 'cow-beanie',
    'cow-clock', 'cow-postcard', 'cow-tractor', 'crab-biscuit', 'crab-eraser', 'crab-scooter',
    'crab-yoyo', 'cricket-pancake', 'cricket-popcorn', 'crocodile-biscuit', 'crocodile-mitten', 'crow-teapot',
    'dolphin-accordion', 'donkey-meatball', 'donkey-toaster', 'duck-clock', 'ferret-croissant', 'ferret-donut',
    'ferret-tractor', 'firefly-kite', 'firefly-waffle', 'flamingo-pencil', 'flamingo-slipper', 'frog-bagpipe',
    'gecko-blanket', 'gecko-sweater', 'giraffe-blanket', 'giraffe-domino', 'giraffe-lamp', 'giraffe-paperclip',
    'giraffe-skateboard', 'giraffe-sweater', 'giraffe-trombone', 'goldfish-accordion', 'goldfish-banjo', 'goldfish-beanie',
    'goldfish-plunger', 'goose-kettle', 'hamster-waffle', 'hedgehog-umbrella', 'hippo-sandwich', 'hippo-skateboard',
    'hummingbird-suitcase', 'jellyfish-balloon', 'jellyfish-yoyo', 'kangaroo-pretzel', 'kiwi-xylophone', 'koala-trombone',
    'koala-xylophone', 'ladybug-biscuit', 'ladybug-cowbell', 'ladybug-marble', 'ladybug-pineapple', 'lemur-banjo',
    'lemur-radish', 'llama-doormat', 'llama-mitten', 'lobster-meatball', 'lobster-pencil', 'lynx-lantern',
    'lynx-scooter', 'lynx-tractor', 'magpie-bathtub', 'magpie-potato', 'manatee-balloon', 'manatee-paperclip',
    'meerkat-avocado', 'meerkat-noodle', 'meerkat-rake', 'mole-burrito', 'mole-marshmallow', 'mole-rocket',
    'mole-teaspoon', 'mongoose-paperclip', 'mongoose-umbrella', 'moose-ruler', 'moose-scooter', 'moose-toothbrush',
    'moth-eraser', 'narwhal-accordion', 'newt-clock', 'newt-noodle', 'newt-tractor', 'newt-waffle',
    'octopus-muffin', 'octopus-saucepan', 'orca-banjo', 'orca-shovel', 'ostrich-domino', 'ostrich-flowerpot',
    'otter-broom', 'otter-paperclip', 'otter-ruler', 'otter-xylophone', 'owl-backpack', 'panda-bongo',
    'panda-cactus', 'parrot-bagpipe', 'parrot-mitten', 'parrot-scooter', 'parrot-umbrella', 'peacock-clock',
    'pelican-blanket', 'pelican-lantern', 'pelican-mitten', 'pelican-rocket', 'pelican-waffle', 'pig-bagpipe',
    'platypus-broom', 'pufferfish-avocado', 'raccoon-blanket', 'raccoon-ruler', 'raccoon-tambourine', 'rhino-bongo',
    'rhino-bowtie', 'rhino-ruler', 'rhino-tractor', 'rhino-turnip', 'seahorse-bucket', 'seahorse-frisbee',
    'seal-broom', 'seal-domino', 'seal-marshmallow', 'sheep-tractor', 'sheep-waffle', 'shrimp-balloon',
    'sloth-balloon', 'sloth-hairbrush', 'snail-suitcase', 'snail-trombone', 'squid-bagpipe', 'squid-plunger',
    'squid-sock', 'squid-teacup', 'squirrel-biscuit', 'squirrel-cactus', 'squirrel-eraser', 'squirrel-sock',
    'starfish-balloon', 'starfish-clock', 'swan-kazoo', 'swan-rocket', 'tapir-dumpling', 'tapir-pretzel',
    'tapir-saucepan', 'toad-dumpling', 'toad-xylophone', 'tortoise-sandwich', 'toucan-mitten', 'turkey-bathtub',
    'turkey-ruler', 'walrus-marshmallow', 'walrus-radish', 'walrus-taco', 'walrus-xylophone', 'wolf-wheelbarrow',
    'wombat-muffin', 'woodpecker-hairbrush', 'yak-cactus', 'yak-pumpkin', 'yak-trombone', 'yak-ukulele',
    'zebra-teapot', 'zebra-umbrella',
  ];
  // The 100 fantasy combinations, drawn by lot: 40 classes with two or three animals each; the 16
  // animals that came with them twice each, the others at most once (the Necromancer Cow and the
  // Warrior Mosquito were wished for).
  const FANTASY = [
    'mosquito-warrior', 'rabbit-warrior', 'mosquito-knight', 'goat-knight', 'eagle-paladin',
    'tiger-paladin', 'goat-barbarian', 'elephant-barbarian', 'fox-berserker', 'tiger-berserker',
    'dog-berserker', 'cat-gladiator', 'elephant-gladiator', 'mouse-samurai', 'monkey-samurai',
    'penguin-samurai', 'horse-fencer', 'dog-fencer', 'rabbit-fencer', 'horse-valkyrie',
    'lion-valkyrie', 'penguin-pirate', 'eagle-pirate', 'boar-pirate', 'boar-monk',
    'monkey-monk', 'shark-ninja', 'lion-ninja', 'shark-rogue', 'fox-rogue',
    'cat-thief', 'mouse-thief', 'pelican-thief', 'manatee-archer', 'mongoose-archer',
    'dolphin-hunter', 'llama-hunter', 'ladybug-king', 'owl-king', 'starfish-king',
    'caterpillar-wizard', 'octopus-wizard', 'magpie-wizard', 'crab-witch', 'zebra-witch',
    'cow-necromancer', 'bumblebee-necromancer', 'frog-necromancer', 'crocodile-pyromancer', 'peacock-pyromancer',
    'jellyfish-cryomancer', 'capybara-cryomancer', 'raccoon-stormcaller', 'duck-stormcaller', 'hummingbird-stormcaller',
    'chicken-druid', 'toad-druid', 'tortoise-seer', 'lobster-seer', 'shrimp-seer',
    'walrus-alchemist', 'beetle-alchemist', 'lynx-bard', 'bat-bard', 'squirrel-cleric',
    'cricket-cleric', 'panda-cleric', 'rhino-healer', 'bear-healer', 'moose-healer',
    'meerkat-summoner', 'snail-summoner', 'donkey-summoner', 'tapir-shaman', 'mole-shaman',
    'yak-shaman', 'ostrich-chronomancer', 'hedgehog-chronomancer', 'narwhal-chronomancer', 'anteater-astrologer',
    'gecko-astrologer', 'turkey-astrologer', 'kiwi-scholar', 'sloth-scholar', 'firefly-jester',
    'sheep-jester', 'chinchilla-jester', 'moth-vampire', 'toucan-vampire', 'koala-vampire',
    'axolotl-dragonrider', 'crow-dragonrider', 'platypus-blacksmith', 'badger-blacksmith', 'pufferfish-blacksmith',
    'seal-tamer', 'wolf-tamer', 'bison-tamer', 'wombat-bomber', 'hamster-bomber',
  ];

  const byId = (list) => Object.fromEntries(list.map((x) => [x.id, x]));
  const A = byId(ANIMALS);
  const I = byId(ITEMS);
  const CL = byId(CLASSES);
  const ALL = [...COMBOS, ...FANTASY];
  const LIST = ALL.map((id) => {
    const [animal, item] = id.split('-');
    return CL[item] ? { id, animal, cls: item } : { id, animal, item };
  });
  const IDS = new Set(ALL);

  // A dark jewel tone per avatar, like the app's own background, picked from its id.
  const TONES = ['#3b1822', '#0f3036', '#171c38', '#18301f', '#2d1838', '#33200f', '#1d2734', '#3a2c10', '#26122a', '#10292a'];
  const hashOf = (id) => { let h = 7; for (const ch of id) h = (h * 131 + ch.charCodeAt(0)) >>> 0; return h; };
  const bgOf = (id) => TONES[hashOf(id) % TONES.length];
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const GOLD = '#e7c06a';
  const INK = '#1f1915';

  // ---------- eyes and moods
  const num = (v) => Number(v);
  const bbox = (d) => {
    const n = (d.match(/-?\d*\.?\d+/g) || []).map(Number);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i + 1 < n.length; i += 2) { x0 = Math.min(x0, n[i]); x1 = Math.max(x1, n[i]); y0 = Math.min(y0, n[i + 1]); y1 = Math.max(y1, n[i + 1]); }
    return [x0, y0, x1, y1];
  };
  const contains = ([tag, at], x, y) => {
    if (tag === 'circle') return (x - at.cx) ** 2 + (y - at.cy) ** 2 <= at.r ** 2;
    if (tag === 'ellipse') return ((x - at.cx) / at.rx) ** 2 + ((y - at.cy) / at.ry) ** 2 <= 1;
    if (tag === 'path' && !/[a-z]/.test(at.d.replace(/[zZ]/g, ''))) { const [x0, y0, x1, y1] = bbox(at.d); return x >= x0 && x <= x1 && y >= y0 && y <= y1; }
    return false;
  };
  const SKIN = (r) => !['line', 'eye', 'nose', 'glow', 'blush', 'smile', 'white', 'hole'].includes(r) && !String(r).startsWith('thick');
  // The eyes of an animal: each with its size and the colour of the face around it (for the lids).
  function eyesOf(a) {
    const out = [];
    const seen = new Set();
    a.shapes.forEach((s, i) => {
      const [tag, at, role] = s;
      if (role !== 'eye' || (tag !== 'circle' && tag !== 'ellipse')) return;
      const cx = num(at.cx), cy = num(at.cy);
      const rx = num(at.r || at.rx), ry = num(at.r || at.ry);
      if (rx < 1.4) return;
      const before = a.shapes.slice(0, i).reverse();
      const white = before.find((b) => b[2] === 'white' && (b[0] === 'circle' || b[0] === 'ellipse') && contains(b, cx, cy));
      let e = { cx, cy, rx, ry };
      let from = before;
      if (white) {
        if (seen.has(white)) return;
        seen.add(white);
        const w = white[1];
        e = { cx: num(w.cx), cy: num(w.cy), rx: num(w.r || w.rx), ry: num(w.r || w.ry) };
        from = a.shapes.slice(0, a.shapes.indexOf(white)).reverse();
      }
      let face = from.find((b) => SKIN(b[2]) && contains(b, e.cx, e.cy));
      // A small round patch right round the eye is the eyeball (chameleon, frog, owl): the lid covers it.
      if (!white && face && face[2] !== 'main' && (face[0] === 'circle' || face[0] === 'ellipse')) {
        const f = face[1];
        const R = num(f.r || f.rx), Ry = num(f.r || f.ry);
        if (R <= 10.5 && R >= rx * 1.4 && !seen.has(face)) {
          seen.add(face);
          e = { cx: num(f.cx), cy: num(f.cy), rx: R, ry: Ry };
          const rest = a.shapes.slice(0, a.shapes.indexOf(face)).reverse();
          face = rest.find((b) => SKIN(b[2]) && contains(b, e.cx, e.cy));
        } else if (seen.has(face)) return;
      }
      e.face = a.lid || (face ? face[2] : 'main');
      out.push(e);
    });
    return out;
  }
  // f: how far the lid comes down (0 open … 1 shut); m: its slant (positive = lower towards the nose).
  const MOODS = { sly: { f: 0.5, m: 0 }, smug: { f: 0.46, m: -0.32 }, grumpy: { f: 0.42, m: 0.5, brow: 1 }, wary: { f: 0.18, m: 0, brow: 2 }, sleepy: { f: 0.88, m: 0, lash: 1 },
    hurt: { f: 0.34, m: -0.42, brow: 2 } };
  const MOOD_ROLL = ['sly', 'smug', 'grumpy', 'wary'];
  const f2 = (v) => +v.toFixed(2);
  function lids(eyes, mood) {
    const M = MOODS[mood] || MOODS.sly;
    const out = [];
    for (const e of eyes) {
      const m = e.cx < 42 ? M.m : -M.m;
      const line = (x) => e.cy - e.ry + M.f * 2 * e.ry + m * (x - e.cx);
      const N = 44;
      const pts = [];
      for (let i = 0; i < N; i++) { const t = (2 * Math.PI * i) / N; pts.push([e.cx + e.rx * Math.cos(t), e.cy + e.ry * Math.sin(t)]); }
      const poly = [];
      const edge = [];
      for (let i = 0; i < N; i++) {
        const p = pts[i], q = pts[(i + 1) % N];
        const gp = p[1] - line(p[0]), gq = q[1] - line(q[0]);
        if (gp < 0) poly.push(p);
        if ((gp < 0) !== (gq < 0)) {
          const k = gp / (gp - gq);
          const c = [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
          poly.push(c);
          edge.push(c);
        }
      }
      if (poly.length < 3) continue;
      out.push(['path', { d: 'M' + poly.map(([x, y]) => `${f2(x)} ${f2(y)}`).join(' L') + ' Z' }, `lid:${e.face}`]);
      if (edge.length === 2) {
        const [p, q] = edge;
        out.push(['path', { d: `M${f2(p[0])} ${f2(p[1])} L${f2(q[0])} ${f2(q[1])}` }, 'brow']);
        if (M.lash) {
          const lx = (p[0] + q[0]) / 2, ly = (p[1] + q[1]) / 2;
          out.push(['path', { d: `M${f2(lx - e.rx * 0.5)} ${f2(ly + 0.4)} l-.6 1.4 M${f2(lx)} ${f2(ly + 0.6)} l0 1.5 M${f2(lx + e.rx * 0.5)} ${f2(ly + 0.4)} l.6 1.4` }, 'line']);
        }
      }
      const r = Math.max(e.rx, 2.6);
      const inner = e.cx < 42 ? 1 : -1;
      if (M.brow === 1) out.push(['path', { d: `M${f2(e.cx - inner * r * 1.3)} ${f2(e.cy - e.ry - r * 1.05)} L${f2(e.cx + inner * r * 1.15)} ${f2(e.cy - e.ry - r * 0.25)}` }, 'brow']);
      if (M.brow === 2 && e.cx > 42) out.push(['path', { d: `M${f2(e.cx - r * 1.2)} ${f2(e.cy - e.ry - r * 0.7)} Q${f2(e.cx)} ${f2(e.cy - e.ry - r * 1.7)} ${f2(e.cx + r * 1.2)} ${f2(e.cy - e.ry - r * 0.8)}` }, 'brow']);
    }
    return out;
  }
  // The mouth line, reshaped by the mood.
  function mouthOf(d, mood) {
    const m = d.match(/M(-?[\d.]+) (-?[\d.]+) Q(-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/);
    if (!m) return d;
    const x0 = +m[1], y = +m[2], cx = +m[3], x1 = +m[5];
    const w = (x1 - x0) / 2;
    switch (mood) {
      case 'grumpy': return `M${x0} ${y + 1.6} Q${cx} ${y - 1.2} ${x1} ${y + 1.6}`;
      case 'sleepy': return `M${f2(cx - w * 0.5)} ${y + 1} Q${cx} ${y + 1.8} ${f2(cx + w * 0.5)} ${y + 1}`;
      case 'wary': case 'hurt': return `M${x0} ${y + 1} q${f2(w / 2)} -1.6 ${f2(w)} 0 q${f2(w / 2)} 1.6 ${f2(w)} 0`;
      default: return `M${x0} ${y + 0.6} Q${cx} ${y + 1.8} ${x1} ${y - 1.8} M${x1 - 0.4} ${y - 2.8} l1.2 1.6`;
    }
  }

  // The layers of one avatar: under (behind the animal), the animal (with worn things slotted in
  // after its body), its lids and brows, over (in front) and the paws on top. Each entry is [shape, palette].
  const PLAIN = new Set([BODY()[1].d, NECKBODY()[1].d]);
  function compose(id) {
    if (!IDS.has(id)) return null;
    const [aid, iid] = id.split('-');
    const a = A[aid];
    const t = I[iid] || (CL[iid] && { ...CL[iid], kind: 'class' });
    if (!a || !t) return null;
    const head = a.head || [42, 48, 22, 20];
    const eyes = eyesOf(a);
    const anchors = { head, top: a.top || [42, 28], neck: a.neck || 69, mouth: a.mouth || [42, 61], eyes, tid: iid };
    const ap = a.pal, tp = t.pals ? t.pals[hashOf(id) % t.pals.length] : t.pal;
    let under = [], over = [], worn = [], paws = [];
    let mood = MOOD[iid] || MOOD_ROLL[hashOf(aid) % MOOD_ROLL.length];
    const use = t.kind === 'class' ? null : USE[iid];
    if (t.kind === 'class') {
      // A class: hat, glasses or mask, necklace, robe (only over the plain body) and its gear.
      mood = t.mood || mood;
      if (t.top) {
        const s = clamp(head[2] / 22, 0.65, 0.95);
        let y = Math.max(anchors.top[1], (t.top.h || 0) * s + 2);
        if (eyes.length) y = Math.min(y, Math.min(...eyes.map((e) => e.cy - e.ry)) - 6 * s - 1);
        over.push(G(`translate(${anchors.top[0]} ${y.toFixed(1)}) scale(${s.toFixed(2)})`, t.top.s(anchors)));
      }
      if (t.face) over.unshift(...t.face(anchors));
      if (t.neck) over.push(G(`translate(42 ${anchors.neck}) scale(${clamp(head[2] / 22, 0.75, 1.1).toFixed(2)})`, t.neck(anchors)));
      const g = t.gear ? t.gear(anchors) : {};
      under.push(...(g.under || []));
      over.push(...(g.over || []));
      paws = g.paws || [];
      if (t.body && PLAIN.has(a.shapes[0][1].d)) worn = t.body(anchors);
    } else if (use) {
      const u = use(anchors);
      under = u.under || [];
      over = u.over || [];
      paws = u.paws || [];
      mood = u.mood || mood;
    } else {
      const items = t.s(anchors);
      switch (t.kind) {
        case 'hand': over.push(G(`translate(${HAND[0]} ${HAND[1]})`, items)); if (!t.nopaw) paws = [HAND]; break;
        case 'top': {
          const s = clamp(head[2] / 22, 0.65, 0.95);
          let y = Math.max(anchors.top[1], (t.h || 0) * s + 2);
          // keep the brim above the eyes
          if (eyes.length) y = Math.min(y, Math.min(...eyes.map((e) => e.cy - e.ry)) - 6 * s - 1);
          over.push(G(`translate(${anchors.top[0]} ${y.toFixed(1)}) scale(${s.toFixed(2)})`, items)); break;
        }
        case 'neck': {
          const s = clamp(head[2] / 22, 0.75, 1.1);
          over.push(G(`translate(42 ${anchors.neck}) scale(${s.toFixed(2)})`, items)); break;
        }
        case 'mouth': over.push(G(`translate(${anchors.mouth[0]} ${anchors.mouth[1]})`, items)); break;
        case 'reach': case 'float': over.push(...items); paws = [HAND]; break;
        case 'ride': case 'front': over.push(...items); paws = t.paws || []; break;
        case 'body': worn = items; break;
        case 'back': under.push(...t.under(anchors)); worn = items; break;
      }
    }
    const cut = a.bodyEnd ?? 1;
    const animal = [...a.shapes.slice(0, cut).map((s) => [s, ap]), ...worn.map((s) => [s, tp]), ...a.shapes.slice(cut).map((s) => [s, ap])];
    const face = lids(eyes, mood).map((s) => [s, ap]);
    const pawShapes = paws.flatMap(([x, y]) => PAWS[a.paw || 'paw'](x, y, a.pawRole || 'main')).map((s) => [s, ap]);
    return { id, a, t, head, anchors, mood, bg: bgOf(id), under: under.map((s) => [s, tp]), animal, face, over: over.map((s) => [s, tp]), paws: pawShapes };
  }

  // ---------- hurt
  // Below 30 % life an avatar looks battered: a bandage round the head or a bump with a plaster, a
  // black eye or a plaster on the cheek, dizzy stars or a sweat drop, and a worried face. Which of
  // them, the avatar's id decides. Drawn from the head and eye positions, so it fits every animal.
  const HURT = { main: '#f3ecdc', light: '#e9b48a', dark: '#b89a7a', accent: '#9ad0f0', x1: '#b3172b' };
  // A trickle of blood running down from x/y, ending in a drop.
  const trickle = (x, y, n = 10) => [P(`M${f2(x - 1.7)} ${f2(y)} Q${f2(x - 2.1)} ${f2(y + n * 0.6)} ${f2(x - 0.4)} ${f2(y + n)} Q${f2(x + 1.9)} ${f2(y + n * 0.5)} ${f2(x + 1.7)} ${f2(y)} Z`, 'x1'),
    P(`M${f2(x - 0.4)} ${f2(y + n - 1)} Q${f2(x - 2.4)} ${f2(y + n + 2.6)} ${f2(x - 0.4)} ${f2(y + n + 3.4)} Q${f2(x + 1.6)} ${f2(y + n + 2.6)} ${f2(x - 0.4)} ${f2(y + n - 1)} Z`, 'x1')];
  const plaster = (x, y, deg, k = 1.3) => G(`translate(${f2(x)} ${f2(y)}) rotate(${deg}) scale(${k})`, [P('M-5.5 -1.7 L5.5 -1.7 L5.5 1.7 L-5.5 1.7 Z', 'light'),
    P('M-1.7 -5.5 L1.7 -5.5 L1.7 5.5 L-1.7 5.5 Z', 'light'), C(-0.6, -0.6, 0.35, 'dark'), C(0.6, 0.6, 0.35, 'dark')]);
  function hurt(c) {
    const [hx, hy, rx, ry] = c.head;
    const eyes = c.anchors.eyes;
    const h = hashOf(c.id);
    const eyeTop = eyes.length ? Math.min(...eyes.map((e) => e.cy - e.ry)) : hy - ry * 0.3;
    const head = [], top = [], clip = [];
    const crown = Math.min(hy - ry, eyeTop - 3); // the top of the head, above the eyes also for eyes on stalks
    const nearEye = (x, y, d) => eyes.some((e) => Math.hypot((x - e.cx) / (e.rx + d), (y - e.cy) / (e.ry + d)) < 1);
    // A bandage round the head above the eyes, cut to the head, with its knot at the side; where the eyes
    // sit too high for it, a bump with a plaster instead.
    const y2 = eyeTop - 2;
    const y1 = Math.max(hy - ry + 1, eyeTop - 10);
    if (y2 - y1 >= 4.5 && !(h % 3 === 0)) {
      const x0 = hx - rx - 3, x1 = hx + rx + 3;
      clip.push(['g', { 'clip-path': `url(#vlh-${c.id})` }, [P(`M${f2(x0)} ${f2(y1 + 1.5)} L${f2(x1)} ${f2(y1 - 1.5)} L${f2(x1)} ${f2(y2 - 1.5)} L${f2(x0)} ${f2(y2 + 1.5)} Z`),
        L(`M${f2(hx - rx * 0.4)} ${f2(y1 + 1.2)} l1.6 ${f2(y2 - y1 - 1)} M${f2(hx + rx * 0.2)} ${f2(y1 + 0.4)} l1.6 ${f2(y2 - y1 - 1)}`),
        E(f2(hx - rx * 0.62), f2((y1 + y2) / 2), 3.4, f2((y2 - y1) * 0.34), 'x1'), E(f2(hx - rx * 0.62 + 3), f2((y1 + y2) / 2 + 0.8), 1.4, 1, 'x1')]]);
      const kx = hx + rx * 0.86, ky = (y1 + y2) / 2 - 1.4;
      head.push(P(`M${f2(kx)} ${f2(ky)} q8 -6 11 -1 q-5 1 -10 3 Z`), P(`M${f2(kx)} ${f2(ky + 1)} q9 1 9 7 q-4 -2 -9 -5 Z`), C(kx, ky + 0.4, 2.2));
    } else {
      const bx = hx - rx * 0.4, by = crown + 1;
      head.push(['ellipse', { cx: f2(bx), cy: f2(by), rx: 4.5, ry: 3.6 }, 'bump'], plaster(bx, by - 1.5, 25, 1));
    }
    // Blood: a trickle down the side of the head, clear of the eyes, and a few drops below.
    let tx = hx - rx * 0.72;
    const ty = h % 3 === 0 || y2 - y1 < 4.5 ? crown + 4 : y2;
    for (let i = 0; i < 6 && eyes.some((e) => Math.abs(tx - e.cx) < e.rx + 3 && ty + 14 > e.cy - e.ry); i++) tx -= 1.5;
    head.push(...trickle(tx, ty, 9 + (h % 4)));
    top.push(E(24, 97, 2.4, 1.2, 'x1'), E(30, 99, 1.4, 0.8, 'x1'), C(20, 94, 0.9, 'x1'));
    // A black eye, or a plaster on the cheek (moved down while it would touch an eye).
    // It sits on the outer cheek and moves outwards, never onto the mouth or the snout.
    const [mx, my] = c.anchors.mouth || [hx, hy + ry * 0.5];
    const clear = (x, y) => !nearEye(x, y, 6) && Math.hypot((x - mx) / 13, (y - my) / 9) >= 1;
    const cheek = (side) => {
      let x = hx + side * rx * 0.62, y = hy + ry * 0.12;
      for (let i = 0; i < 10 && !clear(x, y); i++) x += side * 1.2;
      return clear(x, y) && Math.abs(x - hx) <= rx + 1 ? plaster(x, y, side < 0 ? -20 : 18, 1.1) : null;
    };
    const right = eyes.filter((e) => e.cx >= hx).sort((p, q) => q.cx - p.cx)[0] || eyes[0];
    if (right && (h >> 1) % 3) top.push(E(right.cx, right.cy, f2(right.rx + 2.2), f2(right.ry + 2.2), 'bruise'));
    else top.push(cheek(1) || E(right ? right.cx : hx, right ? right.cy : hy, 5, 5, 'bruise'));
    if ((h >> 2) % 2) { const pl = cheek(-1); if (pl) top.push(pl); }
    // Dizzy stars over the head, and sometimes a sweat drop at its side.
    const sy = crown - 6;
    top.push(E(hx, sy, f2(rx * 0.85), 3.2, 'pale'), P(star(hx - rx * 0.72, sy + 1.2, 4, 1.7), 'gold'), P(star(hx + rx * 0.25, sy - 2.8, 3.4, 1.4), 'gold'),
      P(star(hx + rx * 0.82, sy + 1.6, 3, 1.3), 'gold'));
    if ((h >> 3) % 2) {
      const dx = hx + rx + 2, dy = hy - ry * 0.2;
      top.push(P(`M${f2(dx)} ${f2(dy - 5.5)} Q${f2(dx + 3.6)} ${f2(dy)} ${f2(dx)} ${f2(dy + 2.4)} Q${f2(dx - 3.6)} ${f2(dy)} ${f2(dx)} ${f2(dy - 5.5)} Z`, 'accent'));
    }
    const def = `<defs><clipPath id="vlh-${c.id}"><ellipse cx="${hx}" cy="${hy}" rx="${rx + 1}" ry="${ry + 1}"/></clipPath></defs>`;
    return { head: [...clip, ...head].map((s) => [s, s[2] === 'bump' ? c.a.pal : HURT]).map(([s, pal]) => (s[2] === 'bump' ? [[s[0], s[1], 'main'], pal] : [s, pal])),
      top: top.map((s) => [s, HURT]), face: lids(eyes, 'hurt').map((s) => [s, c.a.pal]), def };
  }

  // ---------- rendering
  const PENCIL = '#2f2b26';
  const PAPER = '#f6f0e2';
  const attrs = (o) => Object.entries(o).map(([k, v]) => `${k}="${v}"`).join(' ');

  // Painted style: rich colour with light and shade on every shape, wobbly ink lines and hatching,
  // a gold rim light, set in front of a dark jewel-toned night like the rest of the app.
  const SHADE = 'url(#vlp-shade)';
  const FX = { paper: '#efe4cc', tea: '#b8743a', toast: '#e0a868', carve: '#ffd36a', leaf: '#d9782e', dirt: '#5a3a22', gold: GOLD };
  const ROUND = 'stroke-linecap="round" stroke-linejoin="round"';
  function paintAvatar(shape, pal, bg, layer, mood) {
    const [tag, at, role] = shape;
    if (tag === 'g') return `<g ${attrs(at)}>${role.map((s) => paintAvatar(s, pal, bg, layer, mood)).join('')}</g>`;
    const a = role === 'smile' ? attrs({ d: mouthOf(at.d, mood) }) : attrs(at);
    if (role.startsWith('thick:')) {
      const c = pal[role.slice(6)] || FX[role.slice(6)] || pal.main;
      return layer === 'ink' ? `<${tag} ${a} fill="none" stroke="${INK}" stroke-width="4.4" ${ROUND}/>` +
        `<${tag} ${a} fill="none" stroke="${c}" stroke-width="2.4" ${ROUND}/>` : '';
    }
    if (role.startsWith('lid:')) {
      const r = role.slice(4);
      const c = r === 'dark' ? pal.dark || pal.main : pal[r] || pal.main;
      return layer === 'ink' ? `<${tag} ${a} fill="none" stroke="${INK}" stroke-width=".8" ${ROUND}/>` : `<${tag} ${a} fill="${c}"/><${tag} ${a} fill="${SHADE}"/>`;
    }
    if (layer === 'ink') {
      switch (role) {
        case 'glow': case 'blush': case 'dust': case 'pale': case 'fx': case 'bruise': return '';
        case 'bubble': return `<${tag} ${a} fill="none" stroke="#e8f4ff" stroke-width=".7" opacity=".85"/>`;
        case 'eye': case 'nose': {
          let s = `<${tag} ${a} fill="${INK}"/>`;
          const r = Number(at.r || at.rx);
          if (role === 'eye' && r >= 2.2) s += `<circle cx="${(Number(at.cx) + r * 0.35).toFixed(2)}" cy="${(Number(at.cy) - r * 0.38).toFixed(2)}" r="${(r * 0.3).toFixed(2)}" fill="#fff4d8"/>`;
          return s;
        }
        case 'line': case 'smile': return `<${tag} ${a} fill="none" stroke="${INK}" stroke-width="1.5" ${ROUND}/>`;
        case 'brow': return `<${tag} ${a} fill="none" stroke="${INK}" stroke-width="1.7" ${ROUND}/>`;
        case 'lens': return `<${tag} ${a} fill="none" stroke="${INK}" stroke-width="1.3"/><circle cx="${Number(at.cx) - 2}" cy="${Number(at.cy) - 2.4}" r="1.4" fill="#fff"/>`;
        default: return `<${tag} ${a} fill="none" stroke="${INK}" stroke-width="${role === 'white' ? 1 : 1.4}" ${ROUND}/>`;
      }
    }
    switch (role) {
      case 'line': case 'eye': case 'nose': case 'smile': case 'brow': case 'blush': case 'bubble': return '';
      case 'fx': return `<${tag} ${a} fill="none" stroke="${GOLD}" stroke-width="1.2" ${ROUND} opacity=".9"/>`;
      case 'bruise': return `<${tag} ${a} fill="#6a3a8a" opacity=".3"/><${tag} ${a} fill="none" stroke="#5a2a7a" stroke-width="3" opacity=".8"/>`;
      case 'pale': return `<${tag} ${a} fill="none" stroke="#d8e6ee" stroke-width="1" ${ROUND} opacity=".7"/>`;
      case 'dust': return `<${tag} ${a} fill="#d9cbb0" opacity=".3"/>`;
      case 'lens': return `<${tag} ${a} fill="#d6f0fa" opacity=".28"/>`;
      case 'glow': return `<${tag} ${a} fill="${pal.light}" opacity=".5" filter="url(#vlp-bloom)"/>`;
      case 'hole': return `<${tag} ${a} fill="${bg}"/>`;
      case 'white': return `<${tag} ${a} fill="#f6eedc"/><${tag} ${a} fill="${SHADE}"/>`;
      case 'dark': {
        const c = pal.dark || pal.main;
        return `<${tag} ${a} fill="${c}"/><${tag} ${a} fill="${SHADE}"/><${tag} ${a} fill="url(#vlp-hatch)" opacity=".5"/><${tag} ${a} fill="url(#vlp-cross)" mask="url(#vlp-side)" opacity=".65"/>`;
      }
      default: {
        const c = FX[role] || pal[role] || pal.main;
        return `<${tag} ${a} fill="${c}"/><${tag} ${a} fill="${SHADE}"/><${tag} ${a} fill="url(#vlp-hatch)" mask="url(#vlp-side)" opacity=".9"/>`;
      }
    }
  }
  // The outline of the whole figure in one colour, for the rim light and the cast shadow.
  const NOSIL = new Set(['line', 'eye', 'nose', 'glow', 'blush', 'smile', 'fx', 'pale', 'bubble', 'dust', 'brow', 'lens', 'bruise']);
  function silhouette(shape, col) {
    const [tag, at, role] = shape;
    if (tag === 'g') return `<g ${attrs(at)}>${role.map((s) => silhouette(s, col)).join('')}</g>`;
    if (NOSIL.has(role) || role.startsWith('lid:')) return '';
    if (role.startsWith('thick:')) return `<${tag} ${attrs(at)} fill="none" stroke="${col}" stroke-width="4.4" ${ROUND}/>`;
    return `<${tag} ${attrs(at)}/>`;
  }

  // The night behind: a candle glow behind the head, a faint gold ring, a few gold sparks, the
  // figure's shadow on the ground and darker corners.
  const SPOTS = [[8, 10], [20, 6], [90, 10], [94, 30], [6, 34], [86, 50], [12, 56], [70, 6], [32, 8], [4, 72], [94, 70]];
  const SPARK = (x, y, k) => `<path d="M${x} ${y - 3 * k} Q${x + 0.4 * k} ${y - 0.4 * k} ${x + 3 * k} ${y} Q${x + 0.4 * k} ${y + 0.4 * k} ${x} ${y + 3 * k} Q${x - 0.4 * k} ${y + 0.4 * k} ${x - 3 * k} ${y} Q${x - 0.4 * k} ${y - 0.4 * k} ${x} ${y - 3 * k} Z" fill="${GOLD}"/>`;
  function background(id, bg) {
    let h = hashOf(id);
    const next = () => (h = (h * 1103515245 + 12345) >>> 0) / 4294967296;
    let s = `<rect width="100" height="100" fill="${bg}"/><rect width="100" height="100" fill="url(#vlp-vig)"/>`;
    s += `<circle cx="44" cy="42" r="46" fill="url(#vlp-glow)"/>`;
    s += `<circle cx="44" cy="46" r="43" fill="none" stroke="${GOLD}" stroke-width=".5" stroke-dasharray="1 2.2" opacity=".35"/>`;
    s += `<circle cx="44" cy="46" r="39.5" fill="none" stroke="${GOLD}" stroke-width=".35" opacity=".22"/>`;
    const n = 4 + Math.floor(next() * 3);
    const spots = SPOTS.slice().sort(() => next() - 0.5).slice(0, n);
    for (const [x, y] of spots) {
      const k = 0.5 + next() * 0.6;
      s += next() < 0.7 ? `<g opacity="${(0.45 + next() * 0.45).toFixed(2)}">${SPARK(x, y, k)}</g>` : `<circle cx="${x}" cy="${y}" r=".7" fill="${GOLD}" opacity=".55"/>`;
    }
    s += `<ellipse cx="44" cy="99" rx="40" ry="7" fill="#000" opacity=".45" filter="url(#vlp-bloom)"/>`;
    return s;
  }

  const PAINT_DEFS = '<defs>' +
    '<linearGradient id="vlp-shade" x1="0" y1="0" x2=".9" y2="1"><stop offset="0" stop-color="#fff3d6" stop-opacity=".34"/><stop offset=".42" stop-color="#fff3d6" stop-opacity="0"/>' +
    '<stop offset=".62" stop-color="#1a0c06" stop-opacity="0"/><stop offset="1" stop-color="#1a0c06" stop-opacity=".45"/></linearGradient>' +
    '<radialGradient id="vlp-glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#f6d488" stop-opacity=".5"/><stop offset=".55" stop-color="#e7a64a" stop-opacity=".16"/><stop offset="1" stop-color="#e7a64a" stop-opacity="0"/></radialGradient>' +
    '<radialGradient id="vlp-vig" cx=".46" cy=".44" r=".72"><stop offset=".45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".7"/></radialGradient>' +
    '<pattern id="vlp-hatch" width="1.9" height="1.9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="1.9" stroke="#1f1915" stroke-width=".4"/></pattern>' +
    '<pattern id="vlp-cross" width="1.9" height="1.9" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><line x1="0" y1="0" x2="0" y2="1.9" stroke="#1f1915" stroke-width=".4"/></pattern>' +
    '<linearGradient id="vlp-sideg" x1="0" y1="0" x2="1" y2="1"><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset=".95" stop-color="#fff" stop-opacity=".95"/></linearGradient>' +
    '<mask id="vlp-side" maskContentUnits="objectBoundingBox"><rect width="1" height="1" fill="url(#vlp-sideg)"/></mask>' +
    '<mask id="vlp-bite" maskContentUnits="objectBoundingBox" x="-.2" y="-.2" width="1.4" height="1.4"><rect x="-.2" y="-.2" width="1.4" height="1.4" fill="#fff"/>' +
    '<circle cx=".02" cy=".34" r=".2" fill="#000"/><circle cx=".12" cy=".14" r=".13" fill="#000"/></mask>' +
    '<filter id="vlp-bloom" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="3"/></filter>' +
    '<filter id="vlp-wash" x="-4%" y="-4%" width="108%" height="108%"><feTurbulence type="fractalNoise" baseFrequency=".045" numOctaves="2" seed="3" result="n"/>' +
    '<feDisplacementMap in="SourceGraphic" in2="n" scale="1.6" xChannelSelector="R" yChannelSelector="G" result="d"/>' +
    '<feColorMatrix in="d" type="matrix" values=".84 .1 .04 0 0  .05 .8 .06 0 0  .03 .08 .72 0 0  0 0 0 1 0" result="m"/>' +
    '<feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="1" seed="5" result="g"/><feColorMatrix in="g" type="matrix" values="0 0 0 0 .2  0 0 0 0 .12  0 0 0 0 .05  0 0 0 -1.2 .6" result="gg"/>' +
    '<feComposite in="gg" in2="d" operator="in" result="grain"/><feMerge><feMergeNode in="m"/><feMergeNode in="grain"/></feMerge></filter>' +
    '</defs>';

  function paintSketch(shape) {
    const [tag, at, role] = shape;
    if (tag === 'g') return `<g ${attrs(at)}>${role.map(paintSketch).join('')}</g>`;
    const a = attrs(at);
    if (role.startsWith('thick:')) {
      return `<${tag} ${a} fill="none" stroke="${PENCIL}" stroke-width="3.6"/><${tag} ${a} fill="none" stroke="${PAPER}" stroke-width="1.6"/>`;
    }
    switch (role) {
      case 'glow': case 'blush': case 'dust': return '';
      case 'eye': case 'nose': return `<${tag} ${a} fill="${PENCIL}"/>`;
      case 'line': case 'smile': case 'fx': case 'pale': case 'brow': return `<${tag} ${a} fill="none" stroke="${PENCIL}"/>`;
      case 'bubble': case 'lens': return `<${tag} ${a} fill="none" stroke="${PENCIL}" stroke-width=".6"/>`;
      case 'white': case 'hole': return `<${tag} ${a} fill="${PAPER}" stroke="${PENCIL}"/>`;
      case 'dark': return `<${tag} ${a} fill="url(#vl-hatch)" stroke="${PENCIL}"/>`;
      default: return `<${tag} ${a} fill="${PAPER}" fill-opacity=".82" stroke="${PENCIL}"/>`;
    }
  }

  // gear = false leaves out the thing, the class's gear and the hurt marks (for the overlap check).
  function avatarBody(id, isHurt = false, gear = true) {
    const c = compose(id);
    if (!c) return null;
    if (!gear) { c.under = []; c.over = []; c.paws = []; isHurt = false; }
    const h = isHurt ? hurt(c) : null;
    const all = h ? [...c.under, ...c.animal, ...h.face, ...h.head, ...c.over, ...c.paws, ...h.top] : [...c.under, ...c.animal, ...c.face, ...c.over, ...c.paws];
    // Each shape gets its colour, then its ink, so outlines behind a shape stay hidden.
    const one = ([s, pal]) => paintAvatar(s, pal, c.bg, 'fill', c.mood) + paintAvatar(s, pal, c.bg, 'ink', c.mood);
    const sil = all.map(([s]) => silhouette(s, '#000')).join('');
    const rim = all.map(([s]) => silhouette(s, GOLD)).join('');
    // A hurt figure leans a little, as if it had just been hit.
    const layered = `<g filter="url(#vlp-wash)"${h ? ' transform="rotate(-6 44 96)"' : ''}><g transform="translate(1.8 2)" fill="#000" opacity=".4">${sil}</g>` +
      `<g transform="translate(-1 -1.1)" fill="${GOLD}" opacity=".85">${rim}</g>${all.map(one).join('')}</g>`;
    return PAINT_DEFS + (h ? h.def : '') + background(id, c.bg) + layered;
  }

  // German names join animal and thing with the word that fits: "Truthahn in Badewanne".
  const PREP = { bathtub: 'in', wheelbarrow: 'in', rocket: 'auf', blanket: 'in', skateboard: 'auf', scooter: 'auf', tractor: 'auf', doormat: 'auf', umbrella: 'unter' };
  const name = (id, lang = 'en') => {
    if (!IDS.has(String(id))) return '';
    const [aid, iid] = String(id).split('-');
    const a = ANIMAL_NAMES[aid];
    if (CLASS_NAMES[iid]) return lang === 'de' ? CLASS_NAMES[iid][1] + a[1] : `${CLASS_NAMES[iid][0]} ${a[0]}`;
    const t = THING_NAMES[iid];
    return lang === 'de' ? `${a[1]} ${PREP[iid] || 'mit'} ${t[1]}` : `${t[0]} ${a[0]}`;
  };
  // Case-insensitive, with ß and ss treated alike ("STRAUSS" is "Strauß").
  const fold = (s) => String(s || '').trim().toLowerCase().replace(/ß/g, 'ss');
  const byLowerName = new Map();
  for (const id of ALL) for (const lang of ['en', 'de']) byLowerName.set(fold(name(id, lang)), id);

  const cache = {};
  const AV = {
    animals: ANIMALS.map(({ id }) => ({ id, en: ANIMAL_NAMES[id][0], de: ANIMAL_NAMES[id][1] })),
    items: ITEMS.map(({ id, kind }) => ({ id, kind, en: THING_NAMES[id][0], de: THING_NAMES[id][1] })),
    classes: CLASSES.map(({ id }) => ({ id, en: CLASS_NAMES[id][0], de: CLASS_NAMES[id][1] })),
    list: LIST,
    ids: ALL.slice(),
    // The player name for an avatar id: "Umbrella Parrot" / "Papagei unter Regenschirm".
    name,
    // The avatar id whose name this is (in either language), or null.
    byName: (n) => byLowerName.get(fold(n)) || null,
    // Complete SVG for an avatar id; unknown ids get a neutral placeholder. hurt: the battered picture
    // for low life.
    svg(id, { hurt: isHurt = false, gear = true } = {}) {
      const key = `${id}${isHurt ? ':hurt' : ''}${gear ? '' : ':bare'}`;
      if (cache[key]) return cache[key];
      const body = avatarBody(String(id), isHurt, gear) ||
        '<rect width="100" height="100" fill="#3a4152"/><circle cx="50" cy="40" r="16" fill="#8a93a6"/><ellipse cx="50" cy="90" rx="30" ry="22" fill="#8a93a6"/>';
      cache[key] = `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${body}</svg>`;
      return cache[key];
    },
    // Where the eyes and the mouth are: { eyes: [{ cx, cy, rx, ry }], mouth: [x, y], head } (for the tests).
    face(id) {
      const c = compose(String(id));
      return c ? { eyes: c.anchors.eyes.map(({ cx, cy, rx, ry }) => ({ cx, cy, rx, ry })), mouth: c.anchors.mouth, head: c.head } : null;
    },
    // The same drawing as a pencil sketch with construction lines (for the design sketches).
    // Needs the filter #vl-pencil and the pattern #vl-hatch defined once on the page (AV.sketchDefs).
    sketch(id, { guides = true } = {}) {
      const c = compose(String(id));
      if (!c) return '';
      const [hx, hy, hrx, hry] = c.head;
      const ref = `vl-s-${id}`;
      const k = c.t.kind;
      const g = guides
        ? `<g fill="none" stroke="#6f97c2" stroke-width=".6" stroke-dasharray="3 2.4" opacity=".8"><ellipse cx="${hx}" cy="${hy}" rx="${hrx + 2}" ry="${hry + 2}"/>` +
          `<line x1="${hx}" y1="4" x2="${hx}" y2="98"/><path d="M8 ${c.anchors.neck + 4} Q42 ${c.anchors.neck - 4} 76 ${c.anchors.neck + 4}"/>` +
          (k === 'hand' || k === 'reach' || k === 'float' ? `<circle cx="${HAND[0]}" cy="${HAND[1]}" r="9"/>` : '') +
          (k === 'top' ? `<line x1="${c.anchors.top[0] - 18}" y1="${c.anchors.top[1] + 4}" x2="${c.anchors.top[0] + 18}" y2="${c.anchors.top[1] + 4}"/>` : '') +
          (k === 'ride' || k === 'front' ? '<line x1="4" y1="80" x2="96" y2="80"/>' : '') + '</g>'
        : '';
      const lines = [...c.under, ...c.animal, ...c.over, ...c.paws].map(([s]) => paintSketch(s)).join('');
      return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${name(id, 'de')}">${g}` +
        `<g filter="url(#vl-pencil)" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"><g id="${ref}">${lines}</g>` +
        `<use href="#${ref}" transform="translate(.6 -.45) rotate(.6 50 50)" opacity=".35"/></g></svg>`;
    },
    sketchDefs: '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>' +
      '<filter id="vl-pencil" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="2" seed="7" result="n"/>' +
      '<feDisplacementMap in="SourceGraphic" in2="n" scale="1.3" xChannelSelector="R" yChannelSelector="G"/></filter>' +
      '<mask id="vlp-bite" maskContentUnits="objectBoundingBox" x="-.2" y="-.2" width="1.4" height="1.4"><rect x="-.2" y="-.2" width="1.4" height="1.4" fill="#fff"/>' +
      '<circle cx=".02" cy=".34" r=".2" fill="#000"/><circle cx=".12" cy=".14" r=".13" fill="#000"/></mask>' +
      '<pattern id="vl-hatch" width="2.6" height="2.6" patternUnits="userSpaceOnUse" patternTransform="rotate(40)"><line x1="0" y1="0" x2="0" y2="2.6" stroke="#2f2b26" stroke-width=".45"/></pattern>' +
      '</defs></svg>',
  };
  if (typeof window !== 'undefined') window.VLAvatars = AV;
  if (typeof module !== 'undefined') module.exports = AV;
})();
