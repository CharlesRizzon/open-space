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
pub const SONS: [&str; 28] = ["windows", "bulle", "verre", "pulse", "neon", "orbite", "declic", "marimba", "bol", "nuage", "vague", "goutte", "carillon", "piano", "harpe", "flute", "hibou", "velours", "noyer", "sonar", "bronze", "satin", "cedre", "radar", "cuivre", "ambre", "perso", "aucun"]; // perso : le fichier choisi, copié par l'app dans son dossier de données
pub const BANDEAUX: [&str; 4] = ["aurore", "lac", "voile", "opaline"];
pub const VITESSES_BANDEAU: [&str; 2] = ["tres-lent", "lent"];
pub const CHATS: [&str; 7] = ["siamois", "roux", "noir", "tigre", "tricolore", "chartreux", "smoking"]; // le chat de la zone AFK ; dessinés dans chats.js
pub const THEMES: [&str; 17] = ["geek", "office", "taverne", "station", "jardin", "ile", "usine", "labo", "planque", "light", "dark", "brume", "brume-sombre", "iris", "nacre", "jeu", "jeu-clair"]; // jeu : le mode Jeu en sombre, son nom depuis le début
pub fn mode_de(theme: &str) -> &'static str { match theme { "light" | "dark" | "brume" | "brume-sombre" | "iris" | "nacre" => "serieux", "jeu" | "jeu-clair" => "jeu", _ => "fun" } }
pub fn habit(t: &str) -> String { match (mode_de(t), t) { ("serieux", _) | (_, "jeu-clair") => format!("data-theme=\"{}\" data-ton=\"{t}\"", mode_de(t)), _ => format!("data-theme=\"{t}\"") } }
fn lire_theme(t: &str) -> &str { match t { "pro" => "office", "serieux" => "dark", t if THEMES.contains(&t) => t, _ => "geek" } } // « pro » et « serieux » : les noms d'avant les modes
/// La partie du mode Jeu : { atelier : projet -> { acquis, porte }, l'arme, la coiffe et la tenue, de 1 à 3 ; saison : le décor choisi, absent pour la forêt }. pierres et pris datent de la Vallée : on les garde. Le reste est ignoré.
pub const SAISONS: [&str; 4] = ["automne", "hiver", "cerisiers", "profondeurs"]; // comme dans clairiere.js
pub fn lire_jeu(v: &Value) -> Value {
    let nombres = |v: &Value| v.as_object().map(|m| m.iter().filter(|(k, n)| k.len() <= 200 && n.as_u64().is_some_and(|n| n < 1_000_000)).take(500).map(|(k, n)| (k.clone(), n.clone())).collect::<Map<String, Value>>()).unwrap_or_default();
    let niveaux = |v: &Value| v.as_array().filter(|l| l.len() == 3).and_then(|l| l.iter().map(|n| n.as_u64().filter(|n| (1..=3).contains(n))).collect::<Option<Vec<u64>>>());
    let equipement = |e: &Value| {
        let (acquis, porte) = (niveaux(&e["acquis"])?, niveaux(&e["porte"])?);
        porte.iter().zip(&acquis).all(|(p, a)| p <= a).then(|| json!({ "acquis": acquis, "porte": porte })) // on ne porte que ce qu'on a
    };
    let cle = |k: &str| k.len() <= 200 && !matches!(k, "" | "__proto__" | "prototype" | "constructor");
    let atelier = v["atelier"].as_object().map(|m| m.iter().filter(|(k, _)| cle(k)).filter_map(|(k, e)| Some((k.clone(), equipement(e)?))).take(500).collect::<Map<String, Value>>()).unwrap_or_default();
    let mut jeu = json!({ "pierres": nombres(&v["pierres"]), "pris": nombres(&v["pris"]), "atelier": atelier });
    if SAISONS.contains(&v["saison"].s()) { jeu["saison"] = v["saison"].clone(); }
    jeu
}
/// La place choisie pour la fenêtre d'un agent : { cote, x, y }, x depuis ce côté de la page. Rien, ou une place abîmée : collée à la liste.
pub fn lire_fenetre(v: &Value) -> Value {
    let pixels = |n: &Value| n.as_i64().filter(|n| n.abs() <= 20_000);
    match (v["cote"].s(), pixels(&v["x"]), pixels(&v["y"])) { (c @ ("gauche" | "droite"), Some(x), Some(y)) => json!({ "cote": c, "x": x, "y": y }), _ => Value::Null }
}
const MAX_VILLAGES: usize = 100;
/// Chaque projet garde ses récoltes à part. Une entrée abîmée sur disque ne fait pas perdre les autres projets.
fn lire_villages(v: &Value) -> Map<String, Value> {
    let cle = |k: &str| !k.is_empty() && !matches!(k, "__proto__" | "prototype" | "constructor");
    let entier = |n: &Value| n.as_u64().is_some_and(|n| n <= 9_007_199_254_740_991); // entier exact en JavaScript
    let ressources = |r: &Value| r.as_object().is_some_and(|m| m.len() == 5 && ["bois", "fer", "savoir", "vivres", "influence"].iter().all(|k| entier(&r[*k])));
    let valide = |p: &Value| {
        p.as_object().is_some_and(|m| m.keys().all(|k| matches!(k.as_str(), "stock" | "reserve" | "niveaux" | "pris")))
            && ressources(&p["stock"])
            && p.get("reserve").is_none_or(ressources) // la récolte automatique n'a pas de réserve
            && p["niveaux"].as_object().is_some_and(|m| {
                // Les anciens villages n'ont que les trois bâtiments de départ.
                ["chateau", "auberge", "ateliers"].iter().all(|k| m.contains_key(*k))
                    && m.iter().all(|(k, n)| match k.as_str() {
                        "chateau" | "auberge" | "ateliers" => matches!(n.as_u64(), Some(0..=2)),
                        "moulin" | "laboratoire" | "observatoire" => matches!(n.as_u64(), Some(0..=1_000_000)),
                        _ => false,
                    })
            })
            && p["pris"].as_object().is_some_and(|m| m.len() <= 500 && m.iter().all(|(k, n)| cle(k) && js::longueur(k) <= 240 && entier(n)))
    };
    let Some(projets) = v.as_object() else { return Map::new() };
    projets.iter().filter(|(k, p)| cle(k) && valide(p)).take(MAX_VILLAGES).map(|(k, p)| (k.clone(), p.clone())).collect()
}
fn objet(v: &Value) -> Value { if v.is_object() { v.clone() } else { json!({}) } }

