//! Ce que l'utilisateur demande, depuis la page ou depuis l'app.
use crate::lieux::{self, Ajout, HORS, net, projet, racine};
use crate::moteur::*;
use crate::reglages::*;
use crate::suivi::*;
use crate::{fiches, maj, modes};
use archives::memoire::travail_de;
use machine::travail::{self, Lieu, Neuf, Note, Projet, Source};
use machine::{depart, repondre};
use serde_json::{Value, json};
use socle::annonces::court;
use socle::js::{self, Lire};
use socle::{antigravity, motif};
use std::path::Path;
use std::sync::Arc;

const TROUVES_MAX: usize = 100;

impl Moteur {
    // ---------- Projets ----------
    // Lancer une tâche : la conversation s'ouvre avec le message déjà écrit, l'utilisateur n'a plus qu'à l'envoyer.
    pub fn liste_projets(&mut self) -> Arc<Vec<Projet>> {
        let trouves = self.s().table("trouves").clone(); // les projets ajoutés à la main sont lus avec les réglages
        travail::projets(|| {
            let (mut l, dir) = (vec![], CLAUDE.join("projects"));
            let mut mettre = |cwd: &str, t: f64, source| l.push(Lieu { cwd: net(cwd), t, source });
            for d in noms(&dir).into_iter().map(|n| dir.join(n)) { if let (Some(cwd), Ok(m)) = (travail_de(&chaine(&d)).filter(|c| !c.is_empty()), std::fs::metadata(&d)) { mettre(&cwd, js::modifie(&m), Source::Claude); } }
            if let Ok(Some(b)) = self.ouvrir_codex() {
                // Codex conserve les conversations même après le retrait du projet.
                // Seules les anciennes bases, sans registre, utilisent leur historique comme preuve.
                let ancien = matches!(b.query_row("SELECT NOT EXISTS(SELECT 1 FROM sqlite_master WHERE name='project_roots')", [], |r| r.get::<_, bool>(0)), Ok(true));
                if let Ok(mut q) = b.prepare_cached("SELECT cwd, MAX(updated_at) FROM threads GROUP BY cwd")
                    && let Ok(r) = q.query_map([], |l| Ok((l.get::<_, String>(0)?, l.get::<_, Option<i64>>(1)?.unwrap_or(0)))) {
                    for (cwd, t) in r.flatten() { mettre(&cwd, t as f64 * 1000., if ancien { Source::Codex } else { Source::Autre }); }
                }
                // Un projet tout juste créé n'a pas encore de conversation : sa date de création le place parmi les récents.
                if !ancien && let Ok(mut q) = b.prepare_cached("SELECT path, (SELECT created_at_ms FROM projects WHERE id = project_id) FROM project_roots").or_else(|_| b.prepare_cached("SELECT path, 0 FROM project_roots"))
                    && let Ok(r) = q.query_map([], |l| Ok((l.get::<_, String>(0)?, l.get::<_, Option<i64>>(1)?.unwrap_or(0)))) {
                    for (d, t) in r.flatten() {
                        if racine(&d).is_some_and(|p| p.to_lowercase() == net(&d).to_lowercase()) { mettre(&d, t as f64, Source::Codex); }
                    }
                }
            }
            for p in antigravity::projets() { mettre(&p.dossier, 0., Source::Autre); }
            for c in antigravity::conversations().unwrap_or_default().iter().filter(|c| !c.cwd.is_empty()) { mettre(&c.cwd, c.maj as f64, Source::Autre); }
            for a in lieux::ajouts() { mettre(&a.dossier, a.t as f64, Source::Ajout); }
            for (d, x) in &trouves { mettre(d, x["t"].n() as f64, Source::Trouve { claude: x["claude"].vrai() }); }
            l
        }, projet, racine)
    }
    /// Un projet créé pendant une conversation reste proposé après elle, même si son logiciel la range encore ailleurs.
    pub fn retenir_projets(&mut self, agents: &[Agent], now: i64) {
        for a in agents.iter().filter(|a| !a.sous_agent() && a.projet != HORS) {
            let claude = a.equipe == "claude";
            let d = if projet(&a.dossier) == HORS { lieux::dossier_cite(&a.projet) } else if claude { racine(&a.dossier) } else { None }; // Codex et Antigravity donnent déjà le dossier de leurs conversations
            let Some(d) = d else { continue };
            let l = self.suivi(now).table("trouves");
            let su = l.get(&d);
            if su.is_some_and(|x| x["claude"].vrai() || !claude) || !Path::new(&d).is_dir() { continue; }
            let t = su.map_or(now, |x| x["t"].n());
            if l.len() >= TROUVES_MAX && let Some(vieux) = l.iter().min_by_key(|x| x.1["t"].n()).map(|x| x.0.clone()) { l.shift_remove(&vieux); }
            l.insert(d, json!({ "t": t, "claude": claude }));
            travail::oublier_projets();
        }
    }
    fn projet_nomme(&mut self, nom: &str) -> Option<Projet> { self.liste_projets().iter().find(|p| p.nom == nom).cloned() }
    // Le dossier affiché sert uniquement à détecter un changement. La destination vient toujours du moteur.
    fn projet_disponible(&mut self, v: &Value) -> bool {
        let (nom, equipe) = (v["projet"].s(), travail::equipe_de(v["equipe"].s()));
        if nom.is_empty() || !matches!(equipe, "claude" | "codex") { return true; }
        travail::oublier_projets();
        let Some(p) = self.projet_nomme(nom) else { return false };
        if let Some(d) = v["dossier"].as_str() {
            if p.dossier.to_lowercase() != net(d).to_lowercase() { return false; }
        } else if (v["texte"].vrai() || !p.claude && !p.codex) && lieux::ajouts().iter().any(|a| a.dossier == p.dossier) {
            return true; // ancien format de lancement manuel, avec texte ou avant la première conversation
        }
        if equipe == "claude" { p.claude } else { p.codex }
    }
    /// La page a choisi une des copies que Git vient de confirmer dans http.rs.
    fn destination(&mut self, nom: &str, v: &Value) -> Option<Projet> {
        let mut p = self.projet_nomme(nom)?;
        let b = &v["base"];
        if !b.is_null() {
            if b["racine"] != p.dossier || !Path::new(b["dossier"].s()).canonicalize().ok()?.starts_with(Path::new(&p.dossier).canonicalize().ok()?) { return None; }
            p.dossier = b["dossier"].texte();
        }
        Some(p)
    }
    pub fn dossier_de(&mut self, nom: &str) -> Option<String> { self.projet_nomme(nom).map(|p| p.dossier) }
    // Projets ajoutés à la main : le chemin vient du sélecteur de dossier de Windows, ouvert par l'app, jamais de la page.
    fn changer_ajouts(&mut self, f: impl FnOnce(&mut Vec<Ajout>)) { // un dossier peut changer de projet : les tâches gardées le suivent, et ce qu'on avait déduit des chemins est oublié
        let avant = self.liste_projets();
        lieux::changer_ajouts(f);
        self.partis.clear();
        self.enquete.oublier();
        travail::oublier_projets();
        let suivre = |nom: &str| avant.iter().find(|p| p.nom == nom).map(|p| projet(&p.dossier)).filter(|n| n != HORS).unwrap_or_else(|| nom.to_string());
        let s = self.s();
        for n in s.v["file"].as_array_mut().into_iter().flatten() {
            let nom = suivre(n["projet"].s());
            // Une note qui rejoint le projet parent suit aussi son nouveau dossier.
            if n["projet"] != nom && let Some(d) = n["dossier"].as_str()
                && projet(d) == nom && let Some(r) = racine(d) { n["dossier"] = r.into(); }
            n["projet"] = nom.into();
        }
        for q in s.table("faites").values_mut() { q["projet"] = suivre(q["projet"].s()).into(); }
        s.v["dernierProjet"] = suivre(s.v["dernierProjet"].s()).into();
    }
    fn ajouter_projet(&mut self, chemin: &str) -> Result<String, String> {
        let d = net(&std::path::absolute(chemin).map_or(chemin.into(), |p| chaine(&p)));
        let (k, base) = (d.to_lowercase(), js::nom_de(&d).to_string());
        if !Path::new(&format!("{d}\\")).is_dir() { return Err("Ce dossier est introuvable.".into()); }
        let liste = self.liste_projets();
        if let Some(p) = liste.iter().find(|p| p.dossier.to_lowercase() == k) { self.s().v["dernierProjet"] = p.nom.as_str().into(); return Ok(p.nom.clone()); }
        if motif!(r"^[a-z]:$", "i").test(&d) || format!("{}\\", js::chez_moi().to_lowercase()).starts_with(&format!("{k}\\")) || motif!(r"^[a-z]:\\windows(\\|$)", "i").test(&d) || lieux::de_rangement(&base) && racine(&d).is_none() {
            return Err(format!("« {} » contient plusieurs projets. Choisis le dossier d'un seul projet.", if base.is_empty() { &d } else { &base }));
        }
        let pris: Vec<String> = liste.iter().map(|p| p.nom.to_lowercase()).chain(lieux::ajouts().iter().map(|a| a.nom.to_lowercase())).chain(["hors projet".into()]).collect();
        let libre = |n: &str| !pris.contains(&n.to_lowercase());
        let mut nom = base.clone(); // deux dossiers du même nom restent deux projets
        if !libre(&nom) { let p = js::nom_de(js::parent(&d)); nom = format!("{base} ({})", if p.is_empty() { js::debut(&d, 2) } else { p }); }
        if !libre(&nom) { nom = (2..).map(|i| format!("{nom} {i}")).find(|n| libre(n)).unwrap_or(nom); }
        self.changer_ajouts(|l| l.push(Ajout { nom: nom.clone(), dossier: d, t: js::maintenant() }));
        self.s().v["dernierProjet"] = nom.as_str().into();
        Ok(nom)
    }
    fn retirer_projet(&mut self, nom: &str) -> bool { // de la liste seulement : le dossier n'est pas touché
        self.s();
        let Some(a) = lieux::ajouts().into_iter().find(|a| a.nom == nom) else { return false };
        self.s().retirer("trouves", &a.dossier);
        self.changer_ajouts(|l| l.retain(|a| a.nom != nom));
        true
    }

