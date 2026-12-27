// Le moteur que les essais lancent : celui en JavaScript, ou le programme donné par BUREAU_MOTEUR (celui en Rust).
export const MOTEUR = process.env.BUREAU_MOTEUR ? [process.env.BUREAU_MOTEUR, []] : [process.execPath, ['serveur.mjs']];
