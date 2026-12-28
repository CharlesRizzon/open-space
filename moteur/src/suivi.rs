//! Ce qui est gardé d'un lancement à l'autre : réglages, tâches à traiter, notes, relais, couleurs.
use crate::agents::COUPE;
use crate::lieux::{self, HORS};
use crate::moteur::*;
use crate::reglages::*;
use machine::{depart, mesure, repondre, travail};
use serde_json::{Map, Value, json};
use socle::annonces::{Extrait, court, extrait};
use socle::js::{self, Lire};
use socle::motif;
use std::collections::HashSet;

// ---------- Réglages ----------
pub const SONS: [&str; 19] = ["windows", "bulle", "verre", "pulse", "neon", "orbite", "declic", "marimba", "bol", "nuage", "vague", "goutte", "carillon", "piano", "harpe", "flute", "hibou", "perso", "aucun"]; // perso : le fichier choisi, copié par l'app dans son dossier de données
pub const CHATS: [&str; 7] = ["siamois", "roux", "noir", "tigre", "tricolore", "chartreux", "smoking"]; // le chat de la zone AFK ; dessinés dans chats.js
pub const THEMES: [&str; 9] = ["geek", "office", "taverne", "station", "jardin", "ile", "usine", "light", "dark"];
pub fn mode_de(theme: &str) -> &'static str { if matches!(theme, "light" | "dark") { "serieux" } else { "fun" } }
pub fn habit(t: &str) -> String { if mode_de(t) == "serieux" { format!("data-theme=\"serieux\" data-ton=\"{t}\"") } else { format!("data-theme=\"{t}\"") } }
fn lire_theme(t: &str) -> &str { match t { "pro" => "office", "serieux" => "dark", t if THEMES.contains(&t) => t, _ => "geek" } } // « pro » et « serieux » : les noms d'avant les deux modes
fn objet(v: &Value) -> Value { if v.is_object() { v.clone() } else { json!({}) } }

