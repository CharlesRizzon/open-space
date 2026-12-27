//! Un faux Unreal : `cmd.exe` sous un autre nom. La fin de son travail s'annonce, une fois passé le délai entre deux étapes.
use machine::conso::Prog;
use machine::mesure::{EPOQUE, programmes};
use machine::travail::*;
use std::collections::{BTreeMap, HashSet};
use std::process::{Command, Stdio};

#[test]
fn la_fin_d_un_travail_unreal_s_annonce() {
    let exe = std::env::temp_dir().join(format!("UnrealEditor-Cmd-{}.exe", std::process::id()));
    std::fs::copy("C:\\Windows\\System32\\cmd.exe", &exe).unwrap();
    let mut p = Command::new(&exe).args(["/k", "rem", "D:\\Mes Projets\\Golem.uproject", "-run=Cook"]).stdin(Stdio::piped()).stdout(Stdio::null()).spawn().unwrap();
    let (pid, tous) = (p.id(), programmes().unwrap());
    let lui = BTreeMap::from([(pid, tous[&pid].clone())]); // seul : un vrai Unreal peut tourner sur ce PC
    let prog = Prog { pid, nom: "UnrealEditor-Cmd.exe".into(), ..Prog::default() };
    let t = lui[&pid].depart - EPOQUE;
    assert!((socle::js::maintenant() - t).abs() < 10_000);
    assert!(nouveau(std::slice::from_ref(&prog)));
    assert_eq!(surveiller_machine(&lui, t), None);
    p.kill().unwrap();
    p.wait().unwrap();
    std::fs::remove_file(exe).unwrap();
    assert!(!nouveau(&[prog]));
    assert_eq!(machine(None), [serde_json::json!({ "quoi": "Cook", "projet": "Golem", "t": t })]);
    assert_eq!((machine(Some(&HashSet::new())).len(), machine(Some(&HashSet::from([pid]))).len()), (0, 1));
    let rien = BTreeMap::new();
    assert_eq!((surveiller_machine(&rien, t + 70_000), surveiller_machine(&rien, t + 79_000)), (None, None)); // entre deux étapes
    let fini = surveiller_machine(&rien, t + 80_000).unwrap();
    assert_eq!((titre_travail(&fini[0]).as_str(), &fini[0].pids, machine(None).len()), ("Cook de Golem", &vec![pid], 0));
    assert_eq!(surveiller_machine(&rien, t + 90_000), None);
}
