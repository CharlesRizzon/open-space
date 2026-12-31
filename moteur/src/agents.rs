//! Les agents au travail, relus dans les traces que Claude, Codex et Antigravity laissent sur le disque.
use crate::journaux::{Action, Dit, FinClaude, arrondi, plan_codex};
use crate::lieux::{HORS, net, projet};
use crate::moteur::*;
use crate::reglages::*;
use machine::{quota, repondre};
use serde_json::{Value, json};
use socle::annonces::{self, court, est_panne, extrait, finit_par_question};
use socle::attente::Travail;
use socle::js::{self, Lire};
use socle::{antigravity, journal, motif};
use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::path::Path;

pub const COUPE: &str = "S'est arrêté avant d'avoir fini.";
const MUET: &str = "Aucun signe depuis 30 minutes : il est peut-être bloqué.";
const AUTORISATION: &str = "Attend ton autorisation dans l'app Codex";
const BOITE: i64 = 12_000; // les boutons de l'app Claude arrivent trois à quatre secondes après la réponse ; au-delà, il n'y en aura pas
const RONDE: i64 = 3 * MIN; // le gardien reste un moment après son dernier contrôle
const ALERTE: i64 = MIN / 2;
// Claude résume tout seul une conversation vers 367 000 tokens (médiane de plus de 450 résumés relevés sur ce poste en décembre 2026). Codex annonce sa propre limite.
const SEUIL_CLAUDE: i64 = 367_000;

fn attente(x: &Travail) -> String {
    if x.reveil { "Attend avant de reprendre".into() } else if x.quoi.is_empty() { "Attend la fin d'un travail".into() } else if motif!("^(attend|wait)", "i").test(&x.quoi) { court(&x.quoi, 90) } else { court(&format!("Attend : {}", x.quoi), 90) }
}
/// Au premier plan, une attente courte ne compte pas : il changerait de liste à chaque commande. `vu` : la dernière ligne de son journal.
fn patiente_depuis(genre: &str, vu: i64, now: i64) -> bool { genre == "cafe" && now - vu >= MIN }
/// Il attend quelqu'un d'autre, d'après ce qu'il guette ou, s'il a rendu la main (`attend`), d'après son dernier message. `vu` : la dernière ligne de son journal.
fn autrui(attend: Option<&Travail>, vue: Option<&Action>, dit: Option<&Dit>, vu: i64, now: i64) -> i64 {
    let oui = match (attend, vue) {
        (Some(a), _) => annonces::autrui(&a.quoi) || dit.and_then(|d| extrait(&d.texte, d.panne, None).attente).is_some_and(|a| annonces::autrui(&a)),
        (_, Some(v)) => patiente_depuis(v.0, vu, now) && annonces::autrui(&v.1),
        _ => false,
    };
    if oui { vu } else { 0 }
}
/// Un sous-agent reçoit sa consigne de son chef, pas de toi.
fn d_un_sous_agent(a: Action) -> Action { if a.1 == "Lit ton message" { (a.0, "Lit sa consigne".into()) } else { a } }
fn origine(s: &str) -> &str { match s { "claude-desktop" => "App Claude", "cli" => "Terminal", "claude-vscode" => "VS Code", "sdk-ts" | "sdk-py" | "sdk-cli" => "SDK Anthropic", "" => "Claude", s => s } }
/// niveau : 0 à l'aise, 1 commence à faire beaucoup, 2 à changer. Volontairement tôt, bien avant le résumé automatique : il s'agit d'inciter à repartir d'une conversation neuve.
/// Chaque résumé perd des détails, donc les résumés comptent aussi.
fn contexte(tokens: i64, limite: i64, n: i64) -> Value {
    if tokens == 0 || limite == 0 { return Value::Null; }
    let pct = arrondi(tokens as f64 / limite as f64 * 100.).min(100);
    json!({ "tokens": tokens, "limite": limite, "pct": pct, "resumes": n, "niveau": if pct >= 70 || n >= 2 { 2 } else if pct >= 50 || n >= 1 { 1 } else { 0 } })
}
impl Moteur {
    /// `taille` : celle que ce relevé vient de lire. Sans rien de neuf, le journal n'est pas rouvert.
    fn compter(&mut self, fichier: &str, taille: Option<u64>, mot: &str) -> i64 {
        let v = self.resumes.entry(fichier.into()).or_default();
        if taille.and_then(|t| t.checked_sub(v.0)).is_some_and(|reste| reste < mot.len() as u64) { return v.1; }
        let budget = &mut self.budget;
        let _ = (|| -> std::io::Result<()> {
            let f = File::open(fichier)?;
            let taille = f.metadata()?.len();
            if taille < v.0 { *v = (0, 0); }
            while taille - v.0 >= mot.len() as u64 && *budget > 0 {
                let b = journal::morceau(&f, v.0, (taille - v.0).min(4 << 20) as usize)?;
                if b.len() < mot.len() { break; }
                *budget = budget.saturating_sub(b.len() as u64);
                let mut i = 0;
                while let Some(k) = journal::trouver(&b, mot.as_bytes(), i) { v.1 += 1; i = k + mot.len(); }
                v.0 += (b.len() - mot.len() + 1) as u64;
            }
            Ok(())
        })();
        v.1
    }
    fn garder(&mut self, refus: i64, qui: Vec<String>, now: i64) { // un refus tout frais passe avant la ronde
        if refus != 0 && now - refus < RONDE { self.gardes.push(Garde { qui, verifie: now - refus < ALERTE, refus: true, t: refus }); }
    }
    /// Un silence dû à la mise en veille du PC ne compte pas.
    fn silence(&self, vu: i64, now: i64) -> i64 { now - vu - if vu <= self.veille.0 { self.veille.1 - self.veille.0 } else { 0 } }

