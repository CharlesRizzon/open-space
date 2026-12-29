//! Le relevé que la page redemande chaque seconde, et les notifications.
use crate::maj;
use crate::moteur::*;
use crate::reglages::*;
use crate::suivi::*;
use archives::git::etats_git;
use machine::{conso, quota, repondre, travail};
use serde_json::{Value, json};
use socle::annonces::{self, court, extrait};
use socle::js::{self, Lire};
use std::collections::{HashMap, HashSet};
use std::sync::Mutex;

pub fn prevenir(son: &str, titre: &str, taches: Vec<Value>) { if *APP { dire(&format!("NOTIF {}", json!({ "son": son, "titre": titre, "taches": taches }))); } }
/// Les gros logiciels ouverts, relus de temps en temps. Quand Unreal a fini, la machine est libre.
pub fn surveiller_machine() {
    static UN_SEUL: Mutex<()> = Mutex::new(());
    let Ok(_un) = UN_SEUL.try_lock() else { return };
    let now = js::maintenant();
    let p = { let mut m = moteur(); m.en_releve = now; m.relever_programmes(); m.processus.clone() };
    let Some(fini) = p.and_then(|p| travail::surveiller_machine(&p, now)) else { return };
    let mut m = moteur();
    if !m.s().v["notif"].vrai() { return; }
    let agents = m.dernier.etats();
    let suite = travail::lourde_prete(&m.s().v, &agents).map_or(String::new(), |n| format!("\nEnsuite : {}", court(&travail::titre_note(&n), 80)));
    let texte = format!("Unreal a fini : {}.{suite}", fini.iter().map(travail::titre_travail).collect::<Vec<_>>().join(", "));
    prevenir(m.s().v["son"].s(), "", vec![json!({ "id": "", "titre": "Machine libre", "texte": texte })]);
}
impl Dernier { fn etats(&self) -> Vec<Value> { self.agents.iter().map(|a| json!({ "projet": a.projet, "etat": a.etat })).collect() } }