/// Ce qu'il a dit en rendant la main ; `panne` et `attente` ne sont écrits que s'il y en a une.
fn dite(e: &Extrait, t: i64) -> Value {
    let mut v = json!({ "type": if e.question { "question" } else { "fini" }, "t": t, "texte": e.texte });
    if e.panne { v["panne"] = true.into(); }
    if let Some(a) = &e.attente { v["attente"] = a.as_str().into(); }
    v
}
/// Une tâche qui t'attend dit où elle en est. `milieu` : il s'est arrêté en plein tour. Sinon, sa dernière étape est finie : l'app ne la coche qu'après lui.
fn avec_etapes(mut q: Value, plan: &Value, milieu: bool) -> Value {
    if q["type"] == "question" && plan["etapes"].l().iter().any(|e| e["etat"] == "reste" || milieu && e["etat"] == "cours") { q["avancement"] = plan.clone(); }
    q
}
/// `v` : { file : notes à lancer, absence, quota : celui de Codex, quotaClaude, choix : projet -> équipe, ia : celles choisies ou écartées, accueilVu, versionVue : celle dont tu connais les nouveautés,
/// debut, notif, gestes : id -> { t, geste }, gardees : id -> tâche, actifs : agents vus au travail, relais : id -> { t, equipe, dossier }, messages : id -> { t, texte, rate }, à envoyer quand il aura fini, reprises : id -> { t, id : où elle continue }, faites : id -> tâche finie, sept jours }. Les projets ajoutés à la main sont dans `lieux`.
pub struct Suivi {
    pub v: Value,
    pub departs: Vec<depart::Lien>, // agents démarrés d'ici ou à qui on a répondu d'ici
    ecrit: String,
}
impl Suivi {
    fn lire(now: i64, version: &str) -> Suivi {
        let ecrit = std::fs::read_to_string(DONNEES.join("taches.json")).unwrap_or_default(); // vide : premier lancement
        let j = js::json(ecrit.as_bytes()).unwrap_or_default();
        lieux::lire_ajouts(&j["ajoutes"]);
        let mut themes = json!({ "fun": "geek", "serieux": "dark" }); // le dernier thème de chaque mode
        for t in [j["themes"]["fun"].s(), j["themes"]["serieux"].s(), lire_theme(j["theme"].s())] { if THEMES.contains(&t) { themes[mode_de(t)] = t.into(); } }
        let ou = |v: &Value| if v.vrai() { v.clone() } else { Value::Null };
        let debut = j["debut"].as_f64().or_else(|| j["debut"].s().parse().ok()).unwrap_or(0.) as i64;
        let v = json!({
            "file": j["file"].l().iter().filter(|n| n["id"].vrai() && n["texte"].vrai()).collect::<Vec<_>>(), "absence": ou(&j["absence"]), "quota": ou(&j["quota"]), "quotaClaude": ou(&j["quotaClaude"]),
            "choix": objet(&j["choix"]), "dernierProjet": j["dernierProjet"].texte(), "ia": objet(&j["ia"]), "ajoutes": [], "departs": [],
            "accueilVu": !ecrit.is_empty() && j["accueilVu"] != false, "versionVue": if motif!(r"^\d+\.\d+\.\d+$").test(j["versionVue"].s()) { j["versionVue"].s() } else { version }, "debut": if debut != 0 { debut } else { now - 24 * 60 * MIN },
            "notif": j["notif"] != false, "panneau": j["panneau"] != false, "theme": lire_theme(j["theme"].s()), "themes": themes, "son": if SONS.contains(&j["son"].s()) { j["son"].s() } else { "windows" }, "nomSon": j["nomSon"].s(), "chat": if CHATS.contains(&j["chat"].s()) { j["chat"].s() } else { CHATS[0] },
            "gestes": objet(&j["gestes"]), "gardees": objet(&j["gardees"]), "actifs": objet(&j["actifs"]), "relais": objet(&j["relais"]), "messages": objet(&j["messages"]), "reprises": objet(&j["reprises"]), "faites": objet(&j["faites"]),
        });
        Suivi { v, departs: j["departs"].l().iter().filter_map(depart::Depart::lire).map(|d| depart::Lien::new(d.into())).collect(), ecrit }
    }
    pub fn ecrire(&mut self) {
        let mut v = self.v.clone();
        v["ajoutes"] = lieux::ajouts_json();
        v["departs"] = self.departs.iter().map(|l| tenir(l).json()).collect();
        let t = v.to_string();
        if t == self.ecrit { return; }
        let (f, tmp) = (DONNEES.join("taches.json"), DONNEES.join("taches.json.tmp"));
        if std::fs::create_dir_all(&*DONNEES).and_then(|_| std::fs::write(&tmp, &t)).and_then(|_| std::fs::rename(&tmp, &f)).is_ok() { self.ecrit = t; } // sinon, réessayé au prochain changement
    }
    pub fn debut(&self) -> i64 { self.v["debut"].n() }
    pub fn table(&mut self, nom: &str) -> &mut Map<String, Value> {
        if !self.v[nom].is_object() { self.v[nom] = json!({}); }
        self.v[nom].as_object_mut().unwrap()
    }
    pub fn garder(&mut self, id: &str, q: Value) { self.table("gardees").insert(id.into(), q); }
    pub fn retirer(&mut self, table: &str, id: &str) -> bool { self.table(table).shift_remove(id).is_some() }
    pub fn geste(&mut self, id: &str, t: i64, geste: &str, a: Option<i64>) {
        let mut g = json!({ "t": t, "geste": geste });
        if let Some(a) = a { g["a"] = a.into(); }
        self.table("gestes").insert(id.into(), g);
    }
    /// Traité par l'utilisateur : l'agent n'a plus rien à faire ici. Un relais commencé le retient, sinon l'étape « Conversation neuve » disparaîtrait avec lui.
    pub fn traite(&self, id: &str) -> bool {
        let (q, g) = (&self.v["gardees"][id], &self.v["gestes"][id]);
        q.vrai() && g["geste"] == "vu" && g["t"].n() >= q["t"].n() && !self.v["relais"][id].vrai()
    }
    pub fn depart(&self, id: &str) -> Option<&depart::Lien> { self.departs.iter().find(|l| tenir(l).id == id) }
}
pub fn tenir<T>(m: &std::sync::Mutex<T>) -> std::sync::MutexGuard<'_, T> { m.lock().unwrap_or_else(|e| e.into_inner()) }
pub fn lien_de(l: &depart::Depart) -> String { if l.lien.is_empty() { depart::lien_de(l) } else { l.lien.clone() } }