    // ---------- Les IA ----------
    fn ia_trouvees(&mut self) -> [(&'static str, bool); 3] {
        let codex = self.ouvrir_codex().map_or(true, |b| b.is_some()); // illisible pour l'instant, mais là
        [("claude", CLAUDE.join("projects").exists()), ("codex", codex), ("antigravity", antigravity::present())]
    }
    /// Au premier lancement, jusqu'à ce qu'on ferme la fenêtre d'accueil, ou quand on la redemande dans les réglages.
    pub fn accueil(&mut self) -> Value {
        if self.s().v["accueilVu"].vrai() { return Value::Null; }
        let [a, b, c] = self.ia_trouvees();
        json!({ a.0: a.1, b.0: b.1, c.0: c.1, "projets": self.liste_projets().len() })
    }
    /// Les IA que « Nouvelle tâche » propose : celles trouvées sur ce PC, sauf choix contraire à l'accueil ou dans les réglages. Antigravity et Gemini ne sont au choix que si l'app est là.
    pub fn les_ia(&mut self) -> Vec<(&'static str, bool, bool)> { // id, là, active
        let vues = self.ia_trouvees();
        let ia = &self.s().v["ia"];
        let mut l: Vec<_> = vues.into_iter().chain([("gemini", travail::gemini_la())]).filter(|(id, la)| *la || matches!(*id, "claude" | "codex")).map(|(id, la)| (id, la, ia[id].as_bool().unwrap_or(la))).collect();
        if !l.iter().any(|x| x.2) { l[0].2 = true; l[1].2 = true; } // rien de trouvé, ou la seule choisie n'est plus là
        l
    }
    fn choisir_ia(&mut self, id: &Value, active: &Value) -> bool { // il en reste toujours une
        let mut l = self.les_ia();
        let (Some(i), Some(active)) = (l.iter().position(|x| id == x.0), active.as_bool()) else { return false };
        l[i].2 = active;
        if !l.iter().any(|x| x.2) { return false; }
        let ia = self.s().table("ia");
        for (k, x) in l.iter().enumerate() { if x.2 || k == i { ia.insert(x.0.into(), x.2.into()); } }
        true
    }

    // ---------- Lancer ----------
    fn lancer(&mut self, v: &Value) -> bool {
        if v["equipe"] == "" { return false; }
        let Some(n) = travail::propre(v) else { return false };
        if !self.projet_disponible(v) { return false; }
        let p = self.destination(&n.projet, v);
        if !n.projet.is_empty() && !p.as_ref().is_some_and(|p| Path::new(&p.dossier).is_dir()) { return false; } // projet disparu : on ne lance pas ailleurs sans le dire
        self.choisir(&n);
        let numero = p.as_ref().filter(|_| n.equipe == "antigravity").and_then(|p| numero_antigravity(p, &antigravity::projets())).unwrap_or_default();
        self.ouvrir_lien(&travail::lien_neuf(Neuf { equipe: &n.equipe, dossier: p.as_ref().map_or("", |p| &p.dossier), texte: &n.texte, numero: &numero }));
        true
    }
    fn choisir(&mut self, n: &Note) { let s = self.s(); s.v["dernierProjet"] = n.projet.as_str().into(); s.table("choix").insert(n.projet.clone(), n.equipe.as_str().into()); }
    /// Peut-il partir d'ici ? Codex seulement, avec un projet, un texte et son programme installé et connecté.
    pub fn demarrable(&self, n: &Value) -> bool { n["projet"].vrai() && n["texte"].vrai() && n["equipe"] == "codex" && !depart::codex(&CODEX).is_empty() }
    fn demarrer(&mut self, v: &Value) -> bool { // sans ouvrir d'app, avec le mode choisi dans la sienne. Un projet est obligatoire : c'est là qu'il travaille
        let Some(n) = travail::propre(v).filter(|n| n.equipe == "codex" && !n.texte.is_empty()) else { return false };
        if v["dossier"].is_string() && !self.projet_disponible(v) { return false; }
        let Some(p) = self.destination(&n.projet, v) else { return false };
        if !Path::new(&p.dossier).exists() { return false; }
        let (id, config) = (repondre::id_neuf(), std::fs::read_to_string(CODEX.join("config.toml")).unwrap_or_default());
        let e = repondre::Envoi { neuf: true, id: &id, nom: &court(&n.texte, 60), projet: &p.nom, dossier: &p.dossier, lien: "", texte: &n.texte, mode: modes::codex(&config), config: &config };
        let Some(l) = repondre::envoyer(&e, &depart::codex(&CODEX), &DONNEES) else { return false };
        self.choisir(&n);
        self.a_suivre = id;
        self.s().departs.push(l);
        true
    }

    // ---------- Répondre ----------
    /// « direct » : la réponse part dans la conversation. « apres » : il travaille ailleurs, le message attend sa fin.
    /// « copie » : la page la copie et ouvre l'app, pour Antigravity, ou si Codex attend sa réponse chez lui. Rien pour Claude : sa conversation s'ouvre dans son app.
    pub fn mode_reponse(&mut self, q: &Value, agents: Option<&[Agent]>) -> Option<&'static str> { // sans agents, juste avant l'envoi : on relit le disque
        let (id, equipe) = (q["id"].s(), q["equipe"].s());
        if self.s().depart(id).is_some_and(|l| matches!(tenir(l).etat.as_str(), "cours" | "file")) { return None; }
        let agent = agents.unwrap_or(&self.dernier.agents).iter().find(|a| a.id == id);
        let etat = agent.map(|a| a.etat);
        if equipe == "codex" && agent.is_some_and(|a| a.demande == Some("accord")) { return None; } // une autorisation se donne d'un clic, dans son app
        let la = || !depart::codex(&CODEX).is_empty();
        match equipe {
            "claude" => return None,
            "codex" if (if agents.is_some() { *self.codex_la.get_or_insert_with(la) } else { la() }) && etat != Some("attend") => return Some(if etat == Some("travail") { "apres" } else { "direct" }), // sa question attend dans son app : une réponse mise dans la file ne partirait qu'après
            _ => {}
        }
        q["lien"].vrai().then_some("copie")
    }
    /// Une conversation à qui écrire, même rangée ou seulement retrouvée. Pas un sous-agent.
    fn joignable(&mut self, id: &str, agents: Option<&[Agent]>) -> Option<Value> {
        let q = self.s().v["gardees"][id].clone();
        if q.vrai() { return Some(q); }
        if let Some(a) = agents.unwrap_or(&self.dernier.agents).iter().find(|a| a.id == id) { return (!a.sous_agent()).then(|| json!({ "id": id, "nom": a.nom, "projet": a.projet, "equipe": a.equipe, "lien": a.lien })); }
        let q = self.s().v["faites"][id].clone();
        if q.vrai() { return Some(q); }
        let lien = self.trouves.get(id)?.clone();
        Some(json!({ "id": id, "nom": "Conversation", "projet": self.projet_du_parti(id, js::maintenant()), "equipe": id.split(':').next(), "lien": lien }))
    }
    /// Comment répondre à la conversation qu'on suit.
    pub fn mode_du_fil(&mut self, id: &str) -> Option<&'static str> {
        let agents = std::mem::take(&mut self.dernier.agents);
        let r = self.joignable(id, Some(&agents)).and_then(|q| self.mode_reponse(&q, Some(&agents)));
        self.dernier.agents = agents;
        r
    }
    pub(crate) fn repondre(&mut self, id: &str, v: &Value) -> bool {
        let (id, texte) = (&repondre::vrai_id(id), v.texte());
        let texte = js::net(&texte);
        if texte.is_empty() || js::longueur(texte) > 13000 { return false; }
        if repondre::ecoute(id) { return repondre::ecrire(id, texte); } // il travaille ici : le message le rejoint
        let Some(q) = self.joignable(id, None) else { return false };
        let Some(mode) = self.mode_reponse(&q, None).filter(|m| *m != "copie") else { return false };
        let garde = self.s().v["messages"][id].clone(); // celui qui n'est pas parti est déjà revenu dans le champ
        let texte = if garde.vrai() && !garde["rate"].vrai() { format!("{}\n\n{texte}", garde["texte"].s()) } else { texte.into() };
        if js::longueur(&texte) > 13000 { return false; }
        if mode == "apres" { self.s().table("messages").insert(id.into(), json!({ "t": js::maintenant(), "texte": texte })); self.s().ecrire(); return true; }
        self.envoyer_reponse(&q, &texte)
    }
    fn envoyer_reponse(&mut self, q: &Value, texte: &str) -> bool {
        let id = q["id"].s();
        let _ = self.ouvrir_codex();
        let Some([cwd, bac]) = self.fil_codex(id.split_once(':').map_or("", |x| x.1), ["cwd", "sandbox_policy"]) else { return false };
        let (dossier, config) = (net(&cwd), std::fs::read_to_string(CODEX.join("config.toml")).unwrap_or_default());
        if dossier.is_empty() || !Path::new(&dossier).exists() { return false; }
        let e = repondre::Envoi { neuf: false, id, nom: q["nom"].s(), projet: q["projet"].s(), dossier: &dossier, lien: q["lien"].s(), texte, mode: repondre::reprise_codex(&bac, modes::codex(&config)), config: &config };
        let Some(l) = repondre::envoyer(&e, &depart::codex(&CODEX), &DONNEES) else { return false };
        let s = self.s();
        s.departs.retain(|x| tenir(x).id != id);
        s.departs.push(l);
        for t in ["messages", "gardees", "gestes"] { s.retirer(t, id); }
        s.ecrire();
        true
    }
    /// Les messages gardés pour ceux qui travaillaient ailleurs partent dès qu'ils ont fini. Avant leur carte : ils n'ont pas l'air d'attendre.
    pub fn partir_messages(&mut self, agents: &[Agent]) {
        for (id, m) in self.s().table("messages").clone() {
            if m["rate"].vrai() || agents.iter().any(|a| a.id == id && a.etat == "attend") { continue; } // il te demande quelque chose là-bas : à toi de voir
            let Some(q) = self.joignable(&id, Some(agents)) else { continue };
            if self.mode_reponse(&q, Some(agents)) != Some("direct") { continue; }
            if !self.envoyer_reponse(&q, m["texte"].s()) { let s = self.s(); s.table("messages")[&id]["rate"] = true.into(); s.ecrire(); }
        }
    }

    // ---------- Organiser ----------
    fn organiser(&mut self, id: &str, geste: &str, v: &Value, now: i64) -> bool {
        let ok = match geste {
            "lancer" | "demarrer" => { let ok = if geste == "lancer" { self.lancer(v) } else { self.demarrer(v) }; if ok && v["id"].vrai() { travail::retirer(&mut self.s().v, &v["id"].texte()); } ok }
            "noter" => {
                let sans_ia = v["equipe"] == "";
                if sans_ia {
                    // Même contrôle du dossier que pour une tâche, sans exiger une première conversation.
                    travail::oublier_projets();
                    let Some(p) = self.projet_nomme(v["projet"].s()) else { return false };
                    if js::net(v["texte"].s()).is_empty() || p.dossier.to_lowercase() != net(v["dossier"].s()).to_lowercase() { return false; }
                } else if !self.projet_disponible(v) { return false; }
                let ok = travail::noter(&mut self.s().v, v, now);
                if ok {
                    let s = self.s(); s.v["dernierProjet"] = v["projet"].texte().into();
                    if !sans_ia { s.table("choix").insert(v["projet"].texte(), travail::equipe_de(v["equipe"].s()).into()); }
                }
                ok
            }
            "lancerNote" => { let n = self.s().v["file"].l().iter().find(|n| n["id"] == id).cloned(); let ok = n.is_some_and(|n| if self.demarrable(&n) { self.demarrer(&n) } else { self.lancer(&n) }); if ok { travail::retirer(&mut self.s().v, id); } ok }
            "oublierNote" => travail::retirer(&mut self.s().v, id).is_some(),
            "arreter" => self.s().depart(id).cloned().is_some_and(|l| depart::arreter(&l)),
            "remettreNote" => travail::remettre(&mut self.s().v, id),
            "retour" => travail::retour(&mut self.s().v, v, now),
            "absenceVue" => { self.s().v["absence"] = Value::Null; true }
            "ouvrirTrouve" => match self.trouves.get(id).cloned() { Some(l) => { self.ouvrir_lien(&l); true } None => false },
            _ => false,
        };
        if ok { self.s().ecrire(); }
        ok
    }
    /// geste : ceux d'organiser ; ouvrir, vu, tard (valeur : l'heure du rappel, ou rien), annuler ; absent, envoyé par l'app ; relais, relaisDirect, neuve, sansRelais ; ou notif et panneau, pour couper ou remettre les notifications et la barre de droite.
    /// app : le geste vient de l'app, pas de la page.
    pub fn traiter(&mut self, demande: &Value, now: i64, app: bool) -> bool {
        let (cle, geste, valeur) = (&demande["id"], demande["geste"].s(), &demande["valeur"]);
        let id = &repondre::vrai_id(&cle.texte());
        if app && matches!(geste, "lancer" | "demarrer") && !valeur["base"].is_null() { return false; }
        self.suivi(now);
        self.dernier.t = 0;
        let garder = |m: &mut Moteur, ok: bool| { if ok { m.s().ecrire(); } ok };
        match geste {
            "notif" | "panneau" => { let v = !self.s().v[geste].vrai(); self.s().v[geste] = v.into(); garder(self, true) }
            "absent" => { self.absent = true; true }
            "theme" | "mode" => {
                let t = if geste == "mode" { if matches!(valeur.s(), "fun" | "serieux" | "jeu") { self.s().v["themes"][valeur.s()].texte() } else { return false } } else { valeur.s().to_string() };
                if !THEMES.contains(&t.as_str()) { return false; }
                let s = self.s();
                (s.v["theme"], s.v["themes"][mode_de(&t)]) = (t.as_str().into(), t.as_str().into());
                if *APP { dire(&format!("THEME {t}")); } // l'app accorde sa barre de titre
                garder(self, true)
            }
            "son" => {
                let v = valeur.s();
                if !SONS.contains(&v) || v == "perso" && !self.s().v["nomSon"].vrai() { return false; }
                self.s().v["son"] = v.into();
                if *APP { dire(&format!("SON {v}")); } // l'app le fait écouter
                garder(self, true)
            }
            "jeu" => { if !valeur.is_object() { return false; } self.s().v["jeu"] = lire_jeu(valeur); garder(self, true) }
            "fenetre" => {
                let place = lire_fenetre(valeur);
                if place.is_null() && !valeur.is_null() { return false; }
                self.s().v["fenetre"] = place;
                garder(self, true)
            }
            "villages" => {
                let ok = self.s().garder_villages(valeur);
                garder(self, ok)
            }
            "bandeau" => {
                if !BANDEAUX.contains(&valeur.s()) { return false; }
                self.s().v["bandeau"] = valeur.s().into();
                garder(self, true)
            }
            "vitesseBandeau" => {
                if !VITESSES_BANDEAU.contains(&valeur.s()) { return false; }
                self.s().v["vitesseBandeau"] = valeur.s().into();
                garder(self, true)
            }
            "chat" => {
                if !CHATS.contains(&valeur.s()) { return false; }
                self.s().v["chat"] = valeur.s().into();
                garder(self, true)
            }
            "choisirSon" => { if *APP { dire("CHOISIRSON"); } true }
            "choisirProjet" => { if *APP { dire("CHOISIRPROJET"); } *APP }
            "ajouterProjet" => {
                if !app { return false; }
                let r = self.ajouter_projet(&valeur.texte());
                self.s().ecrire();
                dire(&format!("PROJET {}", match &r { Ok(nom) => json!({ "nom": nom }), Err(e) => json!({ "erreur": e }) }));
                r.is_ok()
            }
            "retirerProjet" => { let ok = self.retirer_projet(id); garder(self, ok) }
            "ia" => { let ok = self.choisir_ia(cle, valeur); garder(self, ok) }
            "accueilVu" | "revoirAccueil" => { self.s().v["accueilVu"] = (geste == "accueilVu").into(); garder(self, true) }
            "majSecours" if app => {
                std::thread::spawn(|| {
                    maj().verifier(false).attendre();
                    if let Some(v) = maj().confirmee() { dire(&format!("SECOURS {v}")); }
                });
                true
            }
            "majVerifier" | "majInstaller" | "majPage" | "nouveautesVues" => self.geste_maj(geste, valeur),
            "fichierSon" => { let s = self.s(); (s.v["nomSon"], s.v["son"]) = (court(&valeur.texte(), 80).into(), "perso".into()); garder(self, true) }
            "lancer" | "demarrer" | "arreter" | "noter" | "lancerNote" | "oublierNote" | "remettreNote" | "retour" | "absenceVue" | "ouvrirTrouve" => {
                if geste == "retour" { self.absent = false; } // les rappels attendent le retour
                self.organiser(id, geste, valeur, now)
            }
            "motifReprise" | "validerResultat" | "corriger" if !app => {
                if !motif!(r"^(?:claude|codex|antigravity):[\w-]{1,160}$").test(id) { return false; }
                match geste {
                    "motifReprise" => {
                        let Some(motif) = valeur["motif"].as_str() else { return false };
                        let t = valeur["t"].n();
                        if t <= 0 || t > now || !matches!(motif, "" | "sans" | "test" | "objectif" | "regression" | "autre") { return false; }
                        let cle = format!("{}|{id}", archives::semaine::bornes(0, t).de);
                        if motif.is_empty() { self.s().retirer("reprises", &cle); }
                        else { self.s().table("reprises").insert(cle, motif.into()); }
                    }
                    "corriger" => { // ouvrir sans classer et sans envoyer de message
                        let Some(q) = self.dernier.taches.iter().find(|q| q["id"] == id.as_str() && q["t"] == valeur["t"] && q["lien"].vrai()) else { return false };
                        self.ouvrir_lien(&q["lien"].texte());
                        return true;
                    }
                    _ => {
                        let (t, Some(oui)) = (&valeur["t"], valeur["oui"].as_bool()) else { return false };
                        if !t.is_i64() || t.n() <= 0 { return false; }
                        if oui {
                            let Some(q) = self.dernier.taches.iter().find(|q| q["id"] == id.as_str() && q["t"] == *t && rendu(q)) else { return false };
                            if !q["essai"].vrai() && !q["parent"].vrai() && !q["chef"].vrai() && q["origine"] != "Sous-agent" {
                                // La prime vient du dernier relevé du moteur, jamais du geste envoyé par la page.
                                let (projet, prime) = (q["projet"].s().to_owned(), prime_resultat(q));
                                self.s().noter_exploit(id, t.n(), Some((&projet, prime)), now);
                            }
                            self.s().table("validations").insert(id.clone(), t.clone());
                        } else if self.s().v["validations"][id] == *t {
                            self.s().retirer("validations", id);
                            self.s().noter_exploit(id, t.n(), None, now);
                        }
                        else { return false; }
                    }
                }
                garder(self, true)
            }
            "montrerMedia" => fiches::montrer_media(id),
            "ouvrirFiche" => !app && fiches::ouvrir_fiche(id),
            "repondre" => !app && self.repondre(id, valeur),
            "reprendreMessage" => { let ok = !app && self.s().retirer("messages", id); garder(self, ok) }
            "choisir" => !app && repondre::choisir(id, &valeur["cle"], &valeur["reponses"]),
            "accepter" | "refuser" => !app && repondre::trancher(id, valeur, geste == "accepter"),
            "relancerEssai" => !app && self.relancer_essai(id, &valeur.texte()),
            "relaisDirect" if !app => self.relayer(id, geste, valeur, now),
            "relais" | "neuve" | "sansRelais" => self.relayer(id, geste, valeur, now),
            "ouvrir" | "vu" | "tard" | "annuler" => self.ranger(id, geste, valeur, now),
            _ => false,
        }
    }
    /// Un agent qui a fini part dès que tu l'ouvres, s'il n'y a rien à tester ou si tu l'as déjà validé.
    /// Il reste s'il attend encore quelque chose, relecture comprise, si un relais est commencé ou si ton message attend de partir.
    /// En Jeu, il attend toujours ta validation : partir lui ferait perdre ses spores.
    fn part_ouvert(&mut self, id: &str, t: &Value) -> bool {
        let Some(q) = self.dernier.taches.iter().find(|q| q["id"] == id && q["t"] == *t) else { return false };
        let (libre, valide, lu) = (rendu(q) && !q["attente"].vrai(), q["valide"].vrai(), q["aTester"] == false && !q["aVoir"].vrai()); // aTester absent : son bilan n'est pas lu ; aVoir : il te reste un essai ou un avis à donner
        let v = &self.s().v;
        libre && !v["relais"][id].vrai() && !v["messages"][id].vrai() && (valide || lu && mode_de(v["theme"].s()) != "jeu")
    }
    fn ranger(&mut self, id: &str, geste: &str, valeur: &Value, now: i64) -> bool {
        let q = self.s().v["gardees"][id].clone();
        if !q.vrai() { // en cours ou en pause : on l'ouvre, sans rien ranger
            let Some(l) = self.connus.get(id).filter(|_| geste == "ouvrir").map(|c| c.lien.clone()).filter(|l| !l.is_empty()) else { return false };
            self.ouvrir_lien(&l);
            return true;
        }
        let mut geste = geste;
        let a = valeur.as_f64().or_else(|| valeur.s().parse().ok()).map(|a| a as i64).filter(|a| geste == "tard" && *a > now && a - now < OUBLI);
        if geste == "ouvrir" {
            if !q["lien"].vrai() { return false; }
            self.ouvrir_lien(q["lien"].s());
            if self.part_ouvert(id, &q["t"]) { geste = "vu"; } // il a fini : l'ouvrir le range, comme « Retirer »
        }
        if geste != "ouvrir" {
            // Ranger une conversation range aussi ce que ses sous-conversations avaient dit avant elle : elle en a déjà rendu compte.
            let gardees = self.s().table("gardees").clone();
            let siennes: Vec<&String> = gardees.iter().filter(|(i, s)| *i != id && s["t"].n() <= q["t"].n() && self.tete(i, |x| gardees.contains_key(x)).as_deref() == Some(id)).map(|x| x.0).collect();
            self.s().retirer("messages", id);
            for i in siennes.into_iter().map(|i| i.as_str()).chain([id]) { if geste == "annuler" { self.s().retirer("gestes", i); } else { self.s().geste(i, now, geste, a); } }
        }
        self.s().ecrire();
        true
    }

    // ---------- Mise à jour ----------
    fn geste_maj(&mut self, geste: &str, valeur: &Value) -> bool {
        if geste == "nouveautesVues" { self.s().v["versionVue"] = maj().version().into(); self.s().ecrire(); return true; }
        if !*APP { return false; }
        match geste {
            "majPage" => self.ouvrir_lien(reseau::maj::PAGE),
            "majInstaller" => {
                let Some(v) = maj().confirmee().filter(|v| v == valeur.s()) else { return false };
                dire(&format!("REDEMARRER {v}"));
            }
            _ => { maj().verifier(true); }
        }
        true
    }
}
/// Antigravity ouvre une conversation dans un de ses projets, désigné par son numéro. Celui qu'il ne connaît pas encore se choisit chez lui.
pub fn numero_antigravity(p: &Projet, l: &[antigravity::Projet]) -> Option<String> {
    let d = p.dossier.to_lowercase();
    l.iter().find(|x| net(&x.dossier).to_lowercase() == d).or_else(|| l.iter().find(|x| projet(&x.dossier) == p.nom)).map(|x| x.id.clone())
}