fn jour_local(t: i64) -> String {
    chrono::DateTime::from_timestamp_millis(t).unwrap_or_default().with_timezone(&chrono::Local).date_naive().to_string()
}
/// Un rendu sans prime enregistrée vaut un point, comme avant les primes.
pub fn prime_resultat(r: &Value) -> i64 {
    r["prime"].as_i64().filter(|n| (1..=3).contains(n)).unwrap_or(1)
}
/// La force de l'équipe quand son résultat a été validé, de 1 à 7. Sans force enregistrée, comme avant les maîtres, elle vaut 1.
fn force_resultat(r: &Value) -> i64 { r["force"].as_i64().filter(|n| (1..=7).contains(n)).unwrap_or(1) }
/// Une force de base, plus une par pièce achetée à l'Atelier : comme forceDe, dans maitres.js.
fn force_de(jeu: &Value, projet: &str) -> i64 {
    1 + lire_jeu(jeu)["atelier"][projet]["acquis"].l().iter().map(|n| n.n() - 1).sum::<i64>()
}
/// Le registre démarre à la première utilisation. Une ancienne validation, même annulée
/// puis rétablie, ne donne pas de coffre rétroactif. Seule sa clé est conservée.
fn lire_registre(j: &Value) -> Value {
    if j["registreValidations"].is_object() { return j["registreValidations"].clone(); }
    let mut registre = Map::new();
    if let Some(anciennes) = j["validations"].as_object() {
        for (id, t) in anciennes {
            if t.is_i64() && t.n() > 0 { registre.insert(format!("{id}|{t}"), Value::Null); }
        }
    }
    Value::Object(registre)
}
/// Seuls les comptes par projet sont transmis à la page, jamais les clés des conversations.
pub fn exploits(v: &Value, now: i64) -> Value {
    let jour = jour_local(now);
    let mut projets = Map::new();
    if let Some(registre) = v["registreValidations"].as_object() {
        for r in registre.values() {
            let (Some(projet), Some(valide), Some(date)) = (r["projet"].as_str(), r["valide"].as_bool(), r["date"].as_str()) else { continue };
            let prime = prime_resultat(r);
            let p = projets.entry(projet).or_insert_with(|| json!({"valides":0, "aujourdhui":0, "coffres":0, "points":0, "degats":0}));
            p["coffres"] = (p["coffres"].n() + prime).into();
            if valide {
                p["valides"] = (p["valides"].n() + 1).into();
                p["points"] = (p["points"].n() + prime).into();
                p["degats"] = (p["degats"].n() + prime * force_resultat(r)).into();
                if date == jour { p["aujourdhui"] = (p["aujourdhui"].n() + 1).into(); }
            }
        }
    }
    Value::Object(projets)
}