impl Moteur {
    pub fn suivi(&mut self, now: i64) -> &mut Suivi { self.suivi.get_or_insert_with(|| Suivi::lire(now, crate::maj().version())) }
    pub fn s(&mut self) -> &mut Suivi { self.suivi(js::maintenant()) }

    // ---------- Code couleur ----------
    /// Le premier projet vu prend la première couleur libre et la garde, même après un redémarrage.
    /// Quand tout est pris, on reprend la couleur du projet absent depuis le plus longtemps.
    pub fn colorer<'a>(&mut self, projets: impl IntoIterator<Item = &'a str>, now: i64) -> Vec<(String, i64)> {
        let (fichier, jour) = (DONNEES.join("couleurs.json"), now.div_euclid(86_400_000));
        let couleurs = self.couleurs.get_or_insert_with(|| lire_json(&fichier).and_then(|j| Some(j.as_object()?.iter().filter(|(_, c)| c["rang"].is_i64()).map(|(p, c)| (p.clone(), c["rang"].n(), c["vu"].n())).collect())).unwrap_or_default());
        let mut noms: Vec<&str> = projets.into_iter().filter(|p| !p.is_empty() && *p != HORS).collect();
        noms.sort_by(|a, b| a.encode_utf16().cmp(b.encode_utf16()));
        noms.dedup();
        let mut change = false;
        for c in couleurs.iter_mut().filter(|c| noms.contains(&c.0.as_str()) && c.2 != jour) { c.2 = jour; change = true; }
        for p in &noms {
            if couleurs.iter().any(|c| c.0 == *p) { continue; }
            let mut rang = (0..).find(|r| couleurs.iter().all(|c| c.1 != *r)).unwrap_or(0);
            if rang >= NUANCES as i64 && let Some(i) = (0..couleurs.len()).filter(|i| !noms.contains(&couleurs[*i].0.as_str())).min_by_key(|i| couleurs[*i].2) { rang = couleurs.remove(i).1; }
            couleurs.push((p.to_string(), rang, jour));
            change = true;
        }
        if change { // si rien ne s'écrit, les couleurs restent justes jusqu'à la fermeture
            let j: Map<String, Value> = couleurs.iter().map(|(p, rang, vu)| (p.clone(), json!({ "rang": rang, "vu": vu }))).collect();
            let _ = std::fs::create_dir_all(&*DONNEES).and_then(|_| std::fs::write(&fichier, Value::Object(j).to_string()));
        }
        noms.iter().map(|p| (p.to_string(), couleurs.iter().find(|c| c.0 == *p).map_or(0, |c| c.1))).collect()
    }

    // ---------- Tâches ----------
    // Une tâche demande ton attention quand son agent pose une question ou a fini. Elle reste dans la liste tant que tu ne l'as pas traitée,
    // même si l'agent a quitté le bureau. Lui répondre la retire toute seule.
    /// Une session au travail qui disparaît, app fermée, plantage ou PC redémarré, ne dira plus rien : son journal montre si elle avait fini.
    fn chercher_disparus(&mut self, presents: &HashSet<String>, now: i64) {
        let actifs = self.suivi(now).table("actifs").clone();
        self.disparus.retain(|id, _| !presents.contains(id) && actifs.contains_key(id));
        for (id, a) in actifs {
            if presents.contains(&id) || now - *self.disparus.entry(id.clone()).or_insert(now) < DISPARU { continue; }
            let equipe = a["equipe"].s();
            let fin = self.journaux.fin(equipe, a["journal"].s());
            if fin.as_ref().is_some_and(|f| now - f.ts < DISPARU) { continue; } // elle écrit encore
            let plan = fin.as_ref().map_or(Value::Null, |f| f.plan.clone());
            let t = fin.map_or(0, |f| if f.arretee != 0 { f.arretee } else if f.fond.as_ref().is_some_and(|x| x.attendu(f.ts, a["lance"].n()).is_some()) { f.ts } else { 0 });
            let s = self.suivi(now);
            s.retirer("actifs", &id);
            if t != 0 { s.garder(&id, avec_etapes(json!({ "id": id, "nom": a["nom"], "projet": a["projet"], "equipe": equipe, "lien": a["lien"], "type": "question", "panne": true, "coupe": true, "t": t, "texte": COUPE }), &plan, true)); }
        }
    }
    pub fn taches(&mut self, agents: &[Agent], now: i64) -> Vec<Value> {
        let chefs: HashSet<&str> = agents.iter().filter_map(|a| a.chef.as_deref()).collect();
        let mut presents = HashSet::new();
        for a in agents.iter().filter(|a| !a.sous_agent()) {
            presents.insert(a.id.clone());
            let s = self.suivi(now);
            let frais = |t: i64| t > s.debut() && now - t < OUBLI;
            let base = || json!({ "id": a.id, "nom": a.nom, "projet": a.projet, "equipe": a.equipe, "lien": a.lien });
            let q = if a.etat == "attend" { Some(avec(base(), json!({ "type": "question", "t": if a.depuis != 0 { a.depuis } else { now }, "texte": a.carte.as_ref().map_or(a.action.clone(), |c| court(c, 220)) }))) }
                else if a.etat != "pause" || chefs.contains(a.id.as_str()) { None }
                else if let Some(c) = &a.coupe { frais(c.t).then(|| avec(base(), json!({ "type": "question", "panne": true, "coupe": true, "t": c.t, "texte": c.texte }))) }
                else { a.dit.as_ref().filter(|d| frais(d.t)).map(|d| { let e = extrait(&d.texte, d.panne, a.carte.as_deref()); avec(base(), dite(&e, d.t)) }) };
            match a.journal.as_ref().filter(|_| a.etat == "travail") {
                Some(j) => { let x = json!({ "nom": a.nom, "projet": a.projet, "equipe": a.equipe, "lien": a.lien, "journal": j, "lance": a.lance }); s.table("actifs").insert(a.id.clone(), x); }
                None => { s.retirer("actifs", &a.id); }
            }
            match q { Some(q) => s.garder(&a.id, avec_etapes(q, &a.plan, a.etat == "attend" || a.coupe.is_some())), None => { s.retirer("gardees", &a.id); if a.etat == "travail" { s.retirer("gestes", &a.id); s.retirer("faites", &a.id); } } }
        }
        self.chercher_disparus(&presents, now);
        self.retenir_faites(now);
        let gardees: Vec<(String, i64, bool)> = self.suivi(now).table("gardees").iter().map(|(id, q)| (id.clone(), q["t"].n(), q["type"] == "fini")).collect();
        for (id, t, fini) in gardees {
            let geste = self.s().v["gestes"][&id]["geste"].texte();
            let vieux = now - t > if fini && geste != "tard" { RANGE } else { OUBLI };
            if vieux || !presents.contains(&id) && (geste == "vu" || self.importe(&id)) { self.s().retirer("gardees", &id); }
        }
        let s = self.s();
        for m in ["gestes", "relais", "messages", "reprises"] { s.table(m).retain(|_, g| now - g["t"].n() <= OUBLI); }
        s.ecrire();
        s.v["gardees"].as_object().into_iter().flat_map(|m| m.values()).filter_map(|q| {
            let (g, mut q) = (&s.v["gestes"][q["id"].s()], q.clone());
            if !g.vrai() || g["t"].n() < q["t"].n() { q["geste"] = "".into(); return Some(q); }
            let (tard, a) = (g["geste"] == "tard", g["a"].n());
            let revenu = tard && a > 0 && a <= now;
            q["geste"] = if revenu { "".into() } else { g["geste"].clone() };
            if revenu { q["revenu"] = true.into(); } else if tard && a != 0 { q["rappel"] = a.into(); }
            (q["geste"] != "vu").then_some(q)
        }).collect()
    }

    /// Ce qui est fini reste sept jours dans « Où on en est », même retiré de « Terminé ». Une question close par « Fait » compte aussi, pas une panne.
    fn retenir_faites(&mut self, now: i64) {
        let gardees: Vec<Value> = self.suivi(now).table("gardees").values().cloned().collect();
        for q in gardees {
            let (id, importe) = (q["id"].texte(), self.importe(q["id"].s()));
            let s = self.s();
            let g = &s.v["gestes"][&id];
            let close = !q["panne"].vrai() && g["geste"] == "vu" && g["t"].n() >= q["t"].n();
            if !importe && (q["type"] == "fini" || close) {
                let f = json!({ "id": id, "nom": q["nom"], "projet": q["projet"], "equipe": q["equipe"], "lien": q["lien"], "t": q["t"], "texte": q["texte"] });
                s.table("faites").insert(id, f);
            } else { s.retirer("faites", &id); }
        }
        self.s().table("faites").retain(|_, q| now - q["t"].n() <= OUBLI);
    }

    // ---------- Agents démarrés d'ici ----------
    // Leur programme se ferme dès qu'ils ont fini : c'est ici qu'on garde ce qu'ils ont dit. Tant qu'ils travaillent, leur app refuse de les ouvrir : on les suit ici.
    pub fn suivre_departs(&mut self, agents: &mut Vec<Agent>, now: i64) {
        let s = self.suivi(now);
        s.departs.retain(|l| now - tenir(l).t < OUBLI);
        for lien in s.departs.clone() {
            let parti = tenir(&lien).t;
            if tenir(&lien).etat == "cours" && !repondre::en_vie(&lien) { depart::suivre(&lien, &|pid| self.tourne(pid, parti)); }
            let mut l = tenir(&lien);
            let mut i = agents.iter().position(|a| a.id == l.id);
            if l.reponse && i.is_some_and(|i| agents[i].debut > l.t) { l.texte = None; } // Codex l'a lue
            if (l.reponse || l.direct) && l.etat != "fini" && let Some(a) = i.map(|i| &mut agents[i]).filter(|a| a.etat == "pause" && a.dit.as_ref().map(|d| d.t).or(a.coupe.as_ref().map(|c| c.t)).filter(|t| *t != 0).unwrap_or(a.depuis) <= l.t) { // son journal ne montre pas encore la réponse
                if l.etat == "file" && now - l.t > FILE_MAX { l.etat = "fini".into(); l.echec = Some("Ta réponse attend dans la file de Codex. Ouvre la conversation pour la faire partir.".into()); }
                else { a.mettre("travail", "pense", if l.etat == "file" { "Dans la file de Codex" } else if l.reponse { "Lit ta réponse" } else { "Démarre" }); (a.depuis, a.dit, a.carte, a.coupe) = (l.t, None, None, None); }
            }
            if l.etat == "file" { if i.map_or(now - l.t > FILE_MAX, |i| agents[i].debut > l.t) { l.etat = "recue".into(); } continue; } // l'app de Codex s'en occupe
            if l.etat == "recue" { continue; }
            if l.etat == "cours" {
                if i.is_none() {
                    agents.push(Agent { id: l.id.clone(), equipe: l.equipe.clone(), nom: l.nom.clone(), etat: "travail", genre: "pense", action: if l.reponse { "Lit ta réponse" } else { "Démarre" }.into(), projet: l.projet.clone(), origine: "Open Space".into(), depuis: l.t, lance: l.t, dossier: l.dossier.clone(), contexte: Some(Value::Null), ..Default::default() });
                }
                let dernier = agents.len() - 1;
                let a = &mut agents[*i.get_or_insert(dernier)];
                a.arretable = true;
                a.provisoire = l.equipe == "codex" && !l.connu && !l.reponse;
                a.lien = if a.etat == "pause" { lien_de(&l) } else { String::new() };
                if let Some(d) = repondre::accord_de(&l.id, false) { a.mettre("attend", "attend", d["titre"].s()); (a.depuis, a.demande) = (d["t"].n(), Some("accord")); }
                else if (l.reponse || l.direct) && a.etat == "attend" { a.mettre("travail", "pense", "Lit ton choix"); } // sa session dit encore qu'il attend
                continue;
            }
            if l.fin == 0 {
                if i.is_some_and(|i| agents[i].pid.is_some_and(|p| !mesure::en_vie(p))) { // il s'est fermé pendant ce relevé, juste après avoir été vu au travail
                    agents.retain(|a| a.id != l.id && a.chef.as_ref() != Some(&l.id));
                    i = None;
                }
                l.fin = now;
                if !l.de.is_empty() && l.texte.is_some() && self.jamais_lue(&l) { // l'agent n'a pas pris la suite : tout revient à la conversation d'origine
                    let (de, neuf) = (std::mem::take(&mut l.de), l.id.clone());
                    agents.retain(|a| a.id != neuf);
                    if l.etat == "fini" && l.echec.is_none() { l.echec = Some("Ta réponse n'est pas partie : Open Space s'est fermé trop tôt.".into()); }
                    let s = self.suivi(now);
                    for t in ["actifs", "gardees"] { s.retirer(t, &neuf); }
                    for t in ["reprises", "gestes"] { s.retirer(t, &de); }
                    s.table("reprises").insert(neuf, json!({ "t": now, "id": de }));
                    i = agents.iter().position(|a| a.id == de);
                    l.id = de;
                }
                l.mot = Some(l.echec.clone().unwrap_or_else(|| if l.reponse || l.direct { COUPE.into() } else { depart::panne(&l) }));
                self.suivi(now).retirer("actifs", &l.id);
                if i.is_none() && l.etat == "fini" { self.conclure(&mut l, now); }
                let _ = std::fs::remove_file(&l.sortie); // sinon, effacé plus tard
            }
            if let Some(a) = i.map(|i| &mut agents[i]).filter(|a| if a.equipe == "codex" { a.debut <= l.fin && (a.etat != "pause" || a.dit.is_none() || l.echec.is_some()) } else { l.echec.is_some() && l.texte.is_some() && a.etat != "travail" && a.dit.as_ref().filter(|_| a.etat == "pause").map_or(a.depuis, |d| d.t) <= l.t }) { // son journal ne dit pas qu'il s'est arrêté ; repris dans l'app, il a un nouveau début
                a.mettre("pause", "pause", "En pause");
                (a.depuis, a.dit, a.coupe) = (l.fin, None, (l.etat != "arrete").then(|| Coupe { t: l.fin, texte: l.mot.clone().unwrap_or_default(), muet: false }));
            }
        }
    }
    fn jamais_lue(&mut self, l: &depart::Depart) -> bool {
        let journal = self.journal_claude(l.id.split_once(':').map_or("", |x| x.1));
        !journal.and_then(|j| self.journaux.fin(&l.equipe, &j)).is_some_and(|f| f.demande > l.t - 2000)
    }
    fn conclure(&mut self, l: &mut depart::Depart, now: i64) {
        let claude = l.equipe == "claude";
        let n = l.id.split_once(':').map_or("", |x| x.1).to_string();
        let journal = if claude { self.journal_claude(&n) } else { let _ = self.ouvrir_codex(); self.fil_codex(&n, ["rollout_path"]).map(|[j]| j).filter(|j| !j.is_empty()) }; // base occupée : sa sortie suffira
        let fin: Option<Fin> = journal.as_ref().and_then(|j| self.journaux.fin(&l.equipe, j));
        if (l.reponse || l.direct) && l.texte.is_some() && l.echec.is_none() {
            if fin.as_ref().is_some_and(|f| f.demande > l.t - 2000) { l.texte = None; } else { l.echec = Some(format!("{} : Open Space s'est fermé trop tôt.", if l.reponse { "Ta réponse n'est pas partie" } else { "L'agent n'a pas démarré" })); }
        }
        let coupe = fin.as_ref().is_some_and(|f| f.arretee != 0);
        let dit = fin.as_ref().filter(|_| !coupe).and_then(|f| f.dit.as_ref().filter(|d| !claude || d.t >= f.demande).map(|d| (if f.fin != 0 { f.fin } else { d.t }, extrait(&d.texte, d.panne, f.carte.as_deref()))));
        let rate = |texte: String| json!({ "type": "question", "panne": true, "coupe": true, "t": now, "texte": texte });
        let suite = match (&l.echec, dit) {
            (Some(e), _) => rate(e.clone()),
            (_, Some((t, e))) => dite(&e, t),
            _ => rate(if coupe { COUPE.into() } else { court(l.mot.as_deref().unwrap_or(""), 220) }),
        };
        let plan = fin.as_ref().map_or(Value::Null, |f| f.plan.clone());
        let q = avec(json!({ "id": l.id, "nom": l.nom, "projet": l.projet, "equipe": l.equipe, "lien": if journal.is_some() { lien_de(l) } else { String::new() } }), suite);
        self.suivi(now).garder(&l.id, avec_etapes(q, &plan, coupe || l.echec.is_some()));
    }

    // ---------- Relais ----------
    // Remplacer une conversation surchargée se fait en deux gestes : « relais » ouvre l'ancienne, où coller la demande de résumé copiée par la page ;
    // le résumé est lu dans sa réponse, puis « neuve » ouvre une conversation dans le même dossier, déjà remplie avec lui. Entre les deux, le relais est gardé, même si l'app est relancée.
    // « fraiche » ouvre tout de suite une conversation vide dans le même dossier, sans résumé : pour un nouveau sujet.
    // On ne le propose qu'à l'arrêt : en plein travail, le résumé serait faux et deux agents toucheraient les mêmes fichiers.
    pub fn etape_relais(&mut self, id: &str, contexte: Option<&Value>) -> Option<&'static str> {
        let r = &self.s().v["relais"][id];
        if r.vrai() { return Some(if r["resume"].vrai() { "pret" } else { "neuve" }); }
        let (niveau, connu) = (contexte?["niveau"].n(), self.connus.get(id)?);
        if niveau == 0 { None } else if connu.arrete { Some("relais") } else if niveau == 2 { Some("attendre") } else { None }
    }
    pub fn lire_resumes(&mut self, agents: &[Agent]) {
        let s = self.s();
        let mut change = false;
        for (id, r) in s.table("relais").iter_mut() {
            let Some(d) = agents.iter().find(|a| a.id == *id && a.etat == "pause").and_then(|a| a.dit.as_ref()).filter(|d| d.t > r["t"].n()) else { continue };
            if let Some(t) = travail::resume_de(&d.texte).filter(|t| r["resume"] != t.as_str()) { r["resume"] = t.into(); change = true; }
        }
        if change { s.ecrire(); }
    }
    pub fn ouvrir_lien(&mut self, l: &str) { if *APP { dire(&format!("OUVRIR {l}")) } else { self.a_ouvrir = l.into() } }
    pub fn relayer(&mut self, id: &str, geste: &str, now: i64) -> bool {
        let connu = self.connus.get(id).filter(|c| c.arrete).map(|c| (c.equipe.clone(), c.dossier.clone(), c.lien.clone()));
        let neuf = |equipe: &str, dossier: &str, texte: &str| travail::lien_neuf(travail::Neuf { equipe, dossier, texte, numero: "" });
        let lien = match geste {
            "relais" => {
                let Some((equipe, dossier, lien)) = connu else { return false };
                self.s().table("relais").insert(id.into(), json!({ "t": now, "equipe": equipe, "dossier": dossier }));
                if !lien.is_empty() { self.ouvrir_lien(&lien); }
                None
            }
            "fraiche" => { let Some((equipe, dossier, _)) = connu else { return false }; Some(neuf(&equipe, &dossier, "")) }
            _ => {
                let Some(r) = self.s().table("relais").shift_remove(id) else { return false };
                (geste == "neuve").then(|| neuf(r["equipe"].s(), r["dossier"].s(), r["resume"].s()))
            }
        };
        if let Some(l) = lien {
            self.ouvrir_lien(&l);
            if self.s().v["gardees"][id]["type"] == "fini" { self.s().geste(id, now, "vu", None); }
        }
        self.s().ecrire();
        true
    }
}
pub const NUANCES: usize = 10; // nombre de couleurs de PALETTE, dans dessin.js
pub fn avec(mut a: Value, b: Value) -> Value { if let (Value::Object(a), Value::Object(b)) = (&mut a, b) { a.extend(b); } a }

