// Fabrique les sons modernes des notifications : node sons/fabriquer.mjs. Pour en ajouter un, l'écrire ici, puis le nommer dans SONS (bureau.js, moteur/src/suivi.rs).
import fs from 'node:fs'; import path from 'node:path';
const HZ = 44100, TAU = Math.PI * 2, NIVEAU = .055, PIC = .42; // même force perçue que les autres sons, sans jamais saturer

const piste = s => new Float64Array(Math.ceil(s * HZ));
// Une note : attaque en a secondes, puis extinction de durée d. onde(phase, t) donne sa forme ; glisse(t) multiplie sa hauteur.
function note(p, debut, f, d, force, { a = .004, onde = Math.sin, glisse = () => 1 } = {}) {
  let ph = 0; for (let i = 0, k = Math.round(debut * HZ); k + i < p.length && i < d * 7 * HZ; i++) { const t = i / HZ; ph += TAU * f * glisse(t) / HZ; p[k + i] += onde(ph, t) * force * Math.min(1, t / a) * Math.exp(-t / d); }
}
const fm = (rapport, indice, chute) => (ph, t) => Math.sin(ph + indice * Math.exp(-t / chute) * Math.sin(ph * rapport)); // timbre de verre ou de clavier électrique
const scie = (ph, n = 9) => { let s = 0; for (let i = 1; i <= n; i++) s += Math.sin(ph * i) / i; return s * .6; };
function passeBas(p, coupe) { let a = 0, b = 0; return p.map((x, i) => { const k = 1 - Math.exp(-TAU * coupe(i / HZ) / HZ); a += k * (x - a); b += k * (a - b); return b; }); }
function echo(p, ecart, retour, n = 4) { const r = p.slice(), e = Math.round(ecart * HZ); for (let j = 1; j <= n; j++) for (let i = e * j; i < p.length; i++) r[i] += p[i - e * j] * retour ** j; return r; }
function salle(p, part, duree, decale) { // réverbération : quatre échos bouclés, puis deux diffuseurs ; decale les sépare entre la gauche et la droite
  const r = new Float64Array(p.length); let doux = 0;
  for (const m of [1557, 1617, 1491, 1422]) { const n = m + decale, b = new Float64Array(n), q = 10 ** (-3 * n / HZ / duree); let j = 0, bas = 0; for (let i = 0; i < p.length; i++) { const y = b[j]; bas += .55 * (y - bas); b[j] = p[i] + bas * q; j = (j + 1) % n; r[i] += y / 4; } }
  for (const m of [225, 556]) { const n = m + decale, b = new Float64Array(n); let j = 0; for (let i = 0; i < r.length; i++) { const y = b[j], x = r[i]; b[j] = x + y * .5; r[i] = y - x * .5; j = (j + 1) % n; } }
  return p.map((x, i) => { doux += .4 * (r[i] - doux); return x * (1 - part) + doux * part; });
}

function touche(p, debut, f, force, d) {
  const onde = (ph, t) => Math.sin(ph) + .47 * Math.sin(2 * ph) * Math.exp(-t / .16)
    + .25 * Math.sin(3 * ph) * Math.exp(-t / .085) + .09 * Math.sin(5 * ph) * Math.exp(-t / .026);
  note(p, debut, f, d, force, { a: .012, onde, glisse: t => 1 + .038 * Math.exp(-t / .012) });
  note(p, debut + .007, f * 2.006, d * .95, force * .16, { a: .023 });
}
function cloche(p, debut, f, force, d) {
  for (const [k, v, r] of [[1, .93, 1], [2, .39, .82], [2.012, .23, .79], [3, .34, .97], [4.01, .16, .58], [5.39, .094, .28], [7.83, .063, .11]]) {
    note(p, debut, f * k, d * r, v * force, { a: .006 });
  }
}
function bois(duree, attaque, partiels, ecart, retour) {
  const p = piste(duree);
  for (const [f, d, v] of partiels) note(p, 0, f, d, v, { a: attaque, glisse: t => 1 + .032 * Math.exp(-t / .008) });
  return [echo(p, ecart, retour, 2), .17, .45];
}
function signal(duree, f, d, harmonique, depart, chute, ecart, retour) {
  const p = piste(duree), onde = (ph, t) => Math.sin(ph) + .41 * Math.sin(2 * ph) + .23 * Math.sin(3 * ph) * Math.exp(-t / .14);
  note(p, 0, f, d, 1, { a: .009, onde, glisse: t => 1 + depart * Math.exp(-t / chute) });
  note(p, .014, 3 * f, harmonique, .13, { a: .033 });
  return [echo(p, ecart, retour, 3), .25, .84];
}

