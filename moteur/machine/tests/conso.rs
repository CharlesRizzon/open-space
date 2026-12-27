//! À qui revient chaque programme, et quel agent est le plus gourmand.
use machine::conso::{Charge, Lisseur, Prog, Repartition, prendre, repartir};
use std::collections::{HashMap, HashSet};

const A: &str = "claude:a";
const B: &str = "codex:b";
const E0: &str = "luid_0_phys_0_eng_0";
const E1: &str = "luid_0_phys_0_eng_1";
fn p(pid: u32, pere: u32, nom: &str, cpu: f64, gpu: &[(&str, f64)], marque: &str, t: i64) -> Prog { Prog { pid, pere, depart: if t == 0 { pid as i64 } else { t }, nom: nom.into(), marque: marque.into(), cpu, gpu: gpu.iter().map(|(k, v)| (k.to_string(), *v)).collect() } }
fn rep(l: &[Prog]) -> Repartition { repartir(l, &HashMap::from([(10, A.to_string())]), &HashSet::from([A.to_string(), B.to_string()]), 0) }

#[test]
fn les_programmes_reviennent_a_l_agent_dont_ils_descendent_ou_dont_ils_portent_le_numero() {
    let r = rep(&[p(1, 0, "claude.exe", 1., &[], "", 0), p(10, 1, "claude.exe", 1., &[], "", 0), p(11, 10, "bash.exe", 2., &[], "", 0), p(12, 11, "node.exe", 20., &[], "", 0), p(20, 1, "codex.exe", 1., &[], "", 0), p(21, 20, "pwsh.exe", 5., &[], B, 0), p(22, 21, "python.exe", 1., &[(E0, 40.)], "", 0), p(30, 999, "UnrealEditor.exe", 10., &[(E0, 50.)], A, 0), p(40, 0, "chrome.exe", 3., &[(E1, 4.)], "", 0)]);
    let (a, b) = (prendre(&r.agents, A).unwrap(), prendre(&r.agents, B).unwrap());
    assert_eq!((a.cpu, a.gpu, a.quoi.as_str()), (33., 50., "UnrealEditor"));
    assert_eq!((b.cpu, b.gpu), (6., 40.));
    assert_eq!((prendre(&r.autres, "chrome").unwrap().gpu, r.pc.cpu, r.pc.gpu), (4., 44., 90.));
}
#[test]
fn le_gpu_compte_la_partie_la_plus_chargee_comme_le_gestionnaire_des_taches() {
    let r = rep(&[p(10, 1, "claude.exe", 0., &[], "", 0), p(11, 10, "a.exe", 0., &[(E0, 30.), (E1, 20.)], "", 0), p(12, 10, "b.exe", 0., &[(E0, 10.), (E1, 40.)], "", 0)]);
    assert_eq!(prendre(&r.agents, A).unwrap().gpu, 60.);
}
#[test]
fn un_numero_repris_un_agent_parti_et_open_space_ne_chargent_personne() {
    let r = rep(&[p(10, 1, "claude.exe", 0., &[], "", 500), p(11, 10, "vieux.exe", 9., &[], "", 100), p(12, 0, "UnrealEditor.exe", 8., &[], "claude:parti", 0), p(13, 0, "Open Space.exe", 7., &[], A, 0), p(14, 13, "node.exe", 7., &[], A, 14), p(15, 16, "x.exe", 1., &[], "", 0), p(16, 15, "y.exe", 1., &[], "", 15)]);
    assert_eq!(prendre(&r.agents, A).unwrap().cpu, 0.); // Open Space relancé par un agent reste Open Space
    let autre = |n| prendre(&r.autres, n).unwrap().cpu;
    assert_eq!((autre("vieux"), autre("UnrealEditor"), autre("Open Space")), (9., 8., 14.));
}
#[test]
fn un_seul_plus_gourmand_qui_ne_change_pas_pour_un_rien() {
    let mut l = Lisseur::default();
    let mut fin = |a: f64, b: f64| {
        let c = |cpu, quoi: &str| Charge { cpu, quoi: quoi.into(), ..Charge::default() };
        let r = Repartition { pc: c(a + b, ""), agents: vec![(A.into(), c(a, "x")), (B.into(), c(b, "y"))], ..Repartition::default() };
        (0..12).map(|_| l.lisser(&r)).last().unwrap().agents
    };
    let premier = |v: &Vec<(String, Charge)>, id| prendre(v, id).unwrap().premier;
    assert_eq!(fin(1., 1.).len(), 0);
    assert!(!premier(&fin(5., 0.), A) && premier(&fin(30., 5.), A) && premier(&fin(30., 33.), A));
    let v = fin(30., 50.);
    assert!(premier(&v, B) && !premier(&v, A));
    assert_eq!(fin(0., 0.).len(), 0);
}
