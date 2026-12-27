// Les gros logiciels qu'un agent peut faire tourner, et ce qu'ils font, lu dans leur ligne de commande.
// Pour en ajouter un : son programme, son nom, et si besoin de quoi reconnaître son activité. Un logiciel absent d'ici s'affiche quand même s'il charge le PC (conso.mjs).
const unreal = (l, n) => {
  if (n === 'dotnet.exe') return /unrealbuildtool\.dll/.test(l) ? 'Build' : /automationtool\.dll/.test(l) ? 'Packaging' : null; // dotnet sert à bien d'autres choses
  if (n.startsWith('unrealbuildtool')) return 'Build'; if (n.startsWith('automationtool')) return 'Packaging'; if (!l) return '';
  if (/automation\s+runtest|runtests/.test(l)) return 'Tests'; if (/-run=cook/.test(l)) return 'Cook'; if (/moviepipeline|-moviescene/.test(l)) return 'Rendu'; if (/-run=/.test(l) || n.includes('-cmd')) return 'Commande';
  return / -game\b/.test(l) ? 'Jeu' : 'Éditeur';
};
const blender = l => /\s(?:-a|-f|--render-anim|--render-frame)(?=\s|$)/.test(l) ? 'Rendu' : /\s(?:-p|--python|--python-expr)(?=\s|$)/.test(l) ? 'Script' : /\s(?:-b|--background)(?=\s|$)/.test(l) ? 'Commande' : '';
const unity = l => /-runtests/.test(l) ? 'Tests' : /-build\w*player|-executemethod/.test(l) ? 'Build' : /-batchmode/.test(l) ? 'Commande' : '';
const LOGICIELS = [
  [/^(unrealeditor|unrealbuildtool|automationtool|dotnet\.exe$)/, 'Unreal', unreal],
  [/^blender\.exe$/, 'Blender', blender], // et pas blender-mcp.exe, la passerelle que chaque agent garde ouverte
  [/^unity\.exe$/, 'Unity', unity],
  [/^godot[\w.-]*\.exe$/, 'Godot', l => /--export/.test(l) ? 'Export' : ''],
  [/^(houdini\w*|hindie|happrentice)\.exe$/, 'Houdini'], [/^hython[\d.]*\.exe$/, 'Houdini', () => 'Script'], [/^(husk|mantra)\.exe$/, 'Houdini', () => 'Rendu'],
  [/^maya\.exe$/, 'Maya'], [/^(mayabatch|mayapy)\.exe$/, 'Maya', () => 'Script'],
  [/^3dsmax(batch)?\.exe$/, '3ds Max'], [/^cinema 4d\.exe$/, 'Cinema 4D'], [/^zbrush\.exe$/, 'ZBrush'], [/^toolbag\.exe$/, 'Marmoset'],
  [/^adobe substance 3d .*\.exe$|^sbs(render|cooker|baker)\.exe$/, 'Substance'],
  [/^photoshop\.exe$/, 'Photoshop'], [/^afterfx\.exe$/, 'After Effects'], [/^aerender\.exe$/, 'After Effects', () => 'Rendu'], [/^adobe premiere pro\.exe$/, 'Premiere'], [/^resolve\.exe$/, 'DaVinci Resolve'],
  [/^devenv\.exe$/, 'Visual Studio'], [/^ffmpeg\.exe$/, 'FFmpeg'],
];
export const estLogiciel = nom => LOGICIELS.some(([r]) => r.test(nom.toLowerCase()));
export function reconnaitre(nom, ligne = '') { // { nom, quoi, projet }, ou null. Sans ligne de commande, l'activité reste vide.
  const n = nom.toLowerCase(), x = LOGICIELS.find(([r]) => r.test(n)); if (!x) return null;
  const quoi = x[2] ? x[2]((ligne || '').toLowerCase(), n) : ''; return quoi === null ? null : { nom: x[1], quoi, projet: String(ligne || '').match(/([^\\/"=]+)\.uproject/i)?.[1] || '' };
}