/// Seule une fin ou une demande de relecture peut être validée après essai.
pub fn rendu(q: &Value) -> bool {
    q["type"] == "fini" && !["enCours", "autrui", "accord", "verification", "panne", "geste"].iter().any(|k| q[*k].vrai())
}
/// Ce qu'il a dit en rendant la main ; `panne` et `attente` ne sont écrits que s'il y en a une.
fn dite(e: &Extrait, t: i64) -> Value {
    let mut v = json!({ "type": if e.question { "question" } else { "fini" }, "t": t, "texte": e.texte });
    if e.panne { v["panne"] = true.into(); }
    if e.fini { v["finiDeclare"] = true.into(); }
    if let Some(a) = &e.attente { v["attente"] = a.as_str().into(); }
    if let Some(r) = e.relecture { v["relecture"] = r.into(); }
    if let Some(r) = &e.relaye { v["relaye"] = json!({ "phrase": r.phrase, "liens": r.liens, "demande": r.demande }); }
    v
}
/// Une tâche qui t'attend dit où elle en est. `milieu` : il s'est arrêté en plein tour. Sinon, sa dernière étape est finie : l'app ne la coche qu'après lui.
fn avec_etapes(mut q: Value, plan: &Value, milieu: bool) -> Value {
    if q["type"] == "question" && plan["etapes"].l().iter().any(|e| e["etat"] == "reste" || milieu && e["etat"] == "cours") { q["avancement"] = plan.clone(); }
    if q["type"] == "fini" && let Some(etapes) = plan["etapes"].as_array() {
        let titres: HashSet<_> = etapes.iter().filter(|e| e["etat"] == "fait")
            .map(|e| js::serrer(e["titre"].s()).to_lowercase()).filter(|s| !s.is_empty()).collect();
        q["etapesFaites"] = titres.len().into();
    }
    q
}
/// `v` : { file : notes à lancer, absence, quota : celui de Codex, quotaClaude, choix : projet -> équipe, ia : celles choisies ou écartées, accueilVu, versionVue : celle dont tu connais les nouveautés,
/// debut, notif, gestes : id -> { t, geste }, gardees : id -> tâche, actifs : agents vus au travail, relais : id -> { t, equipe, dossier, direct, resume }, messages : id -> { t, texte, rate }, à envoyer quand il aura fini, faites : id -> tâche finie, sept jours, jeu : la partie du mode Jeu, villages : projet -> { stock, niveaux, pris }, fenetre : la place de la fenêtre d'un agent }. trouves : dossier -> { t, claude }, les projets nés dans une conversation ouverte ailleurs. Les projets ajoutés à la main sont dans `lieux`.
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
        let mut themes = json!({ "fun": "geek", "serieux": "dark", "jeu": "jeu" }); // le dernier thème de chaque mode
        for t in [j["themes"]["fun"].s(), j["themes"]["serieux"].s(), j["themes"]["jeu"].s(), lire_theme(j["theme"].s())] { if THEMES.contains(&t) { themes[mode_de(t)] = t.into(); } }
        let ou = |v: &Value| if v.vrai() { v.clone() } else { Value::Null };
        let debut = j["debut"].as_f64().or_else(|| j["debut"].s().parse().ok()).unwrap_or(0.) as i64;
        let (mut messages, mut relais) = (objet(&j["messages"]), objet(&j["relais"]));
        if let Some(r) = relais.as_object_mut() { r.retain(|_, r| r["direct"].vrai() || r["resume"].vrai()); } // jusqu'à la 1.5.0, une demande à coller attendait aussi ici
        if let Some(m) = messages.as_object_mut() { m.retain(|id, _| !id.starts_with("claude:")); } // jusqu'à la 1.4.0, on écrivait aussi à Claude d'ici
        let v = json!({
            "file": j["file"].l().iter().filter(|n| n["id"].vrai() && n["texte"].is_string()).collect::<Vec<_>>(), "absence": ou(&j["absence"]), "quota": ou(&j["quota"]), "quotaClaude": ou(&j["quotaClaude"]),
            "choix": objet(&j["choix"]), "dernierProjet": j["dernierProjet"].texte(), "ia": objet(&j["ia"]), "ajoutes": [], "departs": [], "trouves": objet(&j["trouves"]),
            "accueilVu": !ecrit.is_empty() && j["accueilVu"] != false, "versionVue": if motif!(r"^\d+\.\d+\.\d+$").test(j["versionVue"].s()) { j["versionVue"].s() } else { version }, "debut": if debut != 0 { debut } else { now - 24 * 60 * MIN },
            "notif": j["notif"] != false, "panneau": j["panneau"] != false, "theme": lire_theme(j["theme"].s()), "themes": themes, "son": if SONS.contains(&j["son"].s()) { j["son"].s() } else { "windows" }, "nomSon": j["nomSon"].s(), "bandeau": if BANDEAUX.contains(&j["bandeau"].s()) { j["bandeau"].s() } else { BANDEAUX[0] },
            "vitesseBandeau": if VITESSES_BANDEAU.contains(&j["vitesseBandeau"].s()) { j["vitesseBandeau"].s() } else { VITESSES_BANDEAU[0] },
            "chat": if CHATS.contains(&j["chat"].s()) { j["chat"].s() } else { CHATS[0] },
            "gestes": objet(&j["gestes"]), "gardees": objet(&j["gardees"]), "actifs": objet(&j["actifs"]), "relais": relais, "messages": messages, "faites": objet(&j["faites"]), "jeu": lire_jeu(&j["jeu"]), "fenetre": lire_fenetre(&j["fenetre"]),
            "criteres": objet(&j["criteres"]), "validations": objet(&j["validations"]), "reprises": objet(&j["reprises"]), "villages": lire_villages(&j["villages"]), // criteres : retirés de la fiche, on garde ceux déjà écrits
            "registreValidations": lire_registre(&j),
            "echeanceVersion": objet(&j["echeanceVersion"]),
        });
        Suivi { v, departs: j["departs"].l().iter().filter_map(depart::Depart::lire).filter(|d| d.equipe == "codex").map(|d| depart::Lien::new(d.into())).collect(), ecrit }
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
    /// La première validation fixe le projet, le jour et la prime. Une annulation (sans accord)
    /// ne change que le statut de ce rendu, sans toucher aux autres réponses de l'agent.
    pub fn noter_exploit(&mut self, id: &str, t: i64, accord: Option<(&str, i64)>, now: i64) {
        let cle = format!("{id}|{t}");
        let force = accord.map_or(1, |(nom, _)| force_de(&self.v["jeu"], nom));
        let registre = self.table("registreValidations");
        if let Some(r) = registre.get_mut(&cle) {
            if r.is_object() { r["valide"] = accord.is_some().into(); }
        } else if let Some((nom, prime)) = accord {
            let nom = if nom.is_empty() { HORS } else { nom };
            registre.insert(cle, json!({"projet":nom, "date":jour_local(now), "valide":true, "prime":prime, "force":force}));
        }
    }
    /// La page envoie seulement les villages qui changent. Refuser tout le geste si une entrée serait perdue.
    pub fn garder_villages(&mut self, valeur: &Value) -> bool {
        let Some(projets) = valeur.as_object() else { return false };
        let recus = lire_villages(valeur);
        if recus.len() != projets.len() { return false; }
        let villages = self.table("villages");
        let nouveaux = recus.keys().filter(|k| !villages.contains_key(*k)).count();
        if villages.len() + nouveaux > MAX_VILLAGES { return false; }
        villages.extend(recus);
        true
    }
    pub fn retirer(&mut self, table: &str, id: &str) -> bool { self.table(table).shift_remove(id).is_some() }
    pub fn geste(&mut self, id: &str, t: i64, geste: &str, a: Option<i64>) {
        let mut g = json!({ "t": t, "geste": geste });
        if let Some(a) = a { g["a"] = a.into(); }
        self.table("gestes").insert(id.into(), g);
    }
    /// Traité par l'utilisateur : un relais commencé le retient jusqu'à la reprise ou l'annulation.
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
    /// Une lecture impossible ne dit rien de l'état de la conversation.
    fn archivee(&mut self, id: &str, lien: &str) -> Option<bool> {
        if let Some(n) = id.strip_prefix("codex:") {
            if let Some(a) = self.vu_codex.archives.get(n) { return Some(*a); }
            // Une tâche lancée ici peut échouer avant même d'avoir une conversation chez Codex.
            let a = {
                let mut q = self.ouvrir_codex().ok()??.prepare_cached("SELECT archived FROM threads WHERE id=?").ok()?;
                match q.query_row([n], |l| l.get::<_, bool>(0)) {
                    Ok(a) => a,
                    Err(rusqlite::Error::QueryReturnedNoRows) if lien.strip_prefix("codex://threads/") == Some(n) => true,
                    _ => return None,
                }
            };
            self.vu_codex.archives.insert(n.into(), a);
            return Some(a);
        }
        if id.starts_with("claude:") { self.boites.archivee(lien.strip_prefix("claude://claude.ai/epitaxy/")?) } else { None }
    }
    /// Une conversation rangée quitte le bureau sans marquer la tâche « Fait ». Elle peut être désarchivée.
    /// Il faut regarder un fichier par conversation : toutes les trois secondes, le rythme de la page.
    fn ranger_archivees(&mut self, presents: &HashSet<String>, now: i64) {
        if (0..2900).contains(&(now - self.archives_vues)) { return; }
        self.archives_vues = now;
        let absentes: Vec<(String, String)> = self.suivi(now).table("gardees").iter().filter(|(id, _)| !presents.contains(*id)).map(|(id, q)| (id.clone(), q["lien"].texte())).collect();
        for (id, lien) in absentes {
            let s = self.s();
            if s.v["relais"][&id].vrai() || s.v["messages"][&id].vrai() || s.depart(&id).is_some_and(|l| tenir(l).texte.is_some()) { continue; }
            let Some(rangee) = self.archivee(&id, &lien) else { continue };
            if let Some(q) = self.s().table("gardees").get_mut(&id).and_then(Value::as_object_mut) {
                if rangee { q.insert("rangee".into(), true.into()); } else { q.shift_remove("rangee"); }
            }
        }
    }
    /// Une session au travail qui disparaît, app fermée, plantage ou PC redémarré, ne dira plus rien : son journal montre si elle avait fini.
    fn chercher_disparus(&mut self, presents: &HashSet<String>, now: i64) {
        let actifs = self.suivi(now).table("actifs").clone();
        self.disparus.retain(|id, _| !presents.contains(id) && actifs.contains_key(id));
        for (id, a) in actifs {
            if presents.contains(&id) { continue; }
            if self.archivee(&id, a["lien"].s()) == Some(true) { self.s().retirer("actifs", &id); continue; } // l'archivage ferme la conversation avant la fin du tour : ce n'est pas une coupure
            if now - *self.disparus.entry(id.clone()).or_insert(now) < DISPARU { continue; }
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
            let base = || {
                let q = json!({ "id": a.id, "nom": a.nom, "projet": a.projet, "equipe": a.equipe, "lien": a.lien });
                if crate::lieux::jetable(&a.dossier) { avec(q, json!({ "essai": true })) } else { q }
            };
            let q = if a.etat == "attend" { Some(avec(base(), json!({ "type": "question", "t": if a.depuis != 0 { a.depuis } else { now }, "texte": a.carte.as_ref().map_or(a.action.clone(), |c| court(c, 220)) }))) }
                else if a.etat != "pause" || chefs.contains(a.id.as_str()) && a.coupe.is_some() { None }
                else if let Some(c) = &a.coupe { frais(c.t).then(|| avec(base(), json!({ "type": "question", "panne": true, "coupe": true, "t": c.t, "texte": c.texte }))) }
                else {
                    // La limite de lecture des journaux ne doit pas effacer une fin déjà suivie.
                    let gardee = &s.v["gardees"][&a.id];
                    a.dit.as_ref().filter(|d| frais(d.t) || gardee["type"] == "fini" && gardee["t"].n() == d.t)
                        .map(|d| { let e = extrait(&d.texte, d.panne, a.carte.as_deref()); avec(base(), dite(&e, d.t)) })
                        .filter(|q| q["type"] == "question" || !chefs.contains(a.id.as_str())) // rien n'est fini tant que ses sous-agents travaillent, mais sa question n'attend pas
                };
            match a.journal.as_ref().filter(|_| a.etat == "travail") {
                Some(j) => { let x = json!({ "nom": a.nom, "projet": a.projet, "equipe": a.equipe, "lien": a.lien, "journal": j, "lance": a.lance }); s.table("actifs").insert(a.id.clone(), x); }
                None => { s.retirer("actifs", &a.id); }
            }
            match q { Some(q) => s.garder(&a.id, avec_etapes(q, &a.plan, a.etat == "attend" || a.coupe.is_some())), None => { s.retirer("gardees", &a.id); if a.etat == "travail" { s.retirer("gestes", &a.id); s.retirer("faites", &a.id); } } }
        }
        self.chercher_disparus(&presents, now);
        self.ranger_archivees(&presents, now);
        self.retenir_faites(now);
        let gardees: Vec<(String, i64, bool)> = self.suivi(now).table("gardees").iter().map(|(id, q)| (id.clone(), q["t"].n(), q["type"] == "fini")).collect();
        for (id, t, fini) in gardees {
            let s = self.s();
            let g = &s.v["gestes"][&id];
            // Un geste sur le message précédent ne classe pas la nouvelle réponse.
            let geste = if g["t"].n() >= t { g["geste"].s() } else { "" };
            let expire = now - t > OUBLI && (!fini || !geste.is_empty() || s.v["gardees"][&id]["rangee"].vrai());
            if expire || !presents.contains(&id) && (geste == "vu" || self.importe(&id)) { self.s().retirer("gardees", &id); }
        }
        let s = self.s();
        for m in ["gestes", "relais", "messages"] { s.table(m).retain(|_, g| now - g["t"].n() <= OUBLI); }
        s.ecrire();
        s.v["gardees"].as_object().into_iter().flat_map(|m| m.values()).filter_map(|q| {
            if q["rangee"].vrai() { return None; }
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
                let mut f = json!({ "id": id, "nom": q["nom"], "projet": q["projet"], "equipe": q["equipe"], "lien": q["lien"], "t": q["t"], "texte": q["texte"] });
                if q["essai"].vrai() { f["essai"] = true.into(); }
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
                a.provisoire = !l.connu && !l.reponse;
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
                l.mot = Some(l.echec.clone().unwrap_or_else(|| if l.reponse || l.direct { COUPE.into() } else { depart::panne(&l) }));
                self.suivi(now).retirer("actifs", &l.id);
                if i.is_none() && l.etat == "fini" { self.conclure(&mut l, now); }
                let _ = std::fs::remove_file(&l.sortie); // sinon, effacé plus tard
            }
            if let Some(a) = i.map(|i| &mut agents[i]).filter(|a| a.debut <= l.fin && (a.etat != "pause" || a.dit.is_none() || l.echec.is_some())) { // son journal ne dit pas qu'il s'est arrêté ; repris dans l'app, il a un nouveau début
                a.mettre("pause", "pause", "En pause");
                (a.depuis, a.dit, a.stoppe, a.coupe) = (l.fin, None, l.etat == "arrete", (l.etat != "arrete").then(|| Coupe { t: l.fin, texte: l.mot.clone().unwrap_or_default(), muet: false }));
            }
        }
    }
    fn conclure(&mut self, l: &mut depart::Depart, now: i64) {
        let n = l.id.split_once(':').map_or("", |x| x.1).to_string();
        let _ = self.ouvrir_codex();
        let journal = self.fil_codex(&n, ["rollout_path"]).map(|[j]| j).filter(|j| !j.is_empty()); // base occupée : sa sortie suffira
        let fin: Option<Fin> = journal.as_ref().and_then(|j| self.journaux.fin(&l.equipe, j));
        if (l.reponse || l.direct) && l.texte.is_some() && l.echec.is_none() {
            if fin.as_ref().is_some_and(|f| f.demande > l.t - 2000) { l.texte = None; } else { l.echec = Some(format!("{} : Open Space s'est fermé trop tôt.", if l.reponse { "Ta réponse n'est pas partie" } else { "L'agent n'a pas démarré" })); }
        }
        let coupe = fin.as_ref().is_some_and(|f| f.arretee != 0);
        let dit = fin.as_ref().filter(|_| !coupe).and_then(|f| f.dit.as_ref().map(|d| (if f.fin != 0 { f.fin } else { d.t }, extrait(&d.texte, d.panne, f.carte.as_deref()))));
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
    // « relais » ouvre tout de suite la suite. « relaisDirect », pour un Codex qu'on peut joindre d'ici, lui demande d'abord un résumé : ce relais est gardé jusqu'à la reprise, même si l'app est relancée.
    // On ne le propose qu'à l'arrêt : en plein travail, le résumé serait faux et deux agents toucheraient les mêmes fichiers.
    pub fn etape_relais(&mut self, id: &str, contexte: Option<&Value>) -> Option<&'static str> {
        let r = &self.s().v["relais"][id];
        if r.vrai() { return Some(if r["resume"].vrai() { "pret" } else { "envoye" }); }
        let (niveau, connu) = (contexte?["niveau"].n(), self.connus.get(id)?);
        if niveau == 0 { None } else if connu.arrete { Some("relais") } else if niveau == 2 { Some("attendre") } else { None }
    }
    pub fn lire_resumes(&mut self, agents: &[Agent]) {
        let s = self.s();
        let mut change = false;
        for (id, r) in s.table("relais").iter_mut() {
            let Some(d) = agents.iter().find(|a| a.id == *id && a.etat == "pause").and_then(|a| a.dit.as_ref()).filter(|d| d.t > r["t"].n()) else { continue };
            if let Some(t) = travail::resume_de(socle::statut::sans_marque(&d.texte)).filter(|t| r["resume"] != t.as_str()) { r["resume"] = t.into(); change = true; }
        }
        if change { s.ecrire(); }
    }
    pub fn ouvrir_lien(&mut self, l: &str) { if *APP { dire(&format!("OUVRIR {l}")) } else { self.a_ouvrir = l.into() } }
    /// Le premier message de la suite, d'après le journal de l'ancienne conversation.
    fn passation(&mut self, id: &str, equipe: &str) -> Option<String> {
        let n = id.split_once(':')?.1;
        let journal = if equipe == "codex" { let _ = self.ouvrir_codex(); self.fil_codex(n, ["rollout_path"]).map(|[j]| j).filter(|j| !j.is_empty()) } else { self.journal_claude(n) }?;
        let dit = self.journaux.fin(equipe, &journal).and_then(|f| f.dit).map_or(String::new(), |d| socle::statut::sans_marque(&d.texte).into());
        let nom = self.dernier.agents.iter().find(|a| a.id == id).map_or(String::new(), |a| a.nom.clone());
        Some(travail::passation(&nom, &journal, &dit))
    }
    pub fn relayer(&mut self, id: &str, geste: &str, valeur: &Value, now: i64) -> bool {
        let connu = self.connus.get(id).filter(|c| c.arrete).map(|c| (c.equipe.clone(), c.dossier.clone()));
        let neuf = |equipe: &str, dossier: &str, texte: &str| travail::lien_neuf(travail::Neuf { equipe, dossier, texte, numero: "" });
        let lien = match geste {
            "relais" | "relaisDirect" => {
                let Some((equipe, dossier)) = connu else { return false };
                if self.s().v["relais"][id].vrai() { return false; }
                if geste == "relais" {
                    let Some(texte) = self.passation(id, &equipe) else { return false };
                    Some(neuf(&equipe, &dossier, &texte))
                } else {
                    if self.mode_du_fil(id) != Some("direct") || self.s().v["messages"][id].vrai() || !self.repondre(id, valeur) { return false; }
                    self.s().table("relais").insert(id.into(), json!({ "t": now, "equipe": equipe, "dossier": dossier, "direct": true }));
                    None
                }
            }
            _ => {
                if geste == "neuve" && !self.s().v["relais"][id]["resume"].vrai() { return false; }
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
    fn iris_et_nacre_restent_en_mode_serieux_au_demarrage() {
        for t in ["iris", "nacre"] {
            assert_eq!(lire_theme(t), t);
            assert_eq!(mode_de(t), "serieux");
            assert_eq!(habit(t), format!(r#"data-theme="serieux" data-ton="{t}""#));
        }
    }
    #[test]
    fn place_de_la_fenetre() {
        for v in [json!({"cote":"droite","x":396,"y":16}), json!({"cote":"gauche","x":-120,"y":0})] { assert_eq!(lire_fenetre(&v), v); }
        for v in [Value::Null, json!("droite"), json!({"cote":"haut","x":1,"y":1}), json!({"cote":"gauche","x":1}), json!({"cote":"gauche","x":1.5,"y":1}), json!({"cote":"gauche","x":1,"y":i64::MIN + 1})] { assert_eq!(lire_fenetre(&v), Value::Null); }
    }
    #[test]
    fn partie_d_avant_l_atelier_et_equipements_impossibles() {
        assert_eq!(lire_jeu(&json!({"pierres":{"A":4},"pris":{"x":2}})), json!({"pierres":{"A":4},"pris":{"x":2},"atelier":{}}));
        let bon = json!({"acquis":[3,1,2],"porte":[2,1,2]});
        let recu = json!({"atelier":{"A":bon,"trop":{"acquis":[4,1,1],"porte":[1,1,1]},"triche":{"acquis":[1,1,1],"porte":[2,1,1]},"court":{"acquis":[1,1],"porte":[1,1]},"":bon,"__proto__":bon,"rien":null}});
        assert_eq!(lire_jeu(&recu)["atelier"], json!({"A":bon}));
        for s in SAISONS { assert_eq!(lire_jeu(&json!({"saison":s}))["saison"], s); }
        for s in [json!("ete"), json!(""), json!(2), Value::Null] { assert!(lire_jeu(&json!({"saison":s})).get("saison").is_none(), "une saison inconnue rend la forêt"); }
    }
    #[test]
    fn exploits_du_jour_local_et_prime_figee() {
        let mut s = Suivi { v: json!({}), departs: vec![], ecrit: String::new() };
        let hier = js::date("2026-03-15T23:59:59");
        let ce_jour = js::date("2026-03-16T00:00:01");
        s.noter_exploit("codex:a", 1, Some(("A", 2)), hier);
        assert_eq!(exploits(&s.v, hier)["A"], json!({"valides":1,"aujourdhui":1,"coffres":2,"points":2,"degats":2}));
        s.noter_exploit("codex:a", 1, Some(("B", 3)), ce_jour);
        assert_eq!(exploits(&s.v, ce_jour), json!({"A":{"valides":1,"aujourdhui":0,"coffres":2,"points":2,"degats":2}}));
        s.noter_exploit("codex:a", 1, None, ce_jour);
        assert_eq!(exploits(&s.v, ce_jour)["A"], json!({"valides":0,"aujourdhui":0,"coffres":2,"points":0,"degats":0}));
        s.noter_exploit("codex:a", 1, Some(("A", 1)), ce_jour);
        s.noter_exploit("codex:a", 2, Some(("A", 3)), ce_jour);
        assert_eq!(exploits(&s.v, ce_jour)["A"], json!({"valides":2,"aujourdhui":1,"coffres":5,"points":5,"degats":5}));
    }
    #[test]
    fn force_figee_a_la_validation() {
        let mut s = Suivi { v: json!({"jeu":{"atelier":{"A":{"acquis":[3,2,1],"porte":[1,1,1]}}}}), departs: vec![], ecrit: String::new() };
        s.noter_exploit("codex:a", 1, Some(("A", 3)), 0); // force 4 : ce qui est acheté compte, même sans le porter
        s.noter_exploit("codex:b", 1, Some(("B", 2)), 0);
        assert_eq!((exploits(&s.v, 0)["A"]["degats"].n(), exploits(&s.v, 0)["B"]["degats"].n()), (12, 2));
        s.v["jeu"]["atelier"]["A"]["acquis"] = json!([3,3,3]);
        s.noter_exploit("codex:a", 1, None, 0);
        assert_eq!(exploits(&s.v, 0)["A"]["degats"], 0);
        s.noter_exploit("codex:a", 1, Some(("A", 3)), 0);
        assert_eq!(exploits(&s.v, 0)["A"]["degats"], 12, "un achat ne change pas les coups déjà donnés");
        s.noter_exploit("codex:c", 1, Some(("A", 1)), 0);
        assert_eq!(exploits(&s.v, 0)["A"]["degats"], 19);
        for force in [Value::Null, json!(0), json!(8), json!("3")] { assert_eq!(force_resultat(&json!({"force":force})), 1); }
    }
    #[test]
    fn anciennes_primes_et_primes_invalides() {
        let mut r = json!({"projet":"A","date":"2001-01-01","valide":true});
        assert_eq!(prime_resultat(&r), 1);
        for prime in [Value::Null, json!(0), json!(-1), json!(4), json!(2.5), json!("3"), json!(true)] {
            r["prime"] = prime;
            assert_eq!(prime_resultat(&r), 1);
        }
    }
    #[test]
    fn etapes_finies_distinctes_sans_changer_avancement() {
        let plan = json!({"etapes":[
            {"etat":"fait","titre":"  Écrire  le code "}, {"etat":"fait","titre":"ÉCRIRE le\tcode"},
            {"etat":"fait","titre":" "}, {"etat":"fait"}, {"etat":"fait","titre":"Tester"},
            {"etat":"cours","titre":"Relire"}, {"etat":"reste","titre":"Publier"}
        ]});
        assert_eq!(avec_etapes(json!({"type":"fini"}), &plan, false), json!({"type":"fini","etapesFaites":2}));
        assert_eq!(avec_etapes(json!({"type":"fini"}), &Value::Null, false), json!({"type":"fini"}));
        assert_eq!(avec_etapes(json!({"type":"question"}), &plan, false), json!({"type":"question","avancement":plan}));
    }
    #[test]
    fn villages_limites_et_refus_sans_perte() {
        let mut s = Suivi { v: json!({ "villages": {} }), departs: vec![], ecrit: String::new() };
        let mut p = json!({ "stock": {"bois":0,"fer":4,"savoir":1,"vivres":5,"influence":0}, "niveaux": {"chateau":2,"auberge":1,"ateliers":0}, "pris": {} });
        for i in 0..499 { p["pris"][i.to_string()] = i.into(); }
        p["pris"]["é".repeat(240)] = 0.into();
        assert!(s.garder_villages(&json!({"Village":p})));
        let avant = s.v.clone();
        p["pris"]["de trop"] = 1.into();
        assert!(!s.garder_villages(&json!({"Village":p})));
        p["pris"] = json!({});
        for cle in ["__proto__", "constructor", "prototype", ""] {
            assert!(!s.garder_villages(&json!({(cle): p})));
            let mut invalide = p.clone();
            invalide["pris"][cle] = 0.into();
            assert!(!s.garder_villages(&json!({"Village":invalide})));
        }
        for (table, cle, n) in [("stock","bois",json!(-1)), ("stock","fer",json!(0.5)), ("niveaux","chateau",json!(3)), ("pris","agent",json!("1")), ("pris",&"é".repeat(241),json!(1))] {
            let mut invalide = p.clone();
            invalide[table][cle] = n;
            assert!(!s.garder_villages(&json!({"Village":p, "Autre":invalide})));
            assert_eq!(lire_villages(&json!({"Village":p, "Autre":invalide})).len(), 1);
        }
        assert_eq!(s.v, avant);
        let mut autres = json!({});
        for i in 1..100 { autres[i.to_string()] = p.clone(); }
        assert!(s.garder_villages(&autres));
        assert!(!s.garder_villages(&json!({"Village":p, "Autre":p})));
        assert_eq!(s.v["villages"]["Village"], avant["villages"]["Village"]);
        assert!(s.garder_villages(&json!({"Village":p})));
    }
    #[test]
    fn un_agent_qui_se_ferme_pendant_un_releve_laisse_sa_tache() {
        let mut p = std::process::Command::new("cmd").args(["/c", "exit"]).spawn().unwrap();
        p.wait().unwrap(); // gardé jusqu'au bout : son numéro ne passe à personne
        let (id, now) = ("codex:essai-ferme-pendant-un-releve", js::maintenant());
        let l: depart::Lien = depart::Lien::new(depart::Depart { id: id.into(), t: now - 5000, pid: p.id(), nom: "Essai".into(), equipe: "codex".into(), etat: "fini".into(), connu: true, direct: true, ..Default::default() }.into());
        let mut m = moteur();
        let avant = m.suivi.replace(Suivi { v: json!({ "gardees": {}, "actifs": {}, "gestes": {} }), departs: vec![l], ecrit: String::new() });
        let mut agents = vec![Agent { id: id.into(), pid: Some(p.id()), equipe: "codex".into(), etat: "travail", ..Default::default() }, Agent { id: "aide".into(), chef: Some(id.into()), ..Default::default() }];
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