impl Moteur {
    pub fn relever(&mut self) -> String {
        let now = js::maintenant();
        if now - self.dernier.t < 1000 { return self.dernier.corps.clone(); }
        let (mut agents, mut erreurs) = (vec![], vec![]);
        self.gardes.clear();
        self.budget = 48 << 20;
        self.relever_programmes();
        agents.extend(self.agents_claude(now));
        match self.agents_codex(now) { Ok(l) => agents.extend(l), Err(e) => erreurs.push(format!("Codex : {e}")) }
        match self.agents_antigravity(now) { Ok(l) => agents.extend(l), Err(e) => erreurs.push(format!("Antigravity : {e}")) }
        self.partir_messages(&agents);
        self.suivre_departs(&mut agents, now);
        self.rattacher(&mut agents, now);

        let mut noms: HashMap<String, String> = self.suivi(now).table("gardees").iter().map(|(id, q)| (id.clone(), q["nom"].texte())).collect();
        noms.extend(agents.iter().filter(|a| !a.sous_agent()).map(|a| (a.id.clone(), a.nom.clone())));
        for a in agents.iter_mut().filter(|a| !a.sous_agent()) {
            a.parent = self.tete(&a.id, |x| noms.contains_key(x));
            a.parent_nom = a.parent.as_ref().map(|p| noms[p].clone());
        }
        self.connus = agents.iter().filter(|a| !a.sous_agent()).map(|a| {
            let arrete = a.etat == "pause" && !a.coupe.as_ref().is_some_and(|c| c.muet) && !agents.iter().any(|b| b.etat != "pause" && (b.chef.as_ref() == Some(&a.id) || b.parent.as_ref() == Some(&a.id)));
            (a.id.clone(), Connu { equipe: a.equipe.clone(), lien: a.lien.clone(), dossier: a.dossier.clone(), arrete })
        }).collect();
        self.lire_resumes(&agents);
        let mut finis: HashMap<String, i64> = HashMap::new(); // id -> fin : arrêté, sous-agents compris, sans rien demander. Même une vieille conversation rouverte, absente de la liste.
        for a in agents.iter_mut() {
            let Some(d) = a.dit.as_ref().filter(|d| self.connus.get(&a.id).is_some_and(|c| c.arrete) && a.coupe.is_none() && !extrait(&d.texte, d.panne, a.carte.as_deref()).question) else { continue };
            finis.insert(a.id.clone(), d.t);
            if !self.s().v["relais"][&a.id].vrai() { a.contexte = Some(Value::Null); } // il a fini : rien à renouveler, sauf relais déjà commencé
        }
        let mut a_faire = self.taches(&agents, now);
        for a in agents.iter_mut() { a.relais = self.etape_relais(&a.id, a.contexte.as_ref()); }
        for q in a_faire.iter_mut() {
            let id = q["id"].texte();
            let a = agents.iter().find(|a| a.id == id);
            if let Some(c) = a.and_then(|a| a.contexte.clone()) { q["contexte"] = c; }
            if let Some(r) = self.etape_relais(&id, a.and_then(|a| a.contexte.as_ref())) { q["relais"] = r.into(); }
            if let Some(p) = self.tete(&id, |x| noms.contains_key(x)) { q["parentNom"] = noms[&p].as_str().into(); q["parent"] = p.into(); }
            if let Some(d) = repondre::accord_de(&id, false) { q["accord"] = d; } else if let Some(m) = self.mode_reponse(q, Some(&agents)) { q["repondre"] = m.into(); }
            if let Some(t) = self.s().departs.iter().filter_map(|l| { let l = tenir(l); (l.id == id && l.etat == "fini").then(|| l.texte.clone()) }).next().flatten() { q["brouillon"] = t.into(); }
            if self.s().v["messages"][&id]["rate"].vrai() { // gardé pour après, il n'a pas pu partir
                (q["type"], q["panne"], q["texte"]) = ("question".into(), true.into(), "Ton message n'est pas parti : le dossier de la conversation est introuvable.".into());
                q["brouillon"] = self.s().v["messages"][&id]["texte"].clone();
            }
            let v = &self.s().v;
            if v["criteres"][&id].is_string() { q["critere"] = v["criteres"][&id].clone(); }
            let cle = format!("{}|{id}", archives::semaine::bornes(0, q["t"].n()).de);
            if v["reprises"][&cle].is_string() { q["motif"] = v["reprises"][&cle].clone(); }
            q["enCours"] = agents.iter().any(|a| a.etat != "pause" && a.parent.as_ref() == Some(&id)).into(); // ses sous-conversations travaillent encore
        }
        crate::fiches::signaler_blocages(&mut a_faire);
        // Chaque conversation principale non traitée garde sa place, même fermée.
        // En zone AFK pour une fin ou une relecture, au poste pour les autres attentes.
        let mut restent = HashSet::new();
        for q in &mut a_faire {
            // Même après annulation, un bilan plus récent ne peut plus changer la prime du rendu.
            let cle = format!("{}|{}", q["id"].s(), q["t"].n());
            if let Some(r) = self.s().v["registreValidations"].get(&cle) {
                q["prime"] = prime_resultat(r).into();
                q["primeFixee"] = true.into();
                if let Some(m) = q.as_object_mut() { m.shift_remove("estimationEnCours"); }
            }
            if q["type"] != "fini" || q["geste"].vrai() || q["enCours"].vrai() { continue; }
            if q["attente"].vrai() && !annonces::relecture(q["attente"].s()) { q["poste"] = true.into(); }
            if crate::suivi::rendu(q) && self.s().v["validations"][q["id"].s()] == q["t"] { q["valide"] = true.into(); }
            if !q["parent"].vrai() {
                q["reste"] = true.into();
                restent.insert(q["id"].texte());
            }
        }
        let tard: HashSet<String> = a_faire.iter().filter(|q| q["type"] == "question" && q["geste"] == "tard").map(|q| q["id"].texte()).collect();

        // après les départs : un programme laissé par un agent parti compte à part
        let vue = conso::conso(&agents.iter().map(|a| (a.id.clone(), a.pid.unwrap_or(0))).collect::<Vec<_>>(), &travail::logiciels());
        if let Some(v) = &vue { for a in agents.iter_mut() { a.conso = v.agents.get(&a.id).cloned(); a.logiciels = v.logiciels.get(&a.id).cloned(); } }
        if now - self.en_releve > 5000 && conso::releve().is_some_and(|r| travail::nouveau(&r.p)) { self.en_releve = now; std::thread::spawn(surveiller_machine); } // un gros logiciel vient de s'ouvrir : on lit tout de suite ce qu'il fait

        let chefs: HashSet<&str> = agents.iter().filter_map(|a| a.chef.as_deref().or(a.parent.as_deref().filter(|_| a.etat != "pause"))).collect(); // un chef dont l'équipe travaille encore reste là
        let s = self.suivi(now);
        let reste: Vec<Agent> = agents.iter().filter(|a| {
            // traité, ou remis à plus tard : il part tout de suite ; fini ou en attente : il reste jusqu'à ton geste, sinon le délai compte depuis sa fin, que rouvrir la conversation ne change pas
            a.etat != "pause" || chefs.contains(a.id.as_str()) || restent.contains(&a.id) || !s.traite(&a.id) && !tard.contains(&a.id) && !finis.get(&a.id).map_or(now - a.depuis > DEPART, |t| now - t > DEPART_FINI)
        }).cloned().collect();
        let absence = travail::absence(&mut s.v, &a_faire, now);
        self.dernier.agents = agents;
        let etats = self.dernier.etats();
        let mut file = travail::file(&self.s().v, &etats, None);
        for n in &mut file { if self.demarrable(n) { n["direct"] = true.into(); } }
        let projets: Vec<String> = reste.iter().map(|a| a.projet.clone()).chain(a_faire.iter().chain(&file).map(|q| q["projet"].texte())).collect();
        let couleurs = self.colorer(projets.iter().map(|p| p.as_str()), now);
        let (accueil, etat_maj, vigile) = (self.accueil(), self.etat_maj(), self.vigile(&reste));
        let v = &self.s().v;
        let mut corps = json!({ "heure": now, "agents": reste.iter().map(Agent::json).collect::<Vec<_>>(), "erreurs": erreurs, "git": etats_git(), "file": file, "absence": absence, "machine": travail::machine(vue.as_ref().map(|v| &v.seuls)) });
        if let Some(c) = &vue { corps["pc"] = c.pc.clone(); }
        corps["exploits"] = exploits(v, now);
        let corps = avec(corps, json!({ "quotas": quota::quotas(&v["quotaClaude"], &v["quota"], now), "vigile": vigile, "paroles": crate::paroles::paroles(&reste, now), "taches": a_faire, "notif": v["notif"], "panneau": v["panneau"], "fenetre": v["fenetre"], "theme": v["theme"], "son": v["son"], "nomSon": v["nomSon"], "chat": v["chat"], "jeu": v["jeu"], "villages": v["villages"], "accueil": accueil, "maj": etat_maj, "couleurs": couleurs }));
        (self.dernier.t, self.dernier.taches, self.dernier.corps) = (now, a_faire, corps.to_string());
        self.dernier.corps.clone()
    }
    fn etat_maj(&mut self) -> Value { // depuis : l'app vient d'être mise à jour, et tu n'as pas encore vu ce qui change
        let (version, vue) = (maj().version().to_string(), self.s().v["versionVue"].texte());
        avec(maj().etat(), json!({ "depuis": if !vue.is_empty() && !version.is_empty() && reseau::maj::comparer(&version, &vue).is_gt() { vue } else { String::new() } }))
    }