const SONS = {
  bulle() { const p = piste(.75); for (const [t, f, v] of [[0, 520, 1], [.095, 780, .85]]) note(p, t, f, .045, v, { a: .003, glisse: t => 1 + .5 * (1 - Math.exp(-t / .03)) }); return [p, .16, .5]; }, // deux petites bulles qui montent
  verre() { const p = piste(1.7), o = fm(3.5, 1.1, .12); note(p, 0, 1174.7, .28, .8, { onde: o }); note(p, .11, 1760, .36, .7, { onde: o }); note(p, .11, 880, .3, .22); return [p, .3, 1.3]; }, // deux touches cristallines
  pulse() { let p = piste(1.2); for (const [t, v] of [[0, 1], [.16, .8]]) { note(p, t, 196, .1, v, { a: .008, onde: ph => scie(ph, 7) }); note(p, t, 392, .13, v * .5, { a: .008 }); } p = passeBas(p, t => 500 + 1900 * Math.exp(-(t % .16) / .05)); return [p, .2, .8]; }, // un double battement, grave et rond
  neon() { let p = piste(1.8); for (const [t, f] of [[0, 293.7], [.13, 440], [.26, 659.3]]) for (const d of [.996, 1.004]) note(p, t, f * d, .19, .5, { a: .005, onde: ph => scie(ph) }); p = passeBas(p, t => 700 + 2900 * Math.exp(-t / .3)); return [echo(p, .21, .34, 3), .24, 1.2]; }, // trois notes de synthé, à la façon des enseignes de la pièce
  orbite() { const p = piste(2.1), o = fm(2, .7, .2); [523.3, 784, 987.8, 1174.7].forEach((f, i) => note(p, i * .085, f, .2 + i * .05, .8 - i * .1, { a: .006, onde: o })); return [echo(p, .255, .3, 3), .32, 1.6]; }, // un accord qui s'ouvre et s'éloigne
  declic() { const p = piste(.7); note(p, 0, 2400, .006, .5, { a: .0008 }); note(p, .012, 659.3, .075, 1, { a: .003, onde: fm(1, .6, .04) }); note(p, .012, 1318.5, .05, .3); return [p, .14, .5]; }, // un clic, une note : le plus discret
  velours() { const p = piste(.94); touche(p, 0, 110, .78, .073); touche(p, .147, 164.81, 1, .135); return [p, .24, .68]; },
  noyer() { return bois(.60, .0025, [[146.83, .078, 1], [293.66, .044, .39], [432, .041, .44], [588, .032, .24], [914, .016, .18], [1350, .009, .12]], .038, .085); },
  sonar() { return signal(1.44, 98, .19, .15, .75, .047, .272, .31); },
  bronze() {
    const p = piste(1.78);
    for (const [f, d, v] of [[130.81, .33, .93], [261.62, .27, .39], [262.9, .26, .23], [392.44, .32, .34], [524.5, .19, .16], [705, .093, .094], [1024, .037, .063]]) note(p, 0, f, d, v, { a: .006 });
    return [p, .32, 1.22];
  },
  satin() { const p = piste(1.02); touche(p, 0, 123.47, .86, .077); touche(p, .116, 155.56, 1, .155); return [p, .24, .68]; },
  cedre() { return bois(.68, .0035, [[130.81, .096, 1], [261.62, .052, .39], [386, .049, .44], [523, .034, .24], [805, .018, .16], [1215, .010, .09]], .042, .09); },
  radar() { return signal(1.27, 116.54, .162, .132, .46, .029, .223, .35); },
  cuivre() { const p = piste(1.46); cloche(p, 0, 146.83, 1, .245); return [p, .29, 1.04]; },
  ambre() { const p = piste(1.31); touche(p, 0, 164.81, .74, .071); touche(p, .164, 110, .63, .127); cloche(p, .164, 110, .52, .211); return [p, .27, .87]; },
};

for (const [nom, faire] of Object.entries(SONS)) {
  const [p, part, duree] = faire(), voies = [salle(p, part, duree, 0), salle(p, part, duree, 23)], n = p.length, fin = Math.round(.12 * HZ);
  let pic = 0, fort = 0; const w = Math.round(.3 * HZ); for (const v of voies) for (let i = 0; i < n; i++) { v[i] *= Math.min(1, (n - 1 - i) / fin); pic = Math.max(pic, Math.abs(v[i])); }
  for (let i = 0; i + w <= n; i += w >> 2) { let s = 0; for (const v of voies) for (let j = i; j < i + w; j++) s += v[j] * v[j]; fort = Math.max(fort, Math.sqrt(s / w / 2)); } // le passage le plus fort
  const g = Math.min(NIVEAU * 1.6 / fort, PIC / pic), b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(HZ, 24); b.writeUInt32LE(HZ * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) voies.forEach((v, c) => b.writeInt16LE(Math.round(v[i] * g * 32767), 44 + i * 4 + c * 2));
  fs.writeFileSync(path.join(import.meta.dirname, nom + '.wav'), b); console.log(`${nom} : ${(n / HZ).toFixed(1)} s, ${Math.round(b.length / 1024)} Ko, pic ${(pic * g).toFixed(2)}`);
}