#[cfg(test)]
mod essais {
    use super::*;
    use machine::mesure::{EPOQUE, Programme};
    #[test]
    fn un_agent_qui_se_ferme_pendant_un_releve_laisse_sa_tache() {
        let mut p = std::process::Command::new("cmd").args(["/c", "exit"]).spawn().unwrap();
        p.wait().unwrap(); // gardé jusqu'au bout : son numéro ne passe à personne
        let (id, now) = ("claude:essai-ferme-pendant-un-releve", js::maintenant());
        let l: depart::Lien = depart::Lien::new(depart::Depart { id: id.into(), t: now - 5000, pid: p.id(), nom: "Essai".into(), equipe: "claude".into(), etat: "fini".into(), connu: true, direct: true, ..Default::default() }.into());
        let mut m = moteur();
        let avant = m.suivi.replace(Suivi { v: json!({ "gardees": {}, "actifs": {}, "gestes": {} }), departs: vec![l], ecrit: String::new() });
        let mut agents = vec![Agent { id: id.into(), pid: Some(p.id()), equipe: "claude".into(), etat: "travail", ..Default::default() }, Agent { id: "aide".into(), chef: Some(id.into()), ..Default::default() }];
        m.suivre_departs(&mut agents, now);
        let garde = m.suivi.as_ref().unwrap().v["gardees"][id].clone();
        m.suivi = avant;
        assert!(agents.is_empty());
        assert_eq!((garde["id"].s(), garde["type"].s()), (id, "question"));
        drop(p);
    }
    #[test]
    fn un_numero_repris_par_un_autre_node_n_est_pas_l_agent() {
        let (moi, now) = (std::process::id(), js::maintenant());
        let mut m = moteur();
        let avant = m.processus.replace([(moi, Programme { pid: moi, pere: 0, depart: now + EPOQUE, nom: "node.exe".into() })].into());
        let r = (m.tourne(moi, now), m.tourne(moi, now - 3_600_000));
        m.processus = avant;
        assert_eq!(r, (true, false));
    }
}
