//! Les gros logiciels qu'un agent peut faire tourner, et ce qu'ils font, lu dans leur ligne de commande.
//! Pour en ajouter un : son programme, son nom, et si besoin de quoi reconnaître son activité. Un logiciel absent d'ici s'affiche quand même s'il charge le PC (conso.rs).
use socle::js::Motif;
use socle::motif;
use std::sync::LazyLock;

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Logiciel {
    pub nom: String,
    pub quoi: String,
    pub projet: String,
}

fn unreal(l: &str, n: &str) -> Option<&'static str> {
    if n == "dotnet.exe" { return if l.contains("unrealbuildtool.dll") { Some("Build") } else if l.contains("automationtool.dll") { Some("Packaging") } else { None }; } // dotnet sert à bien d'autres choses
    Some(if n.starts_with("unrealbuildtool") { "Build" } else if n.starts_with("automationtool") { "Packaging" } else if l.is_empty() { "" }
        else if motif!(r"automation\s+runtest|runtests").test(l) { "Tests" } else if l.contains("-run=cook") { "Cook" } else if motif!(r"moviepipeline|-moviescene").test(l) { "Rendu" }
        else if l.contains("-run=") || n.contains("-cmd") { "Commande" } else if motif!(r" -game\b").test(l) { "Jeu" } else { "Éditeur" })
}
fn blender(l: &str, _: &str) -> Option<&'static str> {
    Some(if motif!(r"\s(?:-a|-f|--render-anim|--render-frame)(?=\s|$)").test(l) { "Rendu" } else if motif!(r"\s(?:-p|--python|--python-expr)(?=\s|$)").test(l) { "Script" } else if motif!(r"\s(?:-b|--background)(?=\s|$)").test(l) { "Commande" } else { "" })
}
fn unity(l: &str, _: &str) -> Option<&'static str> {
    Some(if l.contains("-runtests") { "Tests" } else if motif!(r"-build\w*player|-executemethod").test(l) { "Build" } else if l.contains("-batchmode") { "Commande" } else { "" })
}
fn godot(l: &str, _: &str) -> Option<&'static str> { Some(if l.contains("--export") { "Export" } else { "" }) }
fn rien(_: &str, _: &str) -> Option<&'static str> { Some("") }
fn script(_: &str, _: &str) -> Option<&'static str> { Some("Script") }
fn rendu(_: &str, _: &str) -> Option<&'static str> { Some("Rendu") }

/// La ligne de commande et le programme, en minuscules -> l'activité, vide si on ne sait pas ; `None` si ce n'est pas lui.
type Activite = fn(&str, &str) -> Option<&'static str>;
static LOGICIELS: LazyLock<Vec<(Motif, &str, Activite)>> = LazyLock::new(|| {
    let l: [(&str, &str, Activite); 21] = [
        (r"^(unrealeditor|unrealbuildtool|automationtool|dotnet\.exe$)", "Unreal", unreal),
        (r"^blender\.exe$", "Blender", blender), // et pas blender-mcp.exe, la passerelle que chaque agent garde ouverte
        (r"^unity\.exe$", "Unity", unity),
        (r"^godot[\w.-]*\.exe$", "Godot", godot),
        (r"^(houdini\w*|hindie|happrentice)\.exe$", "Houdini", rien), (r"^hython[\d.]*\.exe$", "Houdini", script), (r"^(husk|mantra)\.exe$", "Houdini", rendu),
        (r"^maya\.exe$", "Maya", rien), (r"^(mayabatch|mayapy)\.exe$", "Maya", script),
        (r"^3dsmax(batch)?\.exe$", "3ds Max", rien), (r"^cinema 4d\.exe$", "Cinema 4D", rien), (r"^zbrush\.exe$", "ZBrush", rien), (r"^toolbag\.exe$", "Marmoset", rien),
        (r"^adobe substance 3d .*\.exe$|^sbs(render|cooker|baker)\.exe$", "Substance", rien),
        (r"^photoshop\.exe$", "Photoshop", rien), (r"^afterfx\.exe$", "After Effects", rien), (r"^aerender\.exe$", "After Effects", rendu), (r"^adobe premiere pro\.exe$", "Premiere", rien), (r"^resolve\.exe$", "DaVinci Resolve", rien),
        (r"^devenv\.exe$", "Visual Studio", rien), (r"^ffmpeg\.exe$", "FFmpeg", rien),
    ];
    l.into_iter().map(|(r, nom, f)| (Motif::neuf(r, ""), nom, f)).collect()
});
fn trouver(n: &str) -> Option<&'static (Motif, &'static str, Activite)> { LOGICIELS.iter().find(|(r, ..)| r.test(n)) }
pub fn est_logiciel(nom: &str) -> bool { trouver(&nom.to_lowercase()).is_some() }
/// Sans ligne de commande, l'activité reste vide.
pub fn reconnaitre(nom: &str, ligne: &str) -> Option<Logiciel> {
    let n = nom.to_lowercase();
    let (_, nom, activite) = trouver(&n)?;
    let quoi = activite(&ligne.to_lowercase(), &n)?;
    Some(Logiciel { nom: (*nom).into(), quoi: quoi.into(), projet: motif!(r#"([^\\/"=]+)\.uproject"#, "i").trouve(ligne).map_or(String::new(), |m| m.t(1).into()) })
}