    // ---------- Claude ----------
    pub fn agents_claude(&mut self, now: i64) -> Vec<Agent> {
        let dir = CLAUDE.join("sessions");
        let (mut agents, mut vus) = (vec![], HashSet::new());
        for n in noms(&dir).into_iter().filter(|n| n.ends_with(".json")) {
            let Some(s) = lire_json(&dir.join(n)) else { continue };
            let id = s["sessionId"].texte();
            if id.is_empty() || vus.contains(&id) || !self.pid_vivant(&s) || quota::est_releve(s["pid"].n() as u32) { continue; }
            vus.insert(id.clone());
            let (journal, statut) = (self.journal_claude(&id), s["status"].s());
            let fin = journal.as_ref().and_then(|j| self.journaux.claude.lire_fin(j));
            let fin: Option<&FinClaude> = fin.as_deref();
            let mut etat = if statut.is_empty() || statut == "idle" { "pause" } else if motif!("wait|perm|input|block", "i").test(statut) { "attend" } else { "travail" };
            // Claude peut ouvrir la session dès la frappe, avant la première demande.
            if etat == "pause" && !s["promptedAt"].vrai() && fin.is_none() { continue; }
            let vue = fin.map(|f| f.maintenant(now));
            let genre_vu = vue.as_ref().map_or("", |a| a.0);
            if etat == "travail" && genre_vu == "attend" { etat = "attend"; }
            // Il a rendu la main, mais un travail lancé en arrière-plan tourne encore et le fera reprendre : il n'a pas fini. Une carte, une question ou une panne passe avant.
            // Arrêté par l'utilisateur, il n'attend plus rien, même si ce travail tourne encore. À sa fin, Claude reprend la main et sa fiche le dit.
            let attend = fin.filter(|f| etat == "pause" && f.tour == 0 && !f.stoppe).and_then(|f| f.fond.attendu(now, s["startedAt"].n()));
            let dit = fin.filter(|f| !f.stoppe).and_then(|f| f.dit.clone().filter(|d| d.t >= f.demande)); // le texte coupé par l'arrêt peut porter la même heure que lui
            let hote = Some(s["hostSessionId"].s()).filter(|h| s["entrypoint"] == "claude-desktop" && motif!(r"^local_[\w-]+$").test(h));
            let carte = fin.filter(|f| etat == "pause" && f.tour == 0).and_then(|f| f.carte().map(|c| (c, None)).or_else(|| self.boites.question(hote?, &f.dernier).map(|(q, c)| (q, Some(c)))));
            let (carte, choix) = carte.map_or((None, None), |(q, c)| (Some(q), c));
            let panne = dit.as_ref().is_some_and(|d| d.panne || est_panne(&d.texte));
            let question = || dit.as_ref().is_some_and(|d| { let e = extrait(&d.texte, false, None); e.question && !e.promesse });
            let bientot = etat == "pause" && hote.is_some() && carte.is_none() && !panne && fin.is_some_and(|f| f.tour == 0) && dit.as_ref().is_some_and(|d| now - d.t < BOITE && finit_par_question(&d.texte)) && !question(); // « Tu veux tester ? » : ni fini, ni en attente, on le saura quand l'app aura dessiné ses boutons. Une vraie question compte sans eux
            let attend = attend.filter(|_| carte.is_none() && !panne && !question());
            if attend.is_some() || bientot { etat = "travail"; }
            self.garder(fin.map_or(0, |f| f.refus), vec![format!("claude:{id}")], now);
            let autrui = if etat == "travail" { fin.map_or(0, |f| autrui(attend, vue.as_ref(), dit.as_ref(), f.ts, now)) } else { 0 };
            let action = match (etat, attend) {
                ("pause", _) => "En pause".into(),
                ("travail", Some(a)) => attente(a),
                ("attend", _) => match fin { Some(_) if genre_vu == "attend" => vue.map_or(String::new(), |a| a.1), Some(f) if f.attendu() == "accord" => "Attend ton accord".into(), _ => "Attend ta réponse".into() },
                _ => vue.map_or("Réfléchit".into(), |a| a.1),
            };
            let entree = s["entrypoint"].s();
            let dossier = net(s["cwd"].s());
            let contexte = fin.map(|f| contexte(f.ctx, SEUIL_CLAUDE, { let j = journal.as_deref().unwrap_or(""); self.compter(j, self.journaux.claude.taille(j), r#""subtype":"compact_boundary""#) })).unwrap_or(Value::Null);
            agents.push(Agent {
                id: format!("claude:{id}"), pid: Some(s["pid"].n() as u32), equipe: "claude".into(), nom: if s["name"].vrai() { s["name"].texte() } else { "Session Claude".into() }, etat,
                genre: if etat != "travail" { etat } else if attend.is_some() { "cafe" } else if genre_vu.is_empty() { "pense" } else { genre_vu },
                attente: etat == "travail" && (attend.is_some() || fin.is_some_and(|f| patiente_depuis(genre_vu, f.ts, now) || f.attend_equipe(now))),
                autrui,
                demande: fin.filter(|_| etat == "attend").map(FinClaude::attendu),
                action, projet: projet(&dossier), modele: fin.map_or(String::new(), |f| f.modele.clone()), origine: origine(entree).into(),
                depuis: ["statusUpdatedAt", "updatedAt", "startedAt"].iter().map(|c| s[c].n()).find(|t| *t != 0).unwrap_or(0), lance: s["startedAt"].n(),
                dit, carte, choix, journal: journal.clone(), coupe: fin.filter(|f| etat == "pause" && f.tour != 0).map(|f| Coupe { t: f.tour, texte: COUPE.into(), muet: false }), stoppe: fin.is_some_and(|f| f.stoppe),
                lien: hote.map_or(String::new(), |h| format!("claude://claude.ai/epitaxy/{h}")), dossier,
                avancement: Some(fin.filter(|_| etat != "pause").map_or(Value::Null, |f| f.plan.avancement())), plan: fin.map_or(Value::Null, |f| f.plan.avancement()), contexte: Some(contexte),
                adresses: vec![s["hostSessionId"].texte(), format!("uds:{}", s["messagingSocketPath"].s()), s["name"].texte()], mots: fin.map_or(vec![], |f| f.mots.clone()), ..Default::default()
            });
            if let Some(j) = journal { self.sous_agents_claude(&j[..j.len() - 6], &s, now, &mut agents); }
        }
        agents
    }
    fn sous_agents_claude(&mut self, base: &str, s: &Value, now: i64, agents: &mut Vec<Agent>) {
        let chef = format!("claude:{}", s["sessionId"].texte());
        for p in fichiers_sous(&Path::new(base).join("subagents")) {
            let nom = p.file_name().unwrap_or_default().to_string_lossy();
            let Some(id) = motif!(r"^agent-(\w+)\.jsonl$").trouve(&nom).map(|m| format!("claude:{}", m.t(1))) else { continue };
            if self.finis.get(&p).is_some_and(|t| *t > now) { continue; }
            let meta = lire_json(&p.with_extension("meta.json")).unwrap_or_default();
            if meta["finished"].vrai() { self.finis.insert(p, now + 5 * MIN); continue; }
            let Some(fin) = self.journaux.claude.lire_fin(&chaine(&p)) else { continue };
            if now - fin.ts > SILENCE_MAX { self.finis.insert(p, now + 30_000); continue; }
            if fin.rendu() || fin.stoppe { continue; } // relancé par son chef, son journal reprend
            self.garder(fin.refus, vec![id.clone(), chef.clone()], now);
            let (genre, action) = d_un_sous_agent(fin.maintenant(now));
            agents.push(Agent {
                adresses: vec![id[7..].into()], mots: fin.mots.clone(), id, equipe: "claude".into(), nom: [&meta["description"], &meta["agentType"]].into_iter().find(|v| v.vrai()).map_or("Sous-agent".into(), |v| v.texte()), etat: "travail", genre, action,
                projet: projet(s["cwd"].s()), modele: fin.modele.clone(), origine: "Sous-agent".into(), chef: Some(chef.clone()), ..Default::default()
            });
        }
    }

    // ---------- Codex ----------
    fn surveille_par(&mut self, id: &str, journal: &str) -> Vec<String> { // la première ligne du journal dit quelle conversation est contrôlée
        if let Some(r) = self.surveilles.get(id) { return r.clone(); }
        let Ok(b) = File::open(journal).and_then(|f| journal::morceau(&f, 0, 8192)) else { return vec![] };
        let l = String::from_utf8_lossy(&b);
        let r: Vec<String> = [motif!(r#""parent_thread_id":"([\w-]+)""#), motif!(r#""session_id":"([\w-]+)""#)].iter().filter_map(|m| m.trouve(&l)).map(|m| format!("codex:{}", m.t(1))).collect();
        if self.surveilles.len() > 500 { self.surveilles.clear(); }
        if !r.is_empty() { self.surveilles.insert(id.into(), r.clone()); }
        r
    }
    /// Les conversations récentes de Codex. La base n'est relue que si elle a changé, ou si l'une d'elles est devenue trop vieille : une autre peut alors prendre sa place.
    fn fils_codex(&mut self, debut: i64, now: i64) -> Result<Vec<[String; 11]>, String> {
        let (recent, limite) = ((now - CODEX_VISIBLE).div_euclid(1000), (debut + 24 * 60 * MIN).max(now - OUBLI).div_euclid(1000));
        if let Some(f) = self.vu_codex.fils.as_ref().filter(|f| f.debut == debut && f.lu <= now && f.l.iter().all(|(t, seul, _)| *t > recent || *t > limite && *seul)) { return Ok(f.l.iter().map(|x| x.2.clone()).collect()); }
        let Some(b) = self.ouvrir_codex()? else { return Ok(vec![]) };
        let mut q = b.prepare_cached("SELECT *, updated_at AS vu_le, source NOT LIKE '%subagent%' AS seul FROM threads WHERE archived = 0 AND (updated_at > ? OR updated_at > ? AND source NOT LIKE '%subagent%') ORDER BY updated_at DESC LIMIT 100").map_err(|e| e.to_string())?;
        let l = q.query_map([recent, limite], |l| Ok((l.get("vu_le")?, l.get::<_, Option<bool>>("seul")?.unwrap_or(false), ["id", "rollout_path", "source", "thread_source", "agent_path", "agent_nickname", "name", "title", "cwd", "model", "originator"].map(|c| l.get::<_, Option<String>>(c).ok().flatten().unwrap_or_default()))));
        let l: Vec<(i64, bool, [String; 11])> = l.and_then(|l| l.collect()).map_err(|e| e.to_string())?;
        drop(q);
        let r = l.iter().map(|x| x.2.clone()).collect();
        self.vu_codex.fils = Some(FilsCodex { lu: now, debut, l });
        Ok(r)
    }
    pub fn agents_codex(&mut self, now: i64) -> Result<Vec<Agent>, String> {
        if !self.ouvert("codex") { return Ok(vec![]); }
        let debut = self.suivi(now).debut();
        let r = self.fils_codex(debut, now);
        if r.is_err() { self.base = None; }
        let (mut agents, mut accords) = (vec![], None);
        for [id, journal, source, sorte, chemin, surnom, nom, titre, cwd, modele, auteur] in r? {
            let src: Value = serde_json::from_str(&source).unwrap_or_default(); // "vscode", "cli"…
            let sous = src["subagent"].vrai();
            let Some(fin) = self.journaux.codex.lire_fin(&journal) else { continue };
            if let Some(q) = fin.quota.as_ref().filter(|q| q["t"].n() <= now + MIN) && q["t"].n() > self.suivi(now).v["quota"]["t"].n() { self.suivi(now).v["quota"] = q.clone(); }
            let cle = format!("codex:{id}");
            if fin.ctx == 0 && self.importe(&cle) { continue; }
            // L'app attend ton autorisation : la conversation se tait, sans être en panne. Un outil rendu depuis veut dire que tu as répondu.
            let accord = if fin.en_tour { accords.get_or_insert_with(|| self.demandes.ouvertes(&LOCAL)).get(&id).copied().filter(|t| *t >= fin.debut && *t > fin.outil) } else { None };
            let actif = fin.en_tour && (accord.is_some() || self.silence(fin.ts, now) < SILENCE_MAX);
            if sorte == "guardian_review" || src["subagent"]["other"] == "guardian" {
                if actif || now - fin.ts < RONDE { let qui = self.surveille_par(&id, &journal); self.gardes.push(Garde { qui, verifie: actif, refus: false, t: fin.ts }); }
                continue;
            }
            if !actif && sous { continue; } // un sous-agent qui a fini rentre chez lui
            let etat = if !actif { "pause" } else if accord.is_some() || fin.question().is_some() { "attend" } else { "travail" };
            let vue = if sous { d_un_sous_agent(fin.maintenant(now)) } else { fin.maintenant(now) };
            let plan = repondre::plan(&cle).map_or_else(|| fin.plan.avancement(), |l| plan_codex(&l).avancement()); // lancé d'ici, il l'annonce ; sinon, son journal
            let autrui = if etat == "travail" { autrui(None, Some(&vue), None, fin.ts, now) } else { 0 };
            let role = chemin.rsplit('/').next().unwrap_or("").replace('_', " ");
            let titre = motif!(r"<([\w-]+)>[\s\S]*?(<\/\1>|$)").remplace(if nom.is_empty() { &titre } else { &nom }, |_| String::new());
            agents.push(Agent {
                equipe: "codex".into(), etat,
                nom: if !surnom.is_empty() { surnom + &if role.is_empty() { role } else { format!(" · {role}") } } else { court(if titre.is_empty() { "Session Codex" } else { &titre }, 70) },
                attente: etat == "travail" && (patiente_depuis(vue.0, fin.ts, now) || fin.attend_equipe(now)),
                autrui,
                genre: if etat == "travail" { vue.0 } else { etat },
                action: match etat { "pause" => "En pause".into(), "attend" if accord.is_some() => AUTORISATION.into(), "attend" => fin.question().unwrap_or("").into(), _ => vue.1 },
                demande: accord.map(|_| "accord"),
                projet: projet(&cwd), modele, origine: if sous { "Sous-agent".into() } else if auteur.is_empty() { "Codex".into() } else { auteur },
                depuis: match etat { "pause" if fin.fin != 0 => fin.fin, "attend" => accord.unwrap_or_else(|| fin.carte().map_or(fin.ts, |c| c.t)), "pause" => fin.ts, _ => 0 },
                dit: fin.dit.clone().map(|d| crate::journaux::Dit { t: if fin.fin != 0 { fin.fin } else { d.t }, ..d }), carte: fin.carte().filter(|_| accord.is_none()).map(|c| c.texte.clone()), lien: if sous { String::new() } else { format!("codex://threads/{id}") }, dossier: net(&cwd),
                coupe: if actif { None } else if fin.en_tour { Some(Coupe { t: fin.ts, texte: MUET.into(), muet: true }) } else if fin.arret != 0 { Some(Coupe { t: fin.arret, texte: COUPE.into(), muet: false }) } else { None }, stoppe: !actif && fin.stoppe,
                contexte: Some(if sous { Value::Null } else { let n = self.compter(&journal, self.journaux.codex.taille(&journal), r#""type":"compacted""#); contexte(fin.ctx, fin.limite, n) }), debut: fin.debut,
                avancement: Some(if actif && !sous { plan.clone() } else { Value::Null }), plan,
                chef: Some(&src["subagent"]["thread_spawn"]).filter(|t| t.vrai()).map(|t| format!("codex:{}", t["parent_thread_id"].texte())),
                id: cle, journal: Some(journal), adresses: vec![if chemin.is_empty() { "/root".into() } else { chemin }], mots: fin.mots.clone(), ..Default::default()
            });
        }
        Ok(agents)
    }

    // ---------- Antigravity ----------
    /// S'il s'arrête en plein tour, le sommaire de l'app dit si c'est voulu, et sa base si c'est une panne.
    pub fn agents_antigravity(&mut self, now: i64) -> Result<Vec<Agent>, String> {
        if !*antigravity::FAUX && !self.ouvert("antigravity") { return Ok(vec![]); }
        let (recent, limite) = (now - CODEX_VISIBLE, (self.suivi(now).debut() + 24 * 60 * MIN).max(now - OUBLI));
        let mut agents = vec![];
        for c in antigravity::conversations().map_err(|e| e.to_string())? {
            let sous = !c.chef.is_empty();
            if c.maj < recent && (sous || c.maj < limite) { continue; }
            let Some(fin) = self.journaux.antigravity.lire_fin(&c.journal) else { continue };
            let fin = &fin.0;
            let milieu = fin.tour != 0 || fin.muette != 0;
            let pose = c.pose && c.maj >= fin.ts; // arrêté par l'app ou par l'utilisateur, pas en cours
            let (pas, vu) = (if milieu { antigravity::dernier_pas(&c.id) } else { Default::default() }, fin.ts.max(c.maj));
            let actif = milieu && !pose && self.silence(vu, now) < SILENCE_MAX;
            let attend = if !milieu && c.fond { fin.fond.attendu(now, 0) } else { None };
            let demande = fin.dit.clone().filter(|d| d.t >= fin.demande);
            let etat = if milieu && !pose && pas.attend { "attend" } else if actif || attend.is_some() && !demande.as_ref().is_some_and(|d| { let e = extrait(&d.texte, d.panne, None); e.question && !e.promesse }) { "travail" } else { "pause" };
            if sous && etat == "pause" { continue; } // un sous-agent qui a fini rentre chez lui
            let panne = etat == "pause" && !pas.erreur.is_empty();
            let vue = if sous { d_un_sous_agent(fin.maintenant(now)) } else { fin.maintenant(now) };
            let autrui = if etat == "travail" { autrui(attend, Some(&vue), demande.as_ref(), fin.ts, now) } else { 0 };
            agents.push(Agent {
                id: format!("antigravity:{}", c.id), equipe: "antigravity".into(), nom: court(if c.nom.is_empty() { "Session Antigravity" } else { &c.nom }, 70), etat,
                attente: etat == "travail" && (attend.is_some() || patiente_depuis(vue.0, fin.ts, now) || fin.attend_equipe(now)),
                autrui,
                genre: if etat != "travail" { etat } else if attend.is_some() { "cafe" } else { vue.0 },
                action: match (etat, attend) { ("pause", _) => "En pause".into(), ("attend", _) => "Attend ton accord ou ta réponse".into(), (_, Some(a)) => attente(a), _ => vue.1 },
                projet: projet(&c.cwd), modele: fin.modele.clone(), origine: if sous { "Sous-agent" } else { "Antigravity" }.into(), depuis: if etat == "travail" { 0 } else { fin.ts },
                dit: if panne { Some(crate::journaux::Dit { t: vu, texte: pas.erreur, panne: true }) } else if milieu { None } else { demande },
                lien: if sous { String::new() } else { antigravity::LIEN.into() }, dossier: net(&c.cwd), journal: Some(c.journal),
                coupe: (etat == "pause" && milieu && !pose && !panne).then(|| Coupe { t: fin.ts, texte: MUET.into(), muet: true }), stoppe: milieu && pose && !panne,
                avancement: Some(if etat == "pause" { Value::Null } else { fin.plan.avancement() }), plan: fin.plan.avancement(), chef: sous.then(|| format!("antigravity:{}", c.chef)), ..Default::default()
            });
        }
        Ok(agents)
    }

    // ---------- Le gardien ----------
    /// Un seul gardien dans la pièce, sans projet ni bureau : ceux qu'il a contrôlés récemment, contrôle en cours d'abord.
    pub fn vigile(&self, agents: &[Agent]) -> Value {
        if self.gardes.is_empty() { return Value::Null; }
        let la: HashMap<&str, &Agent> = agents.iter().map(|a| (a.id.as_str(), a)).collect();
        let mut vus: Vec<(&str, bool, Option<bool>, i64)> = vec![];
        for g in &self.gardes {
            let Some(a) = g.qui.iter().find_map(|i| la.get(i.as_str())) else { continue };
            if a.etat == "pause" && !g.refus { continue; }
            let refus = g.refus.then_some(true);
            match vus.iter_mut().find(|v| v.0 == a.id) { Some(v) => *v = (v.0, g.verifie || v.1, refus.or(v.2), g.t.max(v.3)), None => vus.push((&a.id, g.verifie, refus, g.t)) }
        }
        vus.sort_by_key(|v| (!v.1, -v.3));
        json!({ "surveille": vus.into_iter().map(|(id, verifie, refus, t)| { let mut v = json!({ "id": id, "verifie": verifie }); if refus.is_some() { v["refus"] = true.into(); } v["t"] = t.into(); v }).collect::<Vec<_>>() })
    }

    // ---------- Conversations sans dossier ----------
    // Ouverte sans choisir de dossier, une conversation démarre « Hors projet ». On la rattache au projet dont elle touche les fichiers ; à défaut, à celui de la conversation qui l'a lancée.
    pub fn projet_du_parti(&mut self, id: &str, now: i64) -> String {
        if let Some((t, p)) = self.partis.get(id) && now - t < MIN { return p.clone(); }
        let (mut p, mut f) = (HORS.to_string(), None);
        if let Some(n) = id.strip_prefix("codex:") {
            if let Some([cwd, j]) = self.fil_codex(n, ["cwd", "rollout_path"]) { p = projet(&cwd); f = Some(j).filter(|j| !j.is_empty()); }
        } else if let Some(j) = self.journal_claude(id.strip_prefix("claude:").unwrap_or(id)) {
            let b = File::open(&j).and_then(|f| { let n = f.metadata()?.len(); journal::morceau(&f, n.saturating_sub(256 << 10), 256 << 10) }).unwrap_or_default();
            if let Some(c) = motif!(r#""cwd":("(?:[^"\\]|\\.)*")"#).toutes(&String::from_utf8_lossy(&b)).last() { p = projet(js::json(c.t(1).as_bytes()).unwrap_or_default().s()); }
            f = Some(j);
        }
        if p == HORS && let Some(f) = f { let l = self.enquete.lieu(&f, id.starts_with("codex:"), false); if !l.is_empty() { p = l; } }
        if self.partis.len() > 500 { self.partis.clear(); }
        self.partis.insert(id.into(), (now, p.clone()));
        p
    }
    pub fn rattacher(&mut self, agents: &mut [Agent], now: i64) {
        let la: HashMap<String, usize> = agents.iter().enumerate().map(|(i, a)| (a.id.clone(), i)).collect();
        self.enquete.nouveau_releve();
        for a in agents.iter_mut().filter(|a| a.projet == HORS && !a.sous_agent()) {
            let Some(j) = &a.journal else { continue };
            let l = self.enquete.lieu(j, a.equipe == "codex", a.equipe == "antigravity");
            if !l.is_empty() { a.projet = l; }
        }
        for k in 0..agents.len() {
            if agents[k].projet != HORS || agents[k].sous_agent() { continue; }
            let mut id = agents[k].id.clone();
            for _ in 0..10 {
                let Some(x) = self.lancee_par(&id).filter(|x| *x != agents[k].id) else { break };
                agents[k].projet = match la.get(&x) { Some(i) => agents[*i].projet.clone(), None => self.projet_du_parti(&x, now) };
                if agents[k].projet != HORS { break; }
                id = x;
            }
        }
        for k in 0..agents.len() { // un sous-agent suit son chef
            let mut c = agents[k].chef.as_ref().and_then(|c| la.get(c)).copied();
            for _ in 0..10 {
                let Some(i) = c.filter(|_| agents[k].projet == HORS) else { break };
                agents[k].projet = agents[i].projet.clone();
                c = agents[i].chef.as_ref().and_then(|c| la.get(c)).copied();
            }
        }
    }

    // ---------- Sous-conversations ----------
    /// Une conversation lancée par une autre le note au début de son journal.
    pub fn lancee_par(&mut self, id: &str) -> Option<String> {
        if id.starts_with("antigravity:") { return None; }
        if let Some(r) = self.lancees.get(id) { return r.clone(); }
        let (equipe, n) = id.split_once(':')?;
        let codex = equipe == "codex";
        let f = if codex { self.fil_codex(n, ["rollout_path", "thread_source"]).filter(|t| t[1] == "agent_created_thread").map(|[j, _]| j).filter(|j| !j.is_empty()) } else { self.journal_claude(n) };
        let (mut r, mut sur) = (None, true);
        if let Some(f) = f {
            let n = if codex { 1 << 20 } else { 65536 };
            match journal::entame(&f, n) {
                Err(_) => sur = false,
                Ok(b) => {
                    sur = b.len() == n; // un journal tout neuf sera relu
                    let s = String::from_utf8_lossy(&b);
                    r = if codex { motif!(r"<source_thread_id>([\w-]+)").trouve(&s).map(|m| m.t(1).to_string()) } else {
                        s.split('\n').find(|l| l.starts_with(r#"{"type":"derived-from""#)).and_then(|l| { let v = js::json(l.as_bytes()); if v.is_none() { sur = false; } v }).and_then(|v| v["sessions"].l().iter().find(|x| x["via"] == "launch" && x["id"].vrai()).map(|x| x["id"].texte()))
                    }.map(|r| format!("{equipe}:{r}"));
                }
            }
        }
        if r.is_some() || sur { self.lancees.insert(id.into(), r.clone()); }
        r
    }
    /// On remonte jusqu'à la plus haute encore connue ici : c'est elle qui tient le groupe.
    pub fn tete(&mut self, id: &str, noms: impl Fn(&str) -> bool) -> Option<String> {
        let (mut r, mut x) = (None, id.to_string());
        for _ in 0..10 {
            let Some(y) = self.lancee_par(&x).filter(|y| y != id) else { break };
            if noms(&y) { r = Some(y.clone()); }
            x = y;
        }
        r
    }
}
