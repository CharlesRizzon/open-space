// Le moteur que les essais lancent : celui de BUREAU_MOTEUR, sinon le dernier fabriqué par « cargo build --release ».
import fs from 'node:fs'; import path from 'node:path';
const programme = process.env.BUREAU_MOTEUR || path.join(import.meta.dirname, '..', 'moteur', 'target', 'release', 'moteur.exe');
if (!fs.existsSync(programme)) throw new Error(`Le moteur manque : ${programme}. Lance « cargo build --release » dans moteur/.`);
export const MOTEUR = [programme, []];
