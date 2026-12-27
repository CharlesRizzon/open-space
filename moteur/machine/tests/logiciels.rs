//! Quel gros logiciel tourne, ce qu'il fait, et sur la bulle de qui il s'affiche.
use machine::conso::{Afficheur, Charge, Prog, prendre, repartir};
use machine::logiciels::{est_logiciel, reconnaitre};
use machine::travail::Ouvert;
use std::collections::{HashMap, HashSet};

fn dit(n: &str, l: &str) -> Option<String> {
    let x = reconnaitre(n, l)?;
    let mut r = [x.nom, x.quoi].into_iter().filter(|s| !s.is_empty()).collect::<Vec<_>>().join(" ");
    if !x.projet.is_empty() { r += &format!(" de {}", x.projet); }
    Some(r)
}
#[test]
fn l_activite_se_lit_dans_la_ligne_de_commande() {
    let cas = [
        ("dotnet.exe", r#"dotnet "..\UnrealBuildTool\UnrealBuildTool.dll" Golem Win64 "-Project=D:\Unreal Projects\GOLEM\Golem.uproject""#, Some("Unreal Build de Golem")),
        ("dotnet.exe", "dotnet run", None), ("dotnet.exe", "", None),
        ("UnrealEditor.exe", r#""UnrealEditor.exe" "D:\Phare.uproject""#, Some("Unreal Éditeur de Phare")), ("UnrealEditor.exe", "", Some("Unreal")),
        ("UnrealEditor-Cmd.exe", r#"x -ExecCmds="Automation RunTests Phare""#, Some("Unreal Tests")), ("UnrealEditor-Cmd.exe", "x -run=Cook", Some("Unreal Cook")),
        ("blender.exe", r#""C:\Blender\blender.exe""#, Some("Blender")), ("blender.exe", "blender -b scene.blend -a", Some("Blender Rendu")), ("blender.exe", "blender -b -P scene.py -- x", Some("Blender Script")),
        ("Adobe Premiere Pro.exe", "", Some("Premiere")),
    ];
    for (n, l, attendu) in cas { assert_eq!(dit(n, l).as_deref(), attendu, "{n} {l}"); }
}
#[test]
fn la_passerelle_blender_mcp_et_les_programmes_courants_ne_comptent_pas() { for n in ["blender-mcp.exe", "node.exe", "claude.exe", "resolver.exe"] { assert!(!est_logiciel(n), "{n}"); } }

const A: &str = "claude:a";
const B: &str = "codex:b";
fn p(pid: u32, pere: u32, nom: &str, marque: &str) -> Prog { Prog { pid, pere, depart: pid as i64, nom: nom.into(), marque: marque.into(), ..Prog::default() } }
fn u(quoi: &str) -> Option<Ouvert> { Some(Ouvert { nom: "Unreal".into(), quoi: quoi.into(), projet: String::new(), t: 1 }) }
struct Voit { seuls: HashSet<u32>, l: Vec<(String, Vec<(String, String)>)> }
impl Voit { fn de(&self, id: &str) -> String { prendre(&self.l, id).map_or(String::new(), |l| l.iter().map(|(n, q)| format!("{n} {q}").trim().to_string()).collect::<Vec<_>>().join(", ")) } }
fn voir(f: &mut Afficheur, progs: &[Prog], ouverts: Vec<(u32, Option<Ouvert>)>, now: i64, charge: Option<Vec<(String, Charge)>>) -> Voit {
    let r = repartir(progs, &HashMap::from([(10, A.to_string())]), &HashSet::from([A.to_string(), B.to_string()]), 0);
    let v = f.afficher(progs, &r.maitres, &ouverts.into_iter().collect(), &charge.unwrap_or(r.agents), now);
    Voit { seuls: v.seuls, l: v.logiciels }
}
fn avec(l: Vec<Prog>) -> Vec<Prog> { [vec![p(10, 1, "claude.exe", "")], l].concat() }
#[test]
fn chaque_logiciel_va_a_l_agent_qui_l_a_lance_les_autres_restent_a_part() {
    let progs = avec(vec![p(11, 10, "dotnet.exe", ""), p(12, 0, "blender.exe", B), p(13, 0, "UnrealEditor.exe", ""), p(14, 10, "blender.exe", ""), p(15, 10, "dotnet.exe", "")]);
    let v = voir(&mut Afficheur::default(), &progs, vec![(11, u("Build")), (13, u("Éditeur")), (15, None)], 0, None);
    assert_eq!((v.de(A).as_str(), v.de(B).as_str(), v.seuls), ("Blender, Unreal Build", "Blender", HashSet::from([13])));
}
#[test]
fn l_etiquette_tient_entre_deux_etapes_puis_s_en_va() {
    let f = &mut Afficheur::default();
    assert_eq!(voir(f, &avec(vec![p(11, 10, "dotnet.exe", "")]), vec![(11, u("Build"))], 0, None).de(A), "Unreal Build");
    assert_eq!(voir(f, &avec(vec![]), vec![], 6000, None).de(A), "Unreal Build");
    assert_eq!(voir(f, &avec(vec![p(12, 10, "UnrealEditor-Cmd.exe", "")]), vec![(12, u("Tests"))], 9000, None).de(A), "Unreal Tests");
    assert_eq!(voir(f, &avec(vec![]), vec![], 18000, None).de(A), "Unreal Tests");
    assert_eq!(voir(f, &avec(vec![]), vec![], 20000, None).de(A), "");
}
#[test]
fn un_programme_inconnu_s_affiche_s_il_charge_le_pc_jamais_l_outillage() {
    let f = &mut Afficheur::default();
    let c = |quoi: &str, cpu| Some(vec![(A.to_string(), Charge { quoi: quoi.into(), cpu, ..Charge::default() })]);
    for (q, n, t, attendu) in [("python", 9., 0, ""), ("python", 12., 1, "python"), ("python", 6., 2, "python"), ("python", 1., 20000, ""), ("claude", 40., 40000, "")] { assert_eq!(voir(f, &avec(vec![]), vec![], t, c(q, n)).de(A), attendu, "{q} {n}"); }
    assert_eq!(voir(f, &avec(vec![p(11, 10, "dotnet.exe", "")]), vec![(11, u("Build"))], 60000, c("cl", 60.)).de(A), "Unreal Build");
}