    // ---------- Notifications ----------
    fn conseil(&mut self, q: &Value) -> String {
        if q["type"] == "fini" && !q["attente"].vrai() { // la suite s'ouvre dans une conversation neuve : le conseil d'en changer est déjà suivi
            let etats = self.dernier.etats();
            if let Some(n) = travail::suivante(&self.s().v, q["projet"].s(), &etats) { return format!("\nEnsuite : {}", court(&travail::titre_note(&n), 80)); }
        }
        if q["relais"] != "relais" { "" } else if q["contexte"]["niveau"] == 2 { "\nChange de conversation pour la suite." } else { "\nÇa commence à faire beaucoup : pense à une conversation neuve." }.into()
    }
    /// Un agent travaille, ou une annonce attend : on regarde plus souvent, pour prévenir aussitôt.
    pub fn presse(&self) -> bool { self.dernier.agents.iter().any(|a| a.etat == "travail") || self.annonceur.en_suspens() }
    pub fn annoncer(&mut self, now: i64) {
        let occupe = self.dernier.agents.iter().any(|a| a.etat == "travail");
        let Some(m) = self.annonceur.annoncer(&self.dernier.taches, now, occupe, self.absent) else { return };
        for q in m.taches.iter().filter(|q| q["revenu"].vrai()) { self.s().retirer("gestes", q["id"].s()); } // de retour dans « À traiter », et déjà rappelée
        self.s().ecrire();
        if !self.s().v["notif"].vrai() { return; }
        let l: Vec<Value> = m.taches.iter().map(|q| {
            let pret = q["relais"] == "pret";
            let conseil = if pret || q["coupe"].vrai() { String::new() } else { self.conseil(q) };
            let ici = pret || !q["lien"].vrai(); // le clic montre alors Open Space : c'est ici que cette tâche se traite
            json!({ "id": if ici { "" } else { q["id"].s() }, "titre": format!("{} · {}", q["projet"].s(), q["nom"].s()), "texte": annonces::phrase(q, m.sorte, now) + &conseil })
        }).collect();
        let son = if m.son { self.s().v["son"].texte() } else { "aucun".into() };
        prevenir(&son, &annonces::titre(m.sorte, l.len()), l);
    }
}
