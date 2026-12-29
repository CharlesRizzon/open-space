//! Une seule opération GitHub à la fois. La page confirme une sélection de la dernière
//! lecture, jamais un dépôt, un dossier ou une commande de son choix.
use crate::{maj, moteur::moteur, preparation, versions};
use serde_json::{Value, json};
use socle::js::{self, Lire};
use std::sync::{Mutex, atomic::{AtomicBool, Ordering}};

static EN_COURS: AtomicBool = AtomicBool::new(false);
static DERNIER: Mutex<Option<Value>> = Mutex::new(None);
struct Operation;
impl Drop for Operation {
    fn drop(&mut self) { EN_COURS.store(false, Ordering::Release); }
}

fn selection(v: &Value, d: &Value) -> Result<Vec<(u64,String)>, String> {
    let l = d["pr"].l();
    if !(1..=20).contains(&l.len()) { return Err("Choisis entre 1 et 20 PR.".into()); }
    let mut choix = vec![];
    for x in l {
        let n = x["numero"].as_u64().filter(|n| *n > 0).ok_or("Numéro de PR inconnu.")?;
        let sha = x["sha"].s();
        if choix.iter().any(|(i,_)| *i == n) || !v["changements"].l().iter().any(|p|
            p["type"] == "pr" && p["numero"] == n && p["sha"] == sha && p["etat"] == "prete") {
            return Err(format!("La PR #{n} n’est plus dans la sélection disponible. Actualise les versions."));
        }
        choix.push((n, sha.to_owned()));
    }
    Ok(choix)
}

fn fusionner(l: Vec<(u64,String)>, f: impl Fn(u64,&str) -> Result<String,String>) -> Value {
    let mut faites = vec![];
    for (n, sha) in l {
        match f(n, &sha) {
            Ok(_) => faites.push(n),
            Err(e) => return json!({"fusionnees":faites,"erreur":format!("Arrêt sur la PR #{n}. {e} Actualise avant de réessayer.")}),
        }
    }
    json!({"fusionnees":faites})
}

pub fn traiter(d: &Value) -> Result<Value,String> {
    if EN_COURS.swap(true, Ordering::AcqRel) { return Err("Vérification en cours. Réessaie dans un instant.".into()); }
    let _operation = Operation;
    let geste = d["geste"].s();
    let dossier = moteur().dossier_de("Open Space");
    let Some(dossier) = dossier.filter(|p| preparation::depot(p)) else { return Ok(json!({"absent":true})); };
    let dernier = || DERNIER.lock().unwrap_or_else(|e| e.into_inner());
    if geste == "lire" {
        *dernier() = None;
        let mut v = versions::relever()?;
        let date = moteur().s().v["echeanceVersion"].clone();
        if date["base"] == v["publiee"] { v["echeance"] = date["date"].clone(); }
        v["installee"] = maj().version().into();
        crate::publications::open_space(&v);
        v["lecture"] = uuid::Uuid::new_v4().simple().to_string().into();
        v["heure"] = js::maintenant().into();
        *dernier() = Some(v.clone());
        return Ok(v);
    }
    let v = dernier().clone().filter(|v| d["lecture"] == v["lecture"] && js::maintenant()-v["heure"].n() < 15*60_000)
        .ok_or("Les informations ont changé. Actualise les versions.")?;
    if geste == "date" {
        let date = d["date"].as_str().ok_or("Date invalide.")?;
        if !date.is_empty() && (date.len()!=10 || chrono::NaiveDate::parse_from_str(date,"%Y-%m-%d").is_err()) { return Err("Date invalide.".into()); }
        let mut m = moteur();
        let s = m.s();
        s.v["echeanceVersion"] = json!({"base":v["publiee"],"date":date});
        s.ecrire();
        return Ok(json!({"echeance":date}));
    }
    if d["confirme"] != true || v["ecriture"] != true { return Err("Confirmation ou droit d’écriture manquant.".into()); }
    *dernier() = None; // même après un délai dépassé, ne jamais répéter une fusion sur le même affichage
    match geste {
        "fusionner" => Ok(fusionner(selection(&v,d)?, versions::fusionner)),
        "preparer" => {
            if !v["changements"].l().iter().any(|p| matches!(p["type"].s(),"fusion"|"commit")) { return Err("Rien à publier depuis la dernière version.".into()); }
            let frais = versions::relever()?;
            if frais["main"] != v["main"] || frais["publiee"] != v["publiee"] || frais["ecriture"] != true {
                return Err("Le contenu de la version a changé. Actualise puis relis les notes.".into());
            }
            let chemin = preparation::preparer(&dossier,v["main"].s(),v["publiee"].s(),d["version"].s(),d["notes"].s())?;
            Ok(json!({"chemin":chemin}))
        }
        _ => Err("Action inconnue.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    #[ignore = "GitHub en lecture seule et profil jetable contenant le projet Open Space"]
    fn livraison_lecture_et_date_reelle() {
        use crate::reglages::{DONNEES, ESSAI};
        assert!(*ESSAI && DONNEES.starts_with(std::env::temp_dir()));
        assert!(DONNEES.file_name().unwrap().to_string_lossy().starts_with("essai-livraison-"));
        let v = traiter(&json!({"geste":"lire"})).unwrap();
        assert!(!v["lecture"].s().is_empty() && !v["installee"].s().is_empty());
        assert!(traiter(&json!({"geste":"date","lecture":v["lecture"],"date":"2026-02-31"})).is_err());
        traiter(&json!({"geste":"date","lecture":v["lecture"],"date":"2027-01-03"})).unwrap();
        moteur().suivi = None;
        let date = moteur().s().v["echeanceVersion"].clone();
        assert_eq!(date,json!({"base":v["publiee"],"date":"2027-01-03"}));
        println!("Copie {}, dernière publication {}, {} changements", v["installee"],v["publiee"],v["changements"].l().len());
    }
    #[test]
    fn livraison_refuse_un_ancien_commit_et_une_pr_bloquee() {
        let v = json!({"changements":[{"type":"pr","etat":"prete","numero":42,"sha":"a"},{"type":"pr","etat":"conflit","numero":43,"sha":"b"}]});
        for (n,s) in [(42,"nouveau"),(43,"b"),(44,"a")] {
            assert!(selection(&v,&json!({"pr":[{"numero":n,"sha":s}]})).is_err());
        }
        let p = json!({"numero":42,"sha":"a"});
        assert_eq!(selection(&v,&json!({"pr":[p]})).unwrap(),vec![(42,"a".to_owned())]);
        assert!(selection(&v,&json!({"pr":[p,p]})).is_err());
    }
    #[test]
    fn livraison_arret_sur_le_premier_echec() {
        let r = fusionner(vec![(1,"a".into()),(2,"b".into()),(3,"c".into())], |n,_| match n {
            1 => Ok("fusion".into()), 2 => Err("Conflit".into()), _ => panic!("troisième PR envoyée")
        });
        assert_eq!(r["fusionnees"],json!([1]));
        assert!(r["erreur"].s().contains("#2"));
    }
}
