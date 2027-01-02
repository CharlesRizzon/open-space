//! La page et ses demandes. Seule cette machine peut les lire, y compris face à un site qui se ferait passer pour localhost.
use crate::gestes::numero_antigravity;
use crate::lieux::{HORS, jetable, projet, racine};
use crate::moteur::*;
use crate::reglages::*;
use crate::suivi::{NUANCES, THEMES, avec, habit};
use crate::{chercheur, fiches, maj};
use archives::{git, memoire, semaine};
use machine::{conso, quota};
use serde_json::{Value, json};
use socle::js::{self, Lire};
use socle::{antigravity, motif};
use std::io::Read;
use tiny_http::{Header, Method, Request, Response, StatusCode};

const JSON: &str = "application/json; charset=utf-8";
fn entete(nom: &str, valeur: &str) -> Header { Header::from_bytes(nom, valeur).unwrap_or_else(|_| Header::from_bytes("X-Content-Type-Options", "nosniff").unwrap()) }
fn entetes() -> Vec<Header> { vec![entete("Cache-Control", "no-store"), entete("X-Content-Type-Options", "nosniff"), entete("X-Frame-Options", "SAMEORIGIN"), entete("Cross-Origin-Resource-Policy", "same-origin"), entete("Referrer-Policy", "no-referrer")] }
/// Ce que la page a le droit de charger : ses fichiers et ses images, rien d'ailleurs. Un texte d'agent qui deviendrait du code ne partirait pas.
fn regles(nonce: &str) -> String { format!("default-src 'none'; script-src 'self' 'nonce-{nonce}'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'") }
/// La clé de l'app est dans un cookie que la page ne voit pas.
fn a_la_cle(cookies: &str, cle: &str) -> bool { cookies.split(';').any(|c| c.trim().strip_prefix("cle=") == Some(cle)) }
fn lire_entete(q: &Request, nom: &'static str) -> String { q.headers().iter().find(|h| h.field.equiv(nom)).map_or(String::new(), |h| h.value.as_str().into()) }
fn rendre(q: Request, statut: u16, sorte: &str, corps: impl Into<Vec<u8>>) { rendre_avec(q, statut, sorte, corps, vec![]) }
fn rendre_avec(q: Request, statut: u16, sorte: &str, corps: impl Into<Vec<u8>>, en_plus: Vec<Header>) {
    let corps = corps.into();
    let mut h = entetes();
    h.extend(en_plus);
    if !sorte.is_empty() { h.push(entete("Content-Type", sorte)); }
    let n = corps.len();
    let _ = q.respond(Response::new(StatusCode(statut), h, std::io::Cursor::new(corps), Some(n), None).with_chunked_threshold(usize::MAX)); // la page a pu se fermer entre-temps
}
fn rendre_json(q: Request, v: &Value) { rendre(q, 200, JSON, v.to_string()) }
/// Rien à montrer : 404, avec `null`.
fn rendre_ou_rien(q: Request, v: &Value) { rendre(q, if v.is_null() { 404 } else { 200 }, JSON, v.to_string()) }
/// Un réglage de l'adresse : `?id=…`
fn parametre(url: &str, nom: &str) -> Option<String> {
    let brut = url.split_once('?')?.1.split('&').map(|p| p.split_once('=').unwrap_or((p, ""))).find(|p| p.0 == nom)?.1.replace('+', " ");
    js::decoder_uri(&brut).or(Some(brut))
}
fn corps(q: &mut Request, max: usize) -> Option<Vec<u8>> {
    let mut b = vec![];
    q.as_reader().take(max as u64 + 1).read_to_end(&mut b).ok()?;
    (b.len() <= max).then_some(b)
}

pub fn repondre(mut q: Request) {
    let hote = lire_entete(&q, "Host");
    if !motif!(r"^(localhost|127\.0\.0\.1)(:\d+)?$").test(&hote) { return rendre(q, 403, "", ""); }
    let entier = q.url().to_string();
    let url = entier.split('?').next().unwrap_or("").to_string();
    if url.starts_with("/api/") {
        if matches!(lire_entete(&q, "Sec-Fetch-Site").as_str(), "cross-site" | "same-site") { return rendre(q, 403, "", ""); } // un autre site, même servi par ce PC
        if CLE.as_ref().is_some_and(|c| !a_la_cle(&lire_entete(&q, "Cookie"), c)) { return rendre(q, 403, "", ""); }
    }
    let (id, post) = (parametre(&entier, "id").unwrap_or_default(), *q.method() == Method::Post);
    let chez_nous = lire_entete(&q, "Origin") == format!("http://{hote}"); // agir : seulement depuis notre page
    match url.as_str() {
        "/api/equipes" => rendre_json(q, &crate::equipes::recentes()),
        "/api/agents" => {
            if !entier.contains("?cache") { mesurer(); }
            let r = moteur().relever();
            rendre(q, 200, JSON, r)
        }
        "/api/projets" => {
            let mut r = moteur().projets_json();
            // Attendre l’index hors du verrou du bureau. Les dossiers restent utilisables même en cas de panne.
            if let Ok(mut h) = chercheur().historique() {
                let activite = activite_projets(&mut h.conversations);
                for p in r["projets"].as_array_mut().into_iter().flatten() {
                    if let Some(&(nombre, t)) = activite.get(p["nom"].s()) {
                        p["nombre"] = nombre.into();
                        p["t"] = t.into();
                    }
                }
            }
            rendre_json(q, &r)
        }
        "/api/suivi-projets" => {
            let r = crate::publications::suivi(*SUIVI, parametre(&entier, "actualiser").as_deref() == Some("1"));
            rendre_json(q, &r)
        }
        "/api/historique-git" => {
            let nom = parametre(&entier, "projet").unwrap_or_default();
            let dossier = moteur().dossier_de(&nom);
            let r = dossier.map_or_else(|| json!([]), |d| git::historique_git(&d));
            rendre_json(q, &r)
        }
        "/api/conversations-projet" => {
            let nom = parametre(&entier, "projet").unwrap_or_default();
            let page = parametre(&entier, "page").and_then(|s| s.parse().ok()).unwrap_or(0);
            match conversations_projet(&nom, page) {
                Ok(r) => rendre_json(q, &r),
                Err(_) => rendre(q, 500, JSON, "null"),
            }
        }
        "/api/base" => { let d = moteur().dossier_de(&parametre(&entier, "projet").unwrap_or_default()); rendre_json(q, &d.and_then(|d| git::retard(&d)).unwrap_or_default()) }
        "/api/faites" => { let r = moteur().faites_json(); rendre_json(q, &r) }
        "/api/recherche" => { let r = chercher(&parametre(&entier, "q").unwrap_or_default()); rendre_json(q, &r) }
        "/api/memoires" => {
            let (claude, codex) = (chaine(&CLAUDE), chaine(&CODEX));
            moteur().s(); // les projets ajoutés à la main sont lus avec les réglages
            let r = memoire::memoires(&memoire::Sources { claude: &claude, codex: &codex, projet: &projet, racine: &racine, colorer: &|l| moteur().colorer(l.iter().map(|p| p.as_str()), js::maintenant()) });
            rendre_ou_rien(q, &r)
        }
        "/api/memoire" => rendre_ou_rien(q, &memoire::fiche(&id).unwrap_or_default()),
        "/api/memoire-cherche" => rendre_json(q, &json!(memoire::chercher(&parametre(&entier, "q").unwrap_or_default()))),
        "/api/medias" => rendre_json(q, &fiches::medias_de(&id)),
        "/api/media" => {
            let plage = lire_entete(&q, "Range");
            let e = fiche::medias::servir(&parametre(&entier, "cle").unwrap_or_default(), Some(plage.as_str()).filter(|p| !p.is_empty()));
            let mut h: Vec<Header> = entetes().into_iter().filter(|h| !e.entetes.iter().any(|x| h.field.as_str().as_str().eq_ignore_ascii_case(x.0))).collect();
            h.extend(e.entetes.iter().map(|(n, v)| entete(n, v)));
            let f: Box<dyn Read + Send> = match e.fichier { Some(f) => Box::new(f.take(e.longueur)), None => Box::new(std::io::empty()) };
            let _ = q.respond(Response::new(StatusCode(e.statut), h, f, Some(e.longueur as usize), None).with_chunked_threshold(usize::MAX));
        }
        "/api/bilan" => rendre_json(q, &fiches::bilan_de(&id)),
        "/api/changements" => rendre_json(q, &fiches::changements_de(&id)),
        "/api/semaine" => {
            let d = parametre(&entier, "decalage").and_then(|d| js::net(&d).parse::<f64>().ok()).filter(|d| d.is_finite()).unwrap_or(0.) as i64;
            match semaine_de(d.clamp(-520, 0)) { Ok(r) => rendre_json(q, &r), Err(e) => { eprintln!("{url} {e}"); rendre(q, 500, "", "") } }
        }
        "/api/fil-delegue" => {
            let parent = parametre(&entier, "parent").unwrap_or_default();
            rendre_ou_rien(q, &crate::equipes::fil_delegue(&id, &parent))
        }
        "/api/fil" => rendre_ou_rien(q, &fiches::fil_de(&id)),
        "/api/nouveautes" if post => {
            if !chez_nous || !*APP || !lire_entete(&q, "Content-Type").starts_with("application/json") { return rendre(q, 403, JSON, "null"); }
            // Attendre hors du verrou du moteur : le tableau reste utilisable pendant le téléchargement.
            maj().verifier(false).attendre();
            let mut r = maj().notes();
            let etat = maj().etat();
            if maj().confirmee().as_deref() != r["neuve"]["version"].as_str() || !etat["erreur"].s().is_empty() {
                r["neuve"] = Value::Null;
                r["erreur"] = json!("La dernière version n’a pas pu être vérifiée.");
            } else if etat["etat"] == "echec" {
                r["erreur"] = json!("L’installation a échoué. Utilise « Réessayer » dans Réglages, puis Aide.");
            }
            rendre_json(q, &r)
        }
        "/api/nouveautes" => rendre_json(q, &maj().notes()),
        "/api/versions" if post => {
            if !chez_nous || !lire_entete(&q, "Content-Type").starts_with("application/json") || CLE.is_none() || *ESSAI {
                return rendre(q, 403, JSON, "null");
            }
            let Some(b) = corps(&mut q, 80_000) else { return rendre(q, 413, JSON, "null") };
            let d = serde_json::from_slice::<Value>(&b).unwrap_or_default();
            let r = crate::livraison::traiter(&d).unwrap_or_else(|e| json!({"erreur":e}));
            rendre_json(q, &r)
        }
        // Ramener la branche principale d'un projet à ce que son dépôt distant a déjà. Git peut prendre son temps : il ne tient jamais le verrou du moteur.
        "/api/avancer" if post => {
            if !chez_nous || !lire_entete(&q, "Content-Type").starts_with("application/json") { return rendre(q, 403, "", ""); }
            let Some(b) = corps(&mut q, 10_000) else { return rendre(q, 413, "", "") };
            let projet = serde_json::from_slice::<Value>(&b).unwrap_or_default()["projet"].texte();
            let dossier = moteur().dossier_de(&projet);
            let r = match dossier {
                None => Err("Ce projet est introuvable.".into()),
                Some(_) if machine::travail::machine(None).iter().any(|t| t["projet"] == projet.as_str()) => Err(format!("Unreal travaille sur {projet}. Attends qu'il ait fini.")),
                Some(d) => git::avancer(&d),
            };
            mesurer();
            rendre_json(q, &match r { Ok(()) => json!({ "ok": true }), Err(e) => json!({ "ok": false, "erreur": e }) });
        }
        "/api/tache" if post => {
            if !chez_nous || !lire_entete(&q, "Content-Type").starts_with("application/json") { return rendre(q, 403, "", ""); }
            let Some(b) = corps(&mut q, 100_000) else { return rendre(q, 413, "", "") };
            let d = serde_json::from_slice::<Value>(&b).unwrap_or_default();
            // Une copie choisie est vérifiée au dernier moment : disparue ou modifiée, on ne bascule pas sur un autre dossier. Git ne tient jamais le verrou du moteur.
            let choix = &d["valeur"]["base"];
            if matches!(d["geste"].s(), "lancer" | "demarrer") && !choix.is_null() {
                let debut = std::time::Instant::now();
                let dossier = moteur().dossier_de(&d["valeur"]["projet"].texte());
                let connue = dossier.and_then(|p| git::retard(&p)).is_some_and(|a| *choix == a["courant"] || a["copies"].l().contains(choix));
                if !connue || debut.elapsed().as_secs() >= 5 { return rendre(q, 409, JSON, "null"); } // jamais lancer après l'expiration de la demande
            }
            if d["geste"] == "validerResultat" && d["valeur"]["oui"] == true {
                fiches::completer_estimation(d["id"].s(), Some(d["valeur"]["t"].n()));
            }
            if d["geste"] == "ouvrir" { fiches::completer_estimation(d["id"].s(), None); } // a-t-il laissé quelque chose à tester ?
            let (ok, r) = {
                let mut m = moteur();
                let ok = m.traiter(&d, js::maintenant(), false);
                let mut plus = json!({});
                for (c, v) in [("ouvrir", std::mem::take(&mut m.a_ouvrir)), ("suivre", std::mem::take(&mut m.a_suivre))] { if !v.is_empty() { plus[c] = v.into(); } }
                let r = m.relever();
                (ok, if plus == json!({}) { r } else { avec(js::json(r.as_bytes()).unwrap_or_default(), plus).to_string() })
            };
            rendre(q, if ok { 200 } else { 400 }, JSON, r)
        }
        _ => {
            let Some((f, sorte)) = fichier(&url) else { return rendre(q, 404, "", "") };
            let Ok(d) = std::fs::read(ICI.join(f)) else { return rendre(q, 500, "", "") };
            let sorte = format!("{sorte}; charset=utf-8");
            if url != "/" { return rendre(q, 200, &sorte, d); }
            let nonce = uuid::Uuid::new_v4().simple().to_string();
            let versions = if CLE.is_some() && !*ESSAI { "data-versions " } else { "" };
            // le thème est dans la page dès l'ouverture, sans éclair sombre
            let d = String::from_utf8_lossy(&d).replacen("<html ", &format!("<html {versions}{} ", habit(moteur().s().v["theme"].s())), 1).replace("<script>", &format!("<script nonce=\"{nonce}\">"));
            rendre_avec(q, 200, &sorte, d, vec![entete("Content-Security-Policy", &regles(&nonce))])
        }
    }
}
/// Les seuls fichiers que la page peut demander.
fn fichier(url: &str) -> Option<(String, &'static str)> {
    let nom = url.strip_prefix('/')?;
    if nom.is_empty() { return Some(("index.html".into(), "text/html")); }
    if nom == "versions.js" { return Some((nom.into(), "text/javascript")); }
    if nom == "versions.css" { return Some((nom.into(), "text/css")); }
    if let Some(t) = nom.strip_prefix("apercus/").and_then(|n| n.strip_suffix(".png")) { return THEMES.contains(&t).then(|| (nom.into(), "image/png")); }
    let scripts = ["bureau", "dessin", "chats", "papier", "office", "habits", "neons", "gens", "taverne", "station", "jardin", "ile", "usine", "labo", "planque", "signaux", "actions", "memoire", "lanceur", "accueil", "repondre", "recherche", "medias", "bilan", "changements", "lire", "fil", "equipes", "veille", "maj", "semaine", "historique", "avancement", "onglets", "serieux", "iris", "bandeaux", "reglages"];
    if nom.strip_suffix(".js").is_some_and(|n| scripts.contains(&n)) { return Some((nom.into(), "text/javascript")); }
    matches!(nom, "maj.css" | "fil.css" | "equipes.css" | "avancement.css" | "habits.css" | "neons.css" | "serieux.css" | "iris.css" | "reglages.css").then(|| (nom.into(), "text/css"))
}
/// La page est affichée : c'est le moment de mesurer, sans la faire attendre longtemps.
fn mesurer() {
    conso::regarder();
    quota::relever_claude(&CLAUDE, |q| moteur().s().v["quotaClaude"] = q);
    let l: Vec<git::Projet> = moteur().liste_projets().iter().map(|p| git::Projet { nom: p.nom.clone(), dossier: p.dossier.clone() }).collect();
    let (dire, rendu) = std::sync::mpsc::channel();
    let tous = l.clone();
    std::thread::spawn(move || git::recuperer(&tous, js::maintenant())); // ce qu'il rapporte est vu au relevé suivant
    std::thread::spawn(move || {
        if git::relever_git(&l, js::maintenant()) { moteur().dernier.t = 0; } // le relevé gardé ne le sait pas encore
        let _ = dire.send(());
    });
    let _ = rendu.recv_timeout(std::time::Duration::from_millis(300)); // un commit tout juste fait est dans cette réponse ; si Git traîne, il sera dans la suivante
}
/// Les projets à l'écran d'abord : ils gardent leur couleur.
fn a_colorer(vus: impl Iterator<Item = String>, suite: impl Iterator<Item = String>) -> Vec<String> {
    let mut l: Vec<String> = vec![];
    for p in vus.chain(suite) { if !p.is_empty() && p != HORS && !l.contains(&p) { l.push(p); } }
    l.truncate(NUANCES);
    l
}
impl Moteur {
    fn a_l_ecran(&self) -> Vec<String> { self.dernier.agents.iter().map(|a| a.projet.clone()).chain(self.dernier.taches.iter().map(|q| q["projet"].texte())).collect() }
    fn projets_json(&mut self) -> Value {
        machine::travail::oublier_projets(); // un dossier a pu être ajouté ou retiré dans l'une des apps
        let (l, vus) = (self.liste_projets(), self.a_l_ecran());
        let notes: Vec<String> = self.s().v["file"].l().iter().map(|n| n["projet"].texte()).collect();
        let couleurs = a_colorer(vus.into_iter().chain(notes), l.iter().map(|p| p.nom.clone()));
        let couleurs = self.colorer(couleurs.iter().map(|p| p.as_str()), js::maintenant());
        let ia: Vec<Value> = self.les_ia().into_iter().map(|(id, la, active)| json!({ "id": id, "la": la, "active": active })).collect();
        let (agy, ajouts, v) = (antigravity::projets(), crate::lieux::ajouts(), &self.s().v);
        let projets: Vec<Value> = l.iter().map(|p| json!({ "nom": p.nom, "t": 0, "nombre": 0, "dossier": p.dossier, "equipe": v["choix"][&p.nom].s(), "claude": p.claude, "codex": p.codex, "antigravity": numero_antigravity(p, &agy).is_some(), "ajoute": ajouts.iter().any(|a| a.nom == p.nom && a.dossier == p.dossier) })).collect();
        let modes = json!({ "codex": crate::modes::codex(&std::fs::read_to_string(CODEX.join("config.toml")).unwrap_or_default()) }); // celui avec lequel Codex partirait d'ici
        json!({ "dernier": v["dernierProjet"], "iaSansProjet": v["choix"][""], "couleurs": couleurs, "ia": ia, "modes": modes, "projets": projets })
    }
    /// Ce qui a été fini ces sept derniers jours, le plus récent d'abord.
    fn faites_json(&mut self) -> Value {
        let mut l: Vec<Value> = self.s().table("faites").values().cloned().collect();
        l.sort_by_key(|q| -q["t"].n());
        l.truncate(300);
        for q in l.iter_mut().filter(|q| q["projet"] == HORS && !q["essai"].vrai()) { // gardée avant que les essais soient reconnus
            if let Some([cwd]) = q["id"].s().strip_prefix("codex:").and_then(|n| self.fil_codex(n, ["cwd"])) && jetable(&cwd) { q["essai"] = true.into(); }
        }
        let liens: Vec<(String, String)> = l.iter().map(|q| (q["id"].texte(), q["lien"].texte())).collect();
        self.retenir(liens.iter().map(|x| (&x.0, &x.1)));
        for q in &mut l { let lien = q["lien"].vrai(); if let Some(m) = q.as_object_mut() { m.shift_remove("lien"); m.insert("ouvrable".into(), lien.into()); } }
        let noms = a_colorer(self.a_l_ecran().into_iter(), l.iter().map(|q| q["projet"].texte()));
        let couleurs = self.colorer(noms.iter().map(|p| p.as_str()), js::maintenant());
        json!({ "faites": l, "couleurs": couleurs })
    }
    fn retenir<'a>(&mut self, l: impl Iterator<Item = (&'a String, &'a String)>) { // la page ne pourra ouvrir que ce qu'on lui a montré
        if self.trouves.len() > 2000 { self.trouves.clear(); }
        for (id, lien) in l { if !lien.is_empty() { self.trouves.insert(id.clone(), lien.clone()); } }
    }
}
fn chercher(q: &str) -> Value {
    let r = chercheur().chercher(js::debut(q, 300));
    moteur().retenir(r.resultats.iter().map(|x| (&x.id, &x.lien)));
    r.json(&projet)
}
/// Les mêmes échanges pour le lanceur, l'accueil, les réglages et l'onglet Projets.
/// La création du dossier ou son ajout à une application ne sont pas des échanges.
fn activite_projets(conversations: &mut Vec<semaine::Conversation>) -> std::collections::BTreeMap<String, (usize, i64)> {
    let mut resumes = std::collections::BTreeMap::new();
    // La liste des projets est en cache. Revérifier chaque racine une fois par lecture,
    // même si la conversation vient d'un sous-dossier ou d'une copie de travail disparue.
    let mut dossiers = std::collections::HashMap::new();
    let mut present = |d: &str| *dossiers.entry(d.to_lowercase()).or_insert_with(|| std::path::Path::new(d).is_dir());
    let mut noms = std::collections::HashMap::new();
    conversations.retain_mut(|c| {
        let p = noms.entry(c.cwd.clone()).or_insert_with(|| {
            if jetable(&c.cwd) { return None; }
            // « Hors projet » n'a pas de dossier à vérifier.
            if racine(&c.cwd).is_some_and(|d| !present(&d)) { return None; }
            Some(projet(&c.cwd))
        });
        let Some(p) = p else { return false };
        let bilan = resumes.entry(p.clone()).or_insert((0usize, 0i64));
        bilan.0 += 1;
        bilan.1 = bilan.1.max(c.t);
        c.projet.clone_from(p);
        true
    });
    resumes
}
/// L'index de recherche dépasse les sept jours du bilan. Seule la page dépliée
/// reçoit des identifiants ouvrables, jamais les liens ni les chemins des journaux.
fn conversations_projet(nom: &str, page: usize) -> Result<Value, String> {
    const TAILLE: usize = 8;
    let connus = moteur().liste_projets();
    let mut r = chercheur().historique()?;
    let l = &mut r.conversations;
    let mut resumes = activite_projets(l);
    for p in connus.iter() {
        if std::path::Path::new(&p.dossier).is_dir() { resumes.entry(p.nom.clone()).or_default(); }
    }
    if !nom.is_empty() { l.retain(|c| c.projet == nom); }

    let page = page.min(l.len().saturating_sub(1) / TAILLE);
    let ici = &l[page * TAILLE..l.len().min((page + 1) * TAILLE)];
    moteur().retenir(ici.iter().map(|c| (&c.id, &c.lien)));
    let conversations: Vec<_> = ici.iter().map(|c| json!({"id":c.id,"nom":c.nom,"equipe":c.equipe,
        "projet":c.projet,"t":c.t,"ouvrable":!c.lien.is_empty()})).collect();
    let projets: Vec<_> = resumes.into_iter().map(|(nom,(nombre,t))| json!({"nom":nom,"nombre":nombre,"t":t})).collect();
    Ok(json!({"projets":projets,"conversations":conversations,"page":page,"total":l.len(),
        "suite":(page+1)*TAILLE < l.len(),"etat":r.etat.json()}))
}
fn semaine_de(decalage: i64) -> Result<Value, String> {
    let b = semaine::bornes(decalage, js::maintenant());
    let mut r = chercheur().semaine(b.de, b.a)?;
    r.conversations.retain(|c| !jetable(&c.cwd));
    let ici = { let mut m = moteur(); m.retenir(r.conversations.iter().map(|c| (&c.id, &c.lien))); m.liste_projets() };
    for c in &mut r.conversations { c.projet = projet(&c.cwd); }
    let mut l = semaine::par_projet(r.conversations);
    std::thread::scope(|s| for p in &mut l { if let Some(d) = ici.iter().find(|x| x.nom == p.nom).map(|x| x.dossier.clone()) { s.spawn(move || p.commits = git::commits_de(&d, b.de, b.a)); } });
    let mut m = moteur();
    let noms = a_colorer(m.a_l_ecran().into_iter(), l.iter().map(|p| p.nom.clone()));
    let couleurs = m.colorer(noms.iter().map(|p| p.as_str()), js::maintenant());
    // Même ensemble et mêmes bornes que les conversations du journal.
    let mut projets: Vec<_> = l.iter().map(|p| p.json()).collect();
    let reprises = &m.s().v["reprises"];
    for p in &mut projets {
        if let Some(l) = p["conversations"].as_array_mut() {
            for c in l {
                let motif = &reprises[format!("{}|{}", b.de, c["id"].s())];
                if motif.is_string() { c["motif"] = motif.clone(); }
            }
        }
    }
    Ok(json!({ "de": b.de, "a": b.a, "etat": r.etat.json(), "projets": projets, "couleurs": couleurs }))
}

#[cfg(test)]
mod essais {
    use super::a_la_cle;
    #[test]
    fn la_cle_doit_etre_la_bonne_et_entiere() {
        assert!(a_la_cle("cle=abc", "abc") && a_la_cle("x=1; cle=abc", "abc"));
        for c in ["", "cle=", "cle=ab", "cle=abcd", "xcle=abc", "abc", "cle=x; y=abc"] { assert!(!a_la_cle(c, "abc"), "{c}"); }
    }
}
