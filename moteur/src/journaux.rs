//! Ce que disent les journaux de Claude, de Codex et d'Antigravity, lus par la fin, et seulement ce qui a été ajouté depuis le dernier relevé.
//! Windows met la date de modification à jour avec retard sur un fichier ouvert : on se fie donc à la taille et aux horodatages contenus dans le journal.
use crate::paroles::{Mot, noter};
use machine::quota::quota_codex;
use serde_json::{Value, json};
use socle::annonces::court;
use socle::attente::{Fond, patiente};
use socle::cartes;
use socle::js::{self, Lire};
use socle::questions::{questions, resume};
use socle::{antigravity, journal, motif};
use std::collections::HashMap;
use std::fs::File;
use std::sync::{Arc, LazyLock};

pub type Action = (&'static str, String);
const RESTE: i64 = 3_000; // un geste terminé reste affiché ce temps-là : assez pour le lire, trop peu pour tromper
fn reflechit() -> Action { ("pense", "Réfléchit".into()) }
/// Les gestes lancés et pas encore rendus, dans l'ordre. Rien à montrer pour un outil de rangement, comme sa liste d'étapes.
type Ouverts = Vec<(String, Option<Action>)>;
/// Le geste à montrer parmi eux : celui qui attend l'utilisateur d'abord, sinon le dernier lancé.
fn ouvert(l: &Ouverts) -> Option<&Action> { let gestes = || l.iter().rev().filter_map(|x| x.1.as_ref()); gestes().find(|a| a.0 == "attend").or_else(|| gestes().next()) }
/// Ce qu'il fait maintenant. Un geste fini laisse la place à celui qui tourne encore, sinon il réfléchit.
fn en_ce_moment(action: &Action, fini: i64, ouverts: &Ouverts, now: i64) -> Action {
    if fini == 0 || now - fini < RESTE { action.clone() } else { ouvert(ouverts).cloned().unwrap_or_else(reflechit) }
}
/// Il ne fait qu'attendre son équipe. Une délégation déjà rendue tourne en arrière-plan : lui continue.
fn attend_equipe(a: &Action, fini: i64) -> bool { a.0 == "equipe" && (a.1 == ATTEND_EQUIPE || fini == 0 && a.1.starts_with("Délègue")) }
#[derive(Clone, Debug, PartialEq)]
pub struct Dit { pub t: i64, pub texte: String, pub panne: bool }

// ---------- Lecture de fin de fichier ----------
pub trait Journal: Sized + Clone {
    /// `complet` : lu depuis le début du fichier. `prec` : ce qu'on savait, si seule la suite est lue.
    fn analyser(evts: &[Value], complet: bool, prec: Option<&Self>) -> Option<Self>;
    /// Sans mesure de contexte ou sans début de liste d'étapes, on remonte plus loin.
    fn suffit(&self) -> bool;
    /// Ce que cette ligne change à sa liste d'étapes.
    fn suivre(plan: Plan, e: &Value) -> Plan;
    /// Cette ligne peut changer sa liste : en remontant le journal, on ne lit que celles-là.
    fn touche(ligne: &[u8]) -> bool;
    /// Sa liste, si son début reste à chercher plus haut.
    fn a_chercher(&mut self) -> Option<&mut Plan>;
}
const SUITE: u64 = 32 << 20; // ajouté d'un coup au-delà, on repart de la fin : quelques images suffisent à faire des mégaoctets
const PAS: u64 = 4 << 20;
const HAUT: u64 = 256 << 20; // on ne remonte pas plus loin
/// Sa liste d'étapes à cet endroit du journal. On remonte jusqu'à l'endroit où elle est écrite en entier, sinon jusqu'au début.
fn remonter<T: Journal>(f: &File, fin: u64) -> std::io::Result<Plan> {
    let (mut a, mut reste, mut vus, mut plan) = (fin, vec![], vec![], Plan::Aucun);
    'haut: while a > 0 {
        if fin - a >= HAUT { plan = Plan::Inconnu; break; }
        let de = a.saturating_sub(PAS);
        let mut b = journal::morceau(f, de, (a - de) as usize)?;
        b.append(&mut reste);
        a = de;
        let entier = if de == 0 { 0 } else { b.iter().position(|c| *c == b'\n').map_or(b.len(), |i| i + 1) }; // la première ligne commence plus haut
        for l in b[entier..].split(|c| *c == b'\n').rev().filter(|l| T::touche(l)) {
            let Some(e) = js::json(l) else { continue };
            let entiere = T::suivre(Plan::Inconnu, &e) != Plan::Inconnu;
            vus.push(e);
            if entiere { plan = Plan::Inconnu; break 'haut; }
        }
        b.truncate(entier);
        reste = b;
    }
    Ok(vus.iter().rev().fold(plan, T::suivre))
}
struct Vu<T> { taille: u64, lu: u64, res: Option<Arc<T>> }
pub struct Cache<T>(HashMap<String, Vu<T>>);
impl<T> Default for Cache<T> { fn default() -> Self { Cache(HashMap::new()) } }
impl<T: Journal> Cache<T> {
    pub fn lire_fin(&mut self, fichier: &str) -> Option<Arc<T>> { self.essayer(fichier).ok().flatten() }
    /// Sa taille à la dernière lecture.
    pub fn taille(&self, fichier: &str) -> Option<u64> { self.0.get(fichier).map(|v| v.taille) }
    fn essayer(&mut self, fichier: &str) -> std::io::Result<Option<Arc<T>>> {
        let f = File::open(fichier)?;
        let taille = f.metadata()?.len();
        let vu = self.0.get(fichier);
        if let Some(v) = vu && v.taille == taille { return Ok(v.res.clone()); }
        let lire = |debut: u64, prec: Option<&T>| -> std::io::Result<Vu<T>> { // la dernière ligne, si elle est incomplète, attendra
            let b = journal::morceau(&f, debut, (taille - debut) as usize)?;
            let evts: Vec<Value> = journal::lignes(&b, debut > 0 && prec.is_none()).filter_map(js::json).collect();
            let mut res = T::analyser(&evts, debut == 0, prec);
            if prec.is_none() && taille - debut >= PAS && let Some(plan) = res.as_mut().and_then(T::a_chercher) {
                let coupee = b.iter().position(|c| *c == b'\n').map_or(0, |i| i as u64 + 1);
                *plan = evts.iter().fold(remonter::<T>(&f, debut + coupee)?, T::suivre);
            }
            Ok(Vu { taille, lu: debut + journal::fin_des_lignes(&b) as u64, res: res.map(Arc::new) })
        };
        let r = match vu {
            Some(v) if v.res.is_some() && taille > v.taille && taille - v.lu < SUITE => lire(v.lu, v.res.as_deref())?,
            _ => {
                let r = lire(taille.saturating_sub(128 << 10), None)?;
                if r.res.as_ref().is_some_and(|x| x.suffit()) || taille <= 128 << 10 { r } else { lire(taille.saturating_sub(PAS), None)? }
            }
        };
        if self.0.len() > 500 { self.0.clear(); }
        let res = r.res.clone();
        self.0.insert(fichier.into(), r);
        Ok(res)
    }
}

// ---------- Claude ----------
fn fichier_de(v: &Value) -> String { if v.vrai() { js::nom_de(&v.texte()).into() } else { String::new() } }
const ATTEND_EQUIPE: &str = "Attend son équipe";
const PLAN: &str = "Attend ta validation du plan";
pub fn action_claude(nom: &str, i: &Value) -> Action {
    let f = || fichier_de(if i["file_path"].vrai() { &i["file_path"] } else { &i["notebook_path"] });
    let court = |s: &str| court(s, 90);
    let ou = |s: String, defaut: &str| if s.is_empty() { defaut.to_string() } else { s };
    let quoi = i["description"].texte();
    match nom {
        "Edit" | "Write" | "NotebookEdit" => ("code", format!("Écrit {}", f())),
        "Read" => ("lit", format!("Lit {}", f())),
        "Grep" | "Glob" => ("lit", "Fouille dans les fichiers".into()),
        "ToolSearch" => ("outil", "Cherche un outil".into()),
        "SendMessage" => ("equipe", "Écrit à un autre agent".into()),
        "Monitor" => ("terminal", court(&format!("Surveille : {}", ou(quoi, "un travail")))),
        "TaskStop" => ("terminal", "Arrête un travail".into()),
        "Skill" => ("outil", court(&format!("Utilise le skill {}", i["skill"].s()))),
        "Bash" | "PowerShell" if !i["run_in_background"].vrai() && patiente(i["command"].s(), &quoi) => ("cafe", ou(court(&quoi), "Attend la fin d'un travail")),
        "Bash" | "PowerShell" => ("terminal", ou(court(&quoi), "Lance une commande")),
        "TaskOutput" => ("cafe", "Attend la fin d'un travail".into()),
        "WebSearch" => ("web", "Cherche sur le web".into()),
        "WebFetch" => ("web", "Lit une page web".into()),
        "Agent" | "Task" | "Workflow" => ("equipe", court(&format!("Délègue : {}", ou(quoi, "une tâche")))),
        "AskUserQuestion" => ("attend", resume(&questions(i), 90)),
        "ExitPlanMode" => ("attend", PLAN.into()),
        n if n.ends_with("__start_session") && i["initiation"] == "offer" => ("attend", "Te propose une nouvelle session".into()),
        n if motif!("browser|chrome", "i").test(n) => ("web", "Pilote le navigateur".into()),
        n if motif!("computer-use", "i").test(n) => ("terminal", "Pilote l'ordinateur".into()),
        n if n.starts_with("mcp__") => ("outil", format!("Utilise {}", n.rsplit("__").next().unwrap_or("").replace('_', " "))),
        n => ("outil", format!("Utilise {n}")),
    }
}
/// Il range ses affaires : ce n'est pas ce qu'il est en train de faire, et ça part souvent en même temps qu'un vrai geste.
fn rangement(nom: &str) -> bool { nom.starts_with("mcp__ccd_turn__") || nom.ends_with("__mark_chapter") || cartes::est_boite(nom) || matches!(nom, "ToolSearch" | "MarkChapter" | "TaskCreate" | "TaskUpdate" | "TaskList" | "TaskGet" | "TodoWrite") }
/// La liste d'étapes que tient l'agent : `update_plan` dans l'app Claude et chez Codex, `TaskCreate` ailleurs chez Claude. Un nouveau message de l'utilisateur la périme jusqu'à ce que l'agent y retouche.
#[derive(Clone, Debug, PartialEq)]
pub struct Etape { titre: String, etat: String, cle: String } // cle : pour `TaskCreate`, le numéro de l'appel, puis celui de la tâche
#[derive(Clone, Debug, PartialEq)]
pub enum Plan { Inconnu, Aucun, Liste { etapes: Vec<Etape>, vieux: bool } } // Inconnu : le début de la liste est peut-être plus haut dans le journal
fn suivre_plan(plan: Plan, i: &Value) -> Plan {
    if let Some(l) = i["items"].as_array() { return Plan::Liste { etapes: l.iter().map(|x| Etape { titre: court(x["content"].s(), 120), etat: if x["status"].vrai() { x["status"].texte() } else { "pending".into() }, cle: String::new() }).collect(), vieux: false }; }
    let Plan::Liste { etapes: mut e, .. } = plan else { return plan };
    let ou = |e: &[Etape], s: &str| e.iter().position(|x| x.etat == s);
    let lancer = |e: &mut Vec<Etape>, n: Option<usize>| if let Some(n) = n.filter(|n| *n < e.len()) { if let Some(c) = ou(e, "in_progress") { e[c].etat = "pending".into(); } e[n].etat = "in_progress".into(); };
    if i["advance"].vrai() { if let Some(c) = ou(&e, "in_progress") { e[c].etat = "completed".into(); } let n = ou(&e, "pending"); lancer(&mut e, n); }
    for n in i["done"].l() { if let Some(x) = usize::try_from(n.n() - 1).ok().and_then(|n| e.get_mut(n)) { x.etat = "completed".into(); } }
    if i["start"].vrai() { lancer(&mut e, usize::try_from(i["start"].n() - 1).ok()); }
    Plan::Liste { etapes: e, vieux: false }
}
/// `TaskCreate` ajoute une étape, `TaskUpdate` la change, `TodoWrite` redonne toute la liste. `Inconnu` le reste : des étapes d'avant manqueraient.
fn suivre_taches(plan: Plan, nom: &str, appel: &str, i: &Value) -> Plan {
    let titre = |v: &Value| court(v.s(), 120);
    if nom == "TodoWrite" { return suivre_plan(plan, &json!({ "items": i["todos"] })); }
    let (mut e, vieux) = match plan { Plan::Inconnu => return Plan::Inconnu, Plan::Aucun => (vec![], true), Plan::Liste { etapes, vieux } => (etapes, vieux) };
    if nom == "TaskCreate" {
        if e.iter().all(|x| x.etat == "completed") { e.clear(); } // tout était fini : une autre liste commence
        e.push(Etape { titre: titre(&i["subject"]), etat: "pending".into(), cle: appel.into() });
        return Plan::Liste { etapes: e, vieux: false };
    }
    let id = i["taskId"].texte();
    let Some(n) = e.iter().position(|x| x.cle == id) else { return if e.is_empty() { Plan::Aucun } else { Plan::Liste { etapes: e, vieux } } };
    if i["status"] == "deleted" { e.remove(n); } else {
        if i["status"].vrai() { e[n].etat = i["status"].texte(); }
        if i["subject"].vrai() { e[n].titre = titre(&i["subject"]); }
    }
    Plan::Liste { etapes: e, vieux: false }
}
/// `wrap_up` clôt le tour dans l'app Claude, qui coche alors la dernière étape : l'agent n'a pas à le faire lui-même. S'il en reste d'autres à faire, on ne devine pas.
fn clore(mut plan: Plan) -> Plan {
    if let Plan::Liste { etapes, .. } = &mut plan && etapes.iter().all(|x| matches!(x.etat.as_str(), "completed" | "in_progress")) { for x in etapes { x.etat = "completed".into(); } }
    plan
}
/// Le numéro d'une tâche n'est donné que dans la réponse à `TaskCreate`.
fn numeroter(plan: &mut Plan, b: &Value) {
    let Plan::Liste { etapes, .. } = plan else { return };
    let Some(n) = etapes.iter().position(|x| !x.cle.is_empty() && b["tool_use_id"] == x.cle.as_str()) else { return };
    if b["is_error"].vrai() { etapes.remove(n); } else if let Some(m) = motif!(r"^Task #(\w+)").trouve(premier_texte(&b["content"])) { etapes[n].cle = m.t(1).into(); }
}
/// Les étapes de Codex, comme son serveur les annonce ou comme il les passe à `update_plan`.
pub fn plan_codex(l: &Value) -> Plan {
    Plan::Liste { etapes: l.l().iter().map(|x| Etape { titre: court(x["step"].s(), 120), etat: if x["status"] == "inProgress" { "in_progress".into() } else { x["status"].texte() }, cle: String::new() }).collect(), vieux: false }
}
/// Le journal garde le script entier. Une commande peut citer un exemple de plan
/// ou enregistrer un raccourci sans rapport avec les étapes de l'agent.
fn plan_du_script(s: &str, precedent: Plan) -> Plan {
    let mut debut = None;
    let mut fin = None;
    let mut profondeur = 0;
    for m in motif!(r#""(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`|//[^\n]*|/\*[\s\S]*?\*/|\bupdate_plan\s*\(|[()]"#).toutes(s) {
        match m.tout() {
            t if t.starts_with("update_plan") => { debut = Some(m.fin()); fin = None; profondeur = 1; }
            "(" if profondeur > 0 => profondeur += 1,
            ")" if profondeur > 0 => { profondeur -= 1; if profondeur == 0 { fin = Some(m.debut()); } }
            _ => {}
        }
    }
    let Some(debut) = debut else { return precedent };
    let Some(fin) = fin else { return Plan::Inconnu };
    let argument = &s[debut..fin];
    // Une liste locale peut aussi être passée par son nom, par exemple « { plan } ».
    let liste = if let Some(m) = motif!(r#"^\s*\{\s*["']?plan["']?\s*(?::\s*(\w+)\s*)?[,}]"#).trouve(argument) {
        let nom = m.g(1).unwrap_or("plan");
        let Some(declaration) = motif!(r"\b(?:const|let|var)\s+(\w+)\s*=\s*\[").toutes(&s[..debut]).filter(|d| d.t(1) == nom).last() else { return Plan::Inconnu };
        &s[declaration.fin()..debut]
    } else { argument };
    etapes_du_script(liste).unwrap_or(Plan::Inconnu)
}
/// Ne lire que les étapes écrites en toutes lettres. Une liste calculée reste inconnue.
fn etapes_du_script(s: &str) -> Option<Plan> {
    static ETAPE: LazyLock<js::Motif> = LazyLock::new(|| js::Motif::neuf(&TEXTE_ETAPE.replace('@', TEXTE), ""));
    let l: Vec<Value> = ETAPE.toutes(s).map(|m| { let (a, b) = if m.g(1).is_some() { (m.t(1), m.t(2)) } else { (m.t(4), m.t(3)) }; json!({ "step": en_clair(a), "status": en_clair(b) }) }).collect();
    let nommees = motif!(r#"\bstep["']?\s*[:,}]"#).toutes(s).count();
    (!l.is_empty() && nommees == l.len() && l.iter().all(|x| matches!(x["status"].s(), "pending" | "in_progress" | "completed"))).then(|| plan_codex(&l.into()))
}
/// Un texte de JavaScript, guillemets compris.
const TEXTE: &str = r#"("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\$]|\\.)*`)"#;
const TEXTE_ETAPE: &str = r#"\bstep["']?\s*:\s*@\s*,\s*["']?status["']?\s*:\s*@|\bstatus["']?\s*:\s*@\s*,\s*["']?step["']?\s*:\s*@"#;
fn en_clair(s: &str) -> String {
    let dedans = &s[1..s.len() - 1];
    serde_json::from_str(s).unwrap_or_else(|_| motif!(r"\\(.)").remplace(dedans, |m| if m.t(1) == "n" { " ".into() } else { m.t(1).into() }))
}
impl Plan {
    /// Le compte des étapes, et chacune avec son titre : « fait », « cours » ou « reste ».
    pub fn avancement(&self) -> Value {
        let Plan::Liste { etapes, vieux: false } = self else { return Value::Null };
        if etapes.is_empty() { return Value::Null; }
        let (total, fait) = (etapes.len(), etapes.iter().filter(|x| x.etat == "completed").count());
        let liste: Vec<Value> = etapes.iter().take(ETAPES).enumerate().map(|(i, x)| json!({ "titre": if x.titre.is_empty() { format!("Étape {}", i + 1) } else { x.titre.clone() }, "etat": match x.etat.as_str() { "completed" => "fait", "in_progress" => "cours", _ => "reste" } })).collect();
        // Chercher dans le plan entier, même si la fiche ne détaille que les 40 premières étapes.
        let en_cours = etapes.iter().position(|x| x.etat == "in_progress").map(|i| i + 1);
        json!({ "fait": fait, "total": total, "enCours": en_cours, "pct": arrondi(fait as f64 / total as f64 * 100.), "etapes": liste })
    }
}
const ETAPES: usize = 40; // au-delà, la page ne montre que le compte
/// `Math.round`
pub fn arrondi(x: f64) -> i64 { (x + 0.5).floor() as i64 }
/// Le texte d'un message, ou son premier bloc de texte.
fn premier_texte(c: &Value) -> &str { c.as_str().unwrap_or_else(|| c.l().iter().find(|b| b["type"] == "text").map_or("", |b| b["text"].s())) }
/// Le mode auto de Claude, ou sa sécurité intégrée, a refusé une action. Seuls les refus laissent une trace : un contrôle réussi ne se voit pas.
fn refuse(b: &Value) -> bool { b["is_error"].vrai() && motif!("^(Error: )?Permission for this (action|command) was denied by (the Claude Code auto mode classifier|a built-in Claude Code safety check)").test(premier_texte(&b["content"])) }

#[derive(Clone, Debug)]
pub struct FinClaude {
    pub ts: i64,
    pub action: Action,
    fini: i64, // heure où ce geste s'est terminé, 0 s'il dure encore
    pub modele: String,
    en_cours: Ouverts,
    pub dit: Option<Dit>,
    pub demande: i64,
    pub ctx: i64,
    pub plan: Plan,
    pub tour: i64,   // heure du dernier pas d'une réponse pas encore finie
    pub muette: i64, // heure d'un message resté sans réponse
    pub stoppe: bool, // arrêté par l'utilisateur, sans nouvelle depuis
    pub refus: i64,  // heure de la dernière action refusée
    pub fond: Fond,  // ce qu'il a laissé tourner en arrière-plan
    pub dernier: String, // le numéro de son dernier message : la boîte de l'app le cite
    boite: Option<(String, String)>, // la boîte à boutons qu'il a demandée : numéro de l'appel, question
    pub mots: Vec<Mot>,
}
impl FinClaude {
    /// Un sous-agent de workflow a rendu son résultat : c'est son dernier geste, et rien d'autre ne dit qu'il a fini.
    pub fn rendu(&self) -> bool { self.action.1 == "Utilise StructuredOutput" && self.en_cours.is_empty() }
    pub fn maintenant(&self, now: i64) -> Action { en_ce_moment(&self.action, self.fini, &self.en_cours, now) }
    pub fn attend_equipe(&self, now: i64) -> bool { attend_equipe(&self.maintenant(now), self.fini) }
    pub fn carte(&self) -> Option<String> { self.boite.as_ref().map(|b| b.1.clone()) }
    /// Ce qu'attend une session arrêtée sur toi, d'après son dernier outil. Un autre outil, encore sans résultat, attend ton accord.
    pub fn attendu(&self) -> &'static str {
        if self.action.0 == "attend" { if self.action.1 == PLAN { "plan" } else { "question" } } else if self.en_cours.is_empty() { "question" } else { "accord" }
    }
}
impl Journal for FinClaude {
    fn suffit(&self) -> bool { self.ctx != 0 && self.plan != Plan::Inconnu }
    fn a_chercher(&mut self) -> Option<&mut Plan> { Some(&mut self.plan).filter(|p| **p == Plan::Inconnu) }
    fn touche(l: &[u8]) -> bool {
        let a = |mot| journal::contient(l, mot);
        ["update_plan\"", "wrap_up\"", "\"TaskCreate\"", "\"TaskUpdate\"", "\"TodoWrite\"", "Task #"].into_iter().any(a) || a("\"type\":\"user\"") && !a("\"tool_result\"")
    }
    fn suivre(mut plan: Plan, e: &Value) -> Plan {
        let blocs = e["message"]["content"].l();
        if e["type"] == "assistant" {
            for b in blocs.iter().filter(|b| b["type"] == "tool_use") {
                plan = match b["name"].s() {
                    "mcp__ccd_turn__update_plan" => suivre_plan(plan, &b["input"]),
                    "mcp__ccd_turn__wrap_up" => clore(plan),
                    n @ ("TaskCreate" | "TaskUpdate" | "TodoWrite") => suivre_taches(plan, n, b["id"].s(), &b["input"]),
                    _ => plan,
                };
            }
        } else if e["type"] == "user" {
            let mut resultat = false;
            for b in blocs.iter().filter(|b| b["type"] == "tool_result") { resultat = true; numeroter(&mut plan, b); }
            if !resultat && !journal::du_systeme(e) && let Plan::Liste { vieux, .. } = &mut plan { *vieux = true; }
        }
        plan
    }
    fn analyser(evts: &[Value], complet: bool, prec: Option<&Self>) -> Option<Self> {
        let mut f = prec.cloned().unwrap_or_else(|| FinClaude { ts: 0, action: ("", String::new()), fini: 0, modele: String::new(), en_cours: vec![], dit: None, demande: 0, ctx: 0, plan: if complet { Plan::Aucun } else { Plan::Inconnu }, tour: 0, muette: 0, stoppe: false, refus: 0, fond: Fond::default(), dernier: String::new(), boite: None, mots: vec![] });
        for e in evts {
            let t = journal::heure(e);
            if t != 0 { f.ts = f.ts.max(t); }
            let t = if t != 0 { t } else { f.ts };
            f.fond.suivre(e, t);
            f.plan = Self::suivre(f.plan, e);
            let (m, sorte) = (&e["message"], e["type"].s());
            let c = &m["content"];
            if sorte == "assistant" {
                f.dernier = e["uuid"].texte();
                let s = m["stop_reason"].s();
                f.tour = if matches!(s, "" | "tool_use" | "pause_turn") { t } else { 0 };
                (f.muette, f.stoppe) = (0, false);
                let modele = m["model"].s();
                if !modele.is_empty() && !modele.starts_with('<') {
                    f.modele = modele.into();
                    let u = &m["usage"];
                    let n: i64 = ["input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens", "output_tokens"].iter().map(|k| u[k].n()).sum();
                    if n != 0 { f.ctx = n; }
                }
                for b in c.l() {
                    match b["type"].s() {
                        "tool_use" => {
                            let geste = (!rangement(b["name"].s())).then(|| action_claude(b["name"].s(), &b["input"]));
                            let vrai = geste.is_some();
                            f.en_cours.push((b["id"].texte(), geste));
                            if vrai { (f.action, f.fini) = (ouvert(&f.en_cours).cloned().unwrap_or_else(reflechit), 0); } else if f.action.0.is_empty() { f.action = reflechit(); }
                            noter(&mut f.mots, b["name"].s(), &b["id"], &b["input"], t);
                            if cartes::est_boite(b["name"].s()) { f.boite = cartes::boite(&b["input"]).map(|q| (b["id"].texte(), q)); }
                        }
                        "text" => {
                            // Écrit au journal une fois fini : en plein travail, il prépare déjà la suite.
                            (f.action, f.fini) = if f.tour != 0 { (("parle", "Donne des nouvelles".into()), t) } else { (("parle", "Rédige sa réponse".into()), 0) };
                            if !js::net(b["text"].s()).is_empty() { f.dit = Some(Dit { t, texte: b["text"].s().into(), panne: e["isApiErrorMessage"].vrai() }); }
                        }
                        "thinking" => (f.action, f.fini) = (reflechit(), 0),
                        _ => {}
                    }
                }
            } else if e["subtype"] == "compact_boundary" {
                let n = e["compactMetadata"]["postTokens"].n();
                if n != 0 { f.ctx = n; }
            } else if sorte == "user" {
                let mut resultat = false;
                for b in c.l().iter().filter(|b| b["type"] == "tool_result") {
                    let id = b["tool_use_id"].texte();
                    let vrai = f.en_cours.iter().any(|x| x.0 == id && x.1.is_some());
                    f.en_cours.retain(|x| x.0 != id);
                    if let Some(a) = ouvert(&f.en_cours) { (f.action, f.fini) = (a.clone(), 0); } else if vrai { f.fini = t; }
                    resultat = true;
                    if refuse(b) { f.refus = t; }
                    if f.boite.as_ref().is_some_and(|x| b["tool_use_id"] == x.0.as_str()) && cartes::pas_montree(b) { f.boite = None; }
                }
                if !resultat { f.boite = None; } // un nouveau tour commence
                if !resultat && !e["isMeta"].vrai() {
                    f.en_cours.clear(); // un geste coupé ne rendra jamais rien
                    let quoi = if e["origin"]["kind"] == "task-notification" { "Lit un résultat" } else if e["isCompactSummary"].vrai() { "Réfléchit" } else { "Lit ton message" };
                    (f.action, f.fini) = (("pense", quoi.into()), t);
                    (f.demande, f.muette) = (t, t);
                    f.stoppe = premier_texte(c).starts_with("[Request interrupted");
                    if f.stoppe { (f.tour, f.muette) = (0, 0); } // arrêté par l'utilisateur : rien à lui apprendre
                } else if f.action.0 == "attend" && ouvert(&f.en_cours).is_none() || !resultat && f.action.0 == "parle" { (f.action, f.fini) = (reflechit(), 0); } // sa question a sa réponse, ou un autre agent le relance
            }
        }
        (!f.action.0.is_empty()).then_some(f)
    }
}
/// Le journal d'Antigravity se lit comme celui de Claude, une fois traduit.
#[derive(Clone, Debug)]
pub struct FinAntigravity(pub FinClaude);
impl Journal for FinAntigravity {
    fn suffit(&self) -> bool { self.0.suffit() }
    fn a_chercher(&mut self) -> Option<&mut Plan> { self.0.a_chercher() }
    fn touche(l: &[u8]) -> bool { journal::contient(l, "update_steps") || journal::contient(l, "USER_INPUT") }
    fn suivre(plan: Plan, e: &Value) -> Plan { antigravity::traduire(e, "").iter().fold(plan, FinClaude::suivre) }
    fn analyser(evts: &[Value], complet: bool, prec: Option<&Self>) -> Option<Self> {
        let evts: Vec<Value> = evts.iter().flat_map(|e| antigravity::traduire(e, "")).collect();
        FinClaude::analyser(&evts, complet, prec.map(|p| &p.0)).map(FinAntigravity)
    }
}

// ---------- Codex ----------
#[derive(Clone, Debug)]
pub struct FinCodex {
    pub ts: i64,
    action_vue: Option<Action>,
    pub action: Action,
    fini: i64, // comme chez Claude
    en_cours: Ouverts,
    pub debut: i64,
    pub fin: i64,
    appel: Option<(Value, String)>, // la question posée, pas encore rendue
    cartes: Vec<(String, Dit)>, // celles qui ne l'arrêtent pas, encore sans réponse : numéro de l'appel, question
    pub dit: Option<Dit>,
    pub ctx: i64,
    pub limite: i64,
    pub quota: Option<Value>,
    pub arret: i64,
    pub stoppe: bool, // comme chez Claude
    pub plan: Plan,
    complet: bool,
    pub en_tour: bool,
    pub outil: i64, // heure du dernier outil d'extension rendu
    pub mots: Vec<Mot>,
}
/// Codex passe presque tout par un script. S'il ne se sert que d'un outil, on dit lequel ; rien à montrer pour sa liste d'étapes.
fn action_script(s: &str) -> Option<Action> {
    let mut l: Vec<String> = vec![];
    for m in motif!(r"\btools\.(\w+)").toutes(s) { if !l.iter().any(|x| x == m.t(1)) { l.push(m.t(1).into()); } }
    let (raccourci, etapes) = (motif!(r"\beval\(").test(s), l.iter().any(|x| x == "update_plan")); // raccourci : un script gardé plus tôt, dont on ne sait rien
    l.retain(|x| x != "update_plan");
    if !l.iter().any(|x| x == "exec_command") && let Some(m) = motif!(r"\*\*\* (?:Update|Add) File: ([^\r\n`]+)").trouve(s) { return Some(("code", format!("Écrit {}", js::nom_de(m.t(1).trim())))); }
    Some(match l.as_slice() {
        _ if raccourci => ("terminal", "Lance des commandes".into()),
        [] if etapes => return None,
        [x] => match x.as_str() {
            "write_stdin" if motif!(r#"\bchars\s*:\s*(?:""|''|``)"#).test(s) => ("cafe", "Attend la fin d'une commande".into()),
            "apply_patch" => ("code", "Modifie des fichiers".into()),
            "web__run" => ("web", "Cherche sur le web".into()),
            "view_image" => ("lit", "Regarde une image".into()),
            x if x.starts_with("image_gen") => ("outil", "Crée une image".into()),
            x if x.starts_with("mcp__") => action_claude(x, &Value::Null),
            _ => ("terminal", "Lance des commandes".into()),
        },
        _ => ("terminal", "Lance des commandes".into()),
    })
}
impl FinCodex {
    pub fn maintenant(&self, now: i64) -> Action { en_ce_moment(&self.action, self.fini, &self.en_cours, now) }
    pub fn attend_equipe(&self, now: i64) -> bool { attend_equipe(&self.maintenant(now), self.fini) }
    pub fn question(&self) -> Option<&str> { self.appel.as_ref().filter(|a| a.0.vrai()).map(|a| a.1.as_str()).or_else(|| self.carte().map(|c| c.texte.as_str())) }
    pub fn carte(&self) -> Option<&Dit> { self.cartes.last().map(|c| &c.1) }
}
impl Journal for FinCodex {
    fn suffit(&self) -> bool { self.ctx != 0 && (self.fin != 0 || self.plan != Plan::Inconnu) }
    fn a_chercher(&mut self) -> Option<&mut Plan> { let fini = self.fin != 0; Some(&mut self.plan).filter(|p| !fini && **p == Plan::Inconnu) }
    fn touche(l: &[u8]) -> bool { journal::contient(l, "update_plan") || journal::contient(l, "\"task_started\"") }
    fn suivre(plan: Plan, e: &Value) -> Plan {
        let p = &e["payload"];
        match p["type"].s() {
            "task_started" => Plan::Aucun,
            "function_call" | "custom_tool_call" if p["name"] == "update_plan" => js::json(p["arguments"].s().as_bytes()).map_or(Plan::Inconnu, |a| plan_codex(&a["plan"])),
            "function_call" | "custom_tool_call" if p["input"].s().contains("update_plan") => plan_du_script(p["input"].s(), plan),
            _ => plan,
        }
    }
    fn analyser(evts: &[Value], complet: bool, prec: Option<&Self>) -> Option<Self> {
        let mut f = prec.cloned().unwrap_or_else(|| FinCodex { ts: 0, action_vue: None, action: ("", String::new()), fini: 0, en_cours: vec![], debut: 0, fin: 0, appel: None, cartes: vec![], dit: None, ctx: 0, limite: 0, quota: None, arret: 0, stoppe: false, plan: if complet { Plan::Aucun } else { Plan::Inconnu }, complet, en_tour: false, outil: 0, mots: vec![] });
        // fini : l'heure du geste, si le journal ne l'écrit qu'une fois terminé
        let pose = |f: &mut FinCodex, genre, s: &str, fini: i64| (f.action_vue, f.fini) = (Some((genre, s.to_string())), fini);
        let lance = |f: &mut FinCodex, p: &Value, genre, s: &str| { f.en_cours.push((p["call_id"].texte(), Some((genre, s.to_string())))); (f.action_vue, f.fini) = (Some((genre, s.to_string())), 0); };
        for e in evts {
            let t = journal::heure(e);
            let t = if t != 0 { t } else { f.ts };
            f.ts = f.ts.max(t);
            f.plan = Self::suivre(f.plan, e);
            let (p, sorte) = (&e["payload"], e["payload"]["type"].s());
            let it = &p["item"];
            if !f.cartes.is_empty() && (it["type"] == "UserMessage" || sorte == "message" && p["role"] == "user") { // ta réponse ferme sa carte, un autre message de toi les ferme toutes
                let l = if it.is_object() { &it["content"] } else { &p["content"] };
                let texte = l.l().iter().map(|c| c["text"].s()).collect::<Vec<_>>().join("\n");
                if cartes::est_reponse(&texte) { f.cartes.retain(|c| !texte.contains(&c.0)); } else if it.is_object() { f.cartes.clear(); }
            }
            match sorte {
                "token_count" => {
                    if let Some(q) = quota_codex(&p["rate_limits"], t) { f.quota = Some(q); }
                    let i = &p["info"];
                    if i["model_context_window"].vrai() && i["last_token_usage"]["total_tokens"].vrai() { (f.ctx, f.limite) = (i["last_token_usage"]["total_tokens"].n(), i["model_context_window"].n()); }
                }
                "task_started" => { (f.debut, f.fin, f.appel, f.dit, f.arret, f.stoppe) = (t, 0, None, None, 0, false); f.cartes.clear(); f.en_cours.clear(); pose(&mut f, "pense", "Lit ton message", t); }
                "task_complete" | "turn_aborted" | "turn_complete" => {
                    (f.fin, f.appel) = (t, None);
                    f.en_cours.clear();
                    if sorte == "turn_aborted" { f.stoppe = p["reason"] == "interrupted"; if f.stoppe { f.dit = None; f.cartes.clear(); } else { f.arret = t } } // « interrupted » : arrêté par l'utilisateur, rien à lui apprendre
                }
                "message" if p["role"] == "assistant" => {
                    let texte = p["content"].l().iter().map(|c| c["text"].s()).collect::<Vec<_>>().join("\n");
                    if !js::net(&texte).is_empty() { f.dit = Some(Dit { t, texte, panne: false }); }
                }
                "function_call" | "custom_tool_call" => {
                    noter(&mut f.mots, p["name"].s(), &p["call_id"], &p["arguments"], t); match p["name"].s() {
                    n if cartes::sans_attendre(n) => {
                        f.cartes.push((p["call_id"].texte(), Dit { t, texte: resume(&questions(&p["arguments"]), 220), panne: false }));
                    }
                    n if n.contains("request_user_input") => f.appel = Some((p["call_id"].clone(), resume(&questions(&p["arguments"]), 90))),
                    n if n.contains("spawn_agent") => lance(&mut f, p, "equipe", "Lance un sous-agent"),
                    n if n.contains("send_message") || n.contains("followup") => lance(&mut f, p, "equipe", "Parle à son équipe"),
                    "wait" | "sleep" => lance(&mut f, p, "cafe", "Attend la fin d'une commande"),
                    n if n.starts_with("wait") => lance(&mut f, p, "equipe", ATTEND_EQUIPE),
                    "update_plan" => {}
                    "exec" => if let Some((genre, s)) = action_script(p["input"].s()) { lance(&mut f, p, genre, &s); },
                    _ => lance(&mut f, p, "terminal", "Lance des commandes"),
                } }
                s if s.ends_with("_call_output") => {
                    if let Some(i) = f.en_cours.iter().position(|x| p["call_id"] == x.0.as_str()) {
                        f.en_cours.remove(i);
                        if let Some(a) = ouvert(&f.en_cours) { (f.action_vue, f.fini) = (Some(a.clone()), 0); } else { f.fini = t; }
                    }
                    if f.appel.as_ref().is_some_and(|a| a.0 == p["call_id"]) { f.appel = None; }
                    if !f.cartes.is_empty() && !cartes::acceptee(p) { f.cartes.retain(|c| p["call_id"] != c.0.as_str()); }
                }
                s => match it["type"].s() {
                    _ if s == "reasoning" => pose(&mut f, "pense", "Réfléchit", 0),
                    "Reasoning" => pose(&mut f, "pense", "Réfléchit", 0),
                    "AgentMessage" => pose(&mut f, "parle", "Donne des nouvelles", t),
                    "FileChange" => {
                        let c = &it["changes"];
                        let n = match c { Value::Array(l) => l.first().map_or(String::new(), |x| fichier_de(&x["path"])), Value::Object(o) => o.keys().next().map_or(String::new(), |k| js::nom_de(k).into()), _ => String::new() };
                        pose(&mut f, "code", &if n.is_empty() { "Modifie des fichiers".into() } else { format!("Écrit {n}") }, t);
                    }
                    "WebSearch" => pose(&mut f, "web", "Cherche sur le web", t),
                    "McpToolCall" => { if s == "item_completed" { f.outil = t; } let o = if it["tool"].vrai() { it["tool"].texte() } else { "un outil".into() }; pose(&mut f, "outil", &court(&format!("Utilise {}", o.replace('_', " ")), 90), if s == "item_completed" { t } else { 0 }); }
                    _ => {}
                },
            }
        }
        if f.action_vue.is_none() && f.fin == 0 && !f.complet { return None; }
        f.en_tour = f.fin == 0 && (f.debut > 0 || !f.complet);
        f.action = f.action_vue.clone().unwrap_or_else(reflechit);
        f.action_vue = Some(f.action.clone());
        Some(f)
    }
}

#[cfg(test)]
mod essais {
    use super::*;
    #[test]
    fn les_etapes_gardent_leur_titre_et_avancent() {
        let p = suivre_plan(Plan::Aucun, &json!({ "items": [{ "content": "Lire", "status": "in_progress" }, { "content": "Écrire" }, { "status": "pending" }] }));
        let vu = |p: &Plan| p.avancement()["etapes"].l().iter().map(|e| format!("{} {}", e["titre"].s(), e["etat"].s())).collect::<Vec<_>>();
        assert_eq!(vu(&p), ["Lire cours", "Écrire reste", "Étape 3 reste"]);
        let p = suivre_plan(p, &json!({ "advance": true }));
        assert_eq!(vu(&p), ["Lire fait", "Écrire cours", "Étape 3 reste"]);
        let p = suivre_plan(p, &json!({ "done": [2, 9], "start": 3 }));
        assert_eq!((vu(&p), p.avancement()["fait"].n(), p.avancement()["pct"].n()), (vec!["Lire fait".into(), "Écrire fait".into(), "Étape 3 cours".into()], 2, 67));
        let Plan::Liste { etapes, .. } = p else { panic!() };
        assert!(Plan::Liste { etapes, vieux: true }.avancement().is_null()); // ton message l'a périmée
    }
    fn vues(p: &Plan) -> Vec<String> { p.avancement()["etapes"].l().iter().map(|e| format!("{} {}", e["titre"].s(), e["etat"].s())).collect() }
    #[test]
    fn claude_sans_son_app_tient_aussi_sa_liste() {
        let outil = |id: &str, nom: &str, i: Value| json!({ "type": "assistant", "message": { "content": [{ "type": "tool_use", "id": id, "name": nom, "input": i }] } });
        let rendu = |id: &str, s: &str| json!({ "type": "user", "message": { "content": [{ "type": "tool_result", "tool_use_id": id, "content": s }] } });
        let moi = || json!({ "type": "user", "message": { "content": "Vas-y" } });
        let mut l = vec![moi(), outil("a", "TaskCreate", json!({ "subject": "Lire" })), outil("b", "TaskCreate", json!({ "subject": "Écrire" })), rendu("a", "Task #1 created successfully: Lire"), rendu("b", "Task #2 created successfully: Écrire"),
            outil("c", "TaskUpdate", json!({ "taskId": "1", "status": "completed" })), outil("d", "TaskUpdate", json!({ "taskId": "2", "status": "in_progress" }))];
        let lu = |l: &[Value]| FinClaude::analyser(l, true, None).unwrap().plan;
        assert_eq!(vues(&lu(&l)), ["Lire fait", "Écrire cours"]);
        l.extend([moi()]);
        assert!(lu(&l).avancement().is_null(), "ton message la périme");
        l.extend([outil("e", "TaskUpdate", json!({ "taskId": "2", "status": "completed" })), outil("f", "TaskCreate", json!({ "subject": "Autre" }))]);
        assert_eq!(vues(&lu(&l)), ["Autre reste"], "tout était fini : une autre liste");
        assert!(FinClaude::analyser(&l[5..7], false, None).unwrap().plan == Plan::Inconnu, "le début de la liste est plus haut");
        assert_eq!(vues(&lu(&[outil("t", "TodoWrite", json!({ "todos": [{ "content": "Lire", "status": "in_progress" }] }))])), ["Lire cours"]);
    }
    /// Des captures d'écran repoussent vite sa liste à des dizaines de mégaoctets de la fin.
    #[test]
    fn une_liste_loin_de_la_fin_se_retrouve_au_demarrage() {
        let outil = |id: &str, nom: &str, i: Value| json!({ "type": "assistant", "message": { "content": [{ "type": "tool_use", "id": id, "name": nom, "input": i }] } }).to_string();
        let rendu = |id: &str, s: &str| json!({ "type": "user", "message": { "content": [{ "type": "tool_result", "tool_use_id": id, "content": s }] } }).to_string();
        let moi = || json!({ "type": "user", "message": { "content": "Vas-y" } }).to_string();
        let etapes = |i: Value| outil("p", "mcp__ccd_turn__update_plan", i);
        let image = || rendu("i", &"x".repeat(3 << 20)); // plus longue que ce qu'on lit d'abord, et à cheval sur les morceaux
        let dossier = std::env::temp_dir().join(format!("bureau-liste-{}", std::process::id()));
        std::fs::create_dir_all(&dossier).unwrap();
        let f = dossier.join("j.jsonl");
        let ecrire = |l: &[String]| std::fs::write(&f, l.join("\n") + "\n").unwrap();
        let lire = |c: &mut Cache<FinClaude>| vues(&c.lire_fin(f.to_str().unwrap()).unwrap().plan);
        let liste = || etapes(json!({ "items": [{ "content": "Lire", "status": "in_progress" }, { "content": "Écrire" }, { "content": "Essayer" }] }));
        let mut l = vec![moi(), etapes(json!({ "items": [{ "content": "Vieille", "status": "in_progress" }] })), image(), moi(), liste(), image(), image(), etapes(json!({ "advance": true })), image(), image(), outil("b", "Bash", json!({}))];
        ecrire(&l);
        let mut suivi = Cache::default();
        assert_eq!(lire(&mut suivi), ["Lire fait", "Écrire cours", "Essayer reste"], "le début est à 12 Mo");
        l.extend([image(), image(), etapes(json!({ "advance": true })), outil("c", "Bash", json!({}))]);
        ecrire(&l);
        let attendu = ["Lire fait", "Écrire fait", "Essayer cours"];
        assert_eq!(lire(&mut suivi), attendu, "6 Mo ajoutés d'un coup");
        assert_eq!(lire(&mut Cache::default()), attendu, "la fin avance une liste écrite plus haut");
        l.extend([image(), image(), moi(), outil("d", "Bash", json!({}))]);
        ecrire(&l);
        assert!(lire(&mut Cache::default()).is_empty(), "ton message la périme toujours");
        l.extend([etapes(json!({ "done": [3] })), outil("e", "Bash", json!({}))]);
        ecrire(&l);
        assert_eq!(lire(&mut Cache::default()), ["Lire fait", "Écrire fait", "Essayer fait"], "il y retouche après ton message");
        ecrire(&[moi(), outil("a", "TaskCreate", json!({ "subject": "Un" })), rendu("a", "Task #7 created successfully: Un"), image(), image(), outil("u", "TaskUpdate", json!({ "taskId": "7", "status": "in_progress" }))]);
        assert_eq!(lire(&mut Cache::default()), ["Un cours"], "dans un terminal aussi");
        ecrire(&[moi(), image(), image(), outil("b", "Bash", json!({}))]);
        assert!(lire(&mut Cache::default()).is_empty(), "aucune liste, rien à montrer");
        let codex = |t: &str, p: Value| { let mut p = p; p["type"] = t.into(); json!({ "type": "event_msg", "payload": p }).to_string() };
        ecrire(&[codex("task_started", json!({})), codex("custom_tool_call", json!({ "name": "exec", "input": "tools.update_plan({plan:[{step:\"Lire\",status:\"completed\"}]})" })), codex("function_call_output", json!({ "output": "x".repeat(6 << 20) })), codex("reasoning", json!({}))]);
        assert_eq!(vues(&Cache::<FinCodex>::default().lire_fin(f.to_str().unwrap()).unwrap().plan), ["Lire fait"], "Codex aussi");
        let _ = std::fs::remove_dir_all(&dossier);
    }
    /// Relancé par la fin d'un travail après avoir bouclé, il affichait encore « 2/3 ».
    #[test]
    fn boucler_le_tour_coche_la_derniere_etape() {
        let outil = |nom: &str, i: Value| json!({ "type": "assistant", "message": { "stop_reason": "tool_use", "content": [{ "type": "tool_use", "id": "p", "name": format!("mcp__ccd_turn__{nom}"), "input": i }] } });
        let liste = || outil("update_plan", json!({ "items": [{ "content": "Lire", "status": "completed" }, { "content": "Écrire", "status": "in_progress" }, { "content": "Essayer", "status": "pending" }] }));
        let (moi, reveil) = (json!({ "type": "user", "message": { "content": "Vas-y" } }), json!({ "type": "user", "origin": { "kind": "task-notification" }, "message": { "content": "<task-notification>" } }));
        let (avance, boucle) = (outil("update_plan", json!({ "advance": true })), outil("wrap_up", json!({ "recap": "Prêt." })));
        let compte = |l: &[Value]| { let a = FinClaude::analyser(l, true, None).unwrap().plan.avancement(); (a["fait"].n(), a["total"].n()) };
        assert_eq!(compte(&[moi.clone(), liste(), avance.clone(), boucle.clone(), reveil.clone()]), (3, 3));
        assert_eq!(compte(&[moi.clone(), liste(), boucle.clone(), reveil]), (1, 3), "il en reste à faire : il n'a pas tout fini");
        assert!(FinClaude::analyser(&[boucle.clone()], false, None).unwrap().plan == Plan::Inconnu, "le début de la liste est plus haut");
        assert!(FinClaude::analyser(&[moi.clone(), liste(), avance, moi, boucle], true, None).unwrap().plan.avancement().is_null(), "ton message l'a périmée");
        assert!(FinClaude::touche(outil("wrap_up", json!({})).to_string().as_bytes()), "retrouvé aussi loin de la fin");
    }
    fn a(s: i64) -> String { format!("2027-01-15T08:{:02}:{:02}.000Z", s / 60, s % 60) }
    #[test]
    fn claude_montre_le_geste_qui_tourne_encore() {
        let l = |id: &str, t: i64, c: Value| json!({ "type": "assistant", "timestamp": a(t), "message": { "id": id, "stop_reason": "tool_use", "content": c } });
        let outil = |id: &str, nom: &str, i: Value| json!([{ "type": "tool_use", "id": id, "name": nom, "input": i }]);
        let rendu = |id: &str, t: i64| json!({ "type": "user", "timestamp": a(t), "message": { "content": [{ "type": "tool_result", "tool_use_id": id, "content": "ok" }] } });
        let base = js::date(&a(0));
        let vu = |e: &[Value], s: i64| FinClaude::analyser(e, true, None).unwrap().maintenant(base + s * 1000).1;
        let mut e = vec![l("m", 0, outil("a", "Bash", json!({ "command": "cargo build", "description": "Compile le moteur" }))), l("m", 0, outil("b", "Read", json!({ "file_path": "c:\\x\\a.js" }))), l("m", 0, outil("c", "mcp__ccd_turn__update_plan", json!({ "advance": true })))];
        assert_eq!(vu(&e, 1), "Lit a.js", "sa liste d'étapes ne cache pas le vrai geste");
        e.extend([rendu("b", 1), rendu("c", 1)]);
        assert_eq!(vu(&e, 300), "Compile le moteur", "la lecture est finie, la compilation dure encore");
        e.push(rendu("a", 300));
        assert_eq!((vu(&e, 302), vu(&e, 306)), ("Compile le moteur".into(), "Réfléchit".into()), "une fois finie, elle ne reste que quelques secondes");
        e.push(l("n", 310, json!([{ "type": "text", "text": "Ça compile." }])));
        assert_eq!((vu(&e, 311), vu(&e, 320)), ("Donne des nouvelles".into(), "Réfléchit".into()));
        e.push(l("n", 321, outil("d", "AskUserQuestion", json!({ "questions": [{ "question": "Laquelle ?" }] }))));
        e.push(l("n", 321, outil("e", "Read", json!({ "file_path": "b.js" }))));
        assert_eq!(FinClaude::analyser(&e, true, None).unwrap().maintenant(base + 400_000).0, "attend", "une question ouverte passe avant");
        let suite = FinClaude::analyser(&e[3..], true, FinClaude::analyser(&e[..3], true, None).as_ref()).unwrap(); // lu en deux fois
        assert_eq!(suite.maintenant(base + 400_000).0, "attend");
    }
    #[test]
    fn deleguer_n_est_attendre_que_si_l_equipe_le_retient() {
        let base = js::date(&a(0));
        let e = |t: i64, sorte: &str, c: Value| json!({ "type": sorte, "timestamp": a(t), "message": { "id": "m", "stop_reason": "tool_use", "content": [c] } });
        let mut l = vec![e(0, "assistant", json!({ "type": "tool_use", "id": "a", "name": "Agent", "input": { "description": "Relire" } }))];
        let claude = |l: &[Value], s: i64| FinClaude::analyser(l, true, None).unwrap().attend_equipe(base + s * 1000);
        assert!(claude(&l, 1) && claude(&l, 300), "il attend le résultat de son sous-agent");
        l.push(e(2, "user", json!({ "type": "tool_result", "tool_use_id": "a", "content": "Lancé en arrière-plan" })));
        assert!(!claude(&l, 3) && !claude(&l, 60), "l'équipe tourne en arrière-plan, lui continue");
        let codex = |nom: &str| FinCodex::analyser(&[json!({ "type": "event_msg", "timestamp": a(0), "payload": { "type": "task_started" } }), json!({ "type": "response_item", "timestamp": a(1), "payload": { "type": "function_call", "name": nom, "call_id": "c", "arguments": "{}" } })], true, None).unwrap().attend_equipe(base + 60_000);
        assert_eq!(["wait_agent", "spawn_agent", "wait"].map(codex), [true, false, false]);
    }
    #[test]
    fn claude_ne_lit_ton_message_que_si_tu_as_ecrit() {
        let lu = |e: Value| FinClaude::analyser(&[e], true, None).unwrap().action.1;
        assert_eq!(lu(json!({ "type": "user", "message": { "content": "Vas-y" } })), "Lit ton message");
        assert_eq!(lu(json!({ "type": "user", "origin": { "kind": "task-notification" }, "message": { "content": "<task-notification><task-id>x</task-id></task-notification>" } })), "Lit un résultat");
        assert_eq!(lu(json!({ "type": "user", "isCompactSummary": true, "message": { "content": "Résumé" } })), "Réfléchit");
    }
    #[test]
    fn un_arret_voulu_se_lit_et_s_oublie_a_la_reprise() {
        let claude = |e: &[Value]| FinClaude::analyser(e, true, None).unwrap().stoppe;
        let moi = |s: &str| json!({ "type": "user", "timestamp": a(9), "message": { "content": [{ "type": "text", "text": s }] } });
        let (outil, texte) = (json!({ "type": "assistant", "timestamp": a(1), "message": { "stop_reason": "tool_use", "content": [{ "type": "tool_use", "id": "t", "name": "Bash", "input": {} }] } }), json!({ "type": "assistant", "timestamp": a(10), "message": { "stop_reason": "end_turn", "content": [{ "type": "text", "text": "Fait." }] } }));
        for s in ["[Request interrupted by user]", "[Request interrupted by user for tool use]"] {
            assert!(claude(&[outil.clone(), moi(s)]));
            assert!(claude(&[outil.clone(), moi(s), json!({ "type": "queue-operation", "timestamp": a(9), "content": "<task-notification>" })]), "une simple nouvelle ne le relance pas");
            assert!(!claude(&[outil.clone(), moi(s), moi("Reprends")]));
            assert!(!claude(&[outil.clone(), moi(s), texte.clone()]));
        }
        assert!(!claude(&[outil]));
        let e = |sorte: &str, raison: &str| json!({ "timestamp": a(1), "payload": { "type": sorte, "reason": raison } });
        let codex = |l: &[Value]| FinCodex::analyser(l, true, None).unwrap().stoppe;
        assert!(codex(&[e("task_started", ""), e("turn_aborted", "interrupted")]));
        assert!(!codex(&[e("task_started", ""), e("turn_aborted", "budget_limited")]));
        assert!(!codex(&[e("task_started", ""), e("turn_aborted", "interrupted"), e("task_started", "")]));
    }
    #[test]
    fn codex_dit_ce_que_fait_son_script() {
        let base = js::date(&a(0));
        let e = |s: i64, p: Value| json!({ "type": "response_item", "timestamp": a(s), "payload": p });
        let script = |s: &str| e(1, json!({ "type": "custom_tool_call", "name": "exec", "call_id": "c", "input": s }));
        let tour = e(0, json!({ "type": "task_started" }));
        let vu = |l: &[Value], s: i64| FinCodex::analyser(l, true, None).unwrap().maintenant(base + s * 1000).1;
        for (s, attendu) in [
            (r#"text(await tools.exec_command({cmd:"dir"}))"#, "Lance des commandes"), (r#"await eval(load("run"))(`dir`)"#, "Lance des commandes"),
            (r#"text(await tools.write_stdin({session_id:5,chars:"",yield_time_ms:50000}))"#, "Attend la fin d'une commande"),
            ("await tools.apply_patch(`*** Begin Patch\n*** Update File: src/a.js\n@@`)", "Écrit a.js"),
            (r#"await tools.web__run({q:"x"})"#, "Cherche sur le web"), (r#"await tools.view_image({path:"a.png"})"#, "Regarde une image"),
            (r#"await tools.update_plan({plan:[{step:"A",status:"pending"}]})"#, "Réfléchit"),
        ] { assert_eq!(vu(&[tour.clone(), script(s)], 60), attendu, "{s}"); }
        let l = [tour.clone(), script(r#"tools.exec_command({cmd:"dir"})"#), e(100, json!({ "type": "custom_tool_call_output", "call_id": "c", "output": "ok" }))];
        assert_eq!((vu(&l, 102), vu(&l, 110)), ("Lance des commandes".into(), "Réfléchit".into()), "rien ne tourne plus");
    }
    #[test]
    fn codex_numerote_aussi_les_etapes_hors_apercu() {
        let mut liste = vec![json!({"step":"Test","status":"pending"}); ETAPES + 2];
        liste[ETAPES]["status"] = "inProgress".into();
        let av = plan_codex(&liste.into()).avancement();
        assert_eq!(av["etapes"].l().len(), ETAPES);
        assert_eq!(av["enCours"], ETAPES + 1);
        assert_eq!(av["fait"], 0);
    }
    #[test]
    fn codex_avance_meme_si_le_script_fait_autre_chose() {
        let script = |s: &str| json!({"payload": {"type": "custom_tool_call", "name": "exec", "input": s}});
        let lire = |s: &str, avant: Option<&FinCodex>| FinCodex::analyser(&[script(s)], true, avant).unwrap();
        let debut = lire(r#"await tools.update_plan({plan:[{step:"Lire",status:"in_progress"},{step:"Tester",status:"pending"}]})"#, None);
        let suite = lire(r#"text(await tools.update_plan({plan:[{step:"Lire",status:"completed"},{step:"Tester (PC)",status:"in_progress"}]}))
            store("dossier","tests"); await tools.exec_command({cmd:"dir"})"#, Some(&debut));
        assert_eq!(vues(&suite.plan), ["Lire fait", "Tester (PC) cours"]);
        let exemple = lire(r#"await tools.exec_command({cmd:"chercher update_plan("})"#, Some(&suite));
        assert_eq!(exemple.plan, suite.plan, "une recherche ne change pas la liste");
        let fin = lire(r#"store("dossier","tests"); await tools.update_plan({plan:[{step:"Lire",status:"completed"},{step:"Tester (PC)",status:"completed"}]})"#, Some(&suite));
        assert_eq!(fin.plan.avancement()["pct"], 100);
        let calcul = lire(r#"await tools.update_plan({plan:load("etapes")}); store("autre", [{step:"X",status:"completed"}])"#, Some(&suite));
        assert!(calcul.plan.avancement().is_null(), "ne pas inventer une progression quand le plan est calculé");
    }
    #[test]
    fn codex_tient_sa_liste_dans_un_script() {
        let script = |s: &str| json!({ "type": "response_item", "payload": { "type": "custom_tool_call", "name": "exec", "call_id": "c", "input": s } });
        let tour = json!({ "type": "event_msg", "payload": { "type": "task_started" } });
        let lu = |s: &str| vues(&FinCodex::analyser(&[tour.clone(), script(s)], true, None).unwrap().plan);
        let attendu = ["Lire l'heure fait", "Écrire cours"];
        assert_eq!(lu(r#"await tools.update_plan({plan:[{step:"Lire l'heure",status:"completed"},{step:"Écrire",status:"in_progress"}]});"#), attendu);
        assert_eq!(lu(r#"const plan = [{ "status": 'completed', "step": 'Lire l\'heure' }, { step: `Écrire`, status: "in_progress" }]; await tools.update_plan({ plan })"#), attendu);
        assert_eq!(lu(r#"await tools.update_plan({plan:[{step:"A",status:"pending"}]}); await tools.update_plan({plan:[{step:"B",status:"completed"}]})"#), ["B fait"]);
        assert_eq!(lu(r#"const liste = [{step:"A",status:"completed"}]; await tools.update_plan ({plan:liste})"#), ["A fait"]);
        assert_eq!(lu(r#"await tools.update_plan({plan:[{step:"Lire le plan",status:"completed"}]})"#), ["Lire le plan fait"]);
        for s in [r#"tools.update_plan({plan:l.map((step,j)=>({step,status:j<i?"completed":"pending"}))})"#, r#"tools.update_plan({plan:[{step:"A",status:"pending"},{step:nom,status:"pending"}]})"#, r#"store("p","tools.update_plan({plan:[{step:'A',status:'pending'}]})");await eval(load("p"))"#, "tools.exec_command({cmd:'dir'})"] { assert!(lu(s).is_empty(), "{s}"); }
        assert!(FinCodex::analyser(&[script(r#"tools.update_plan({plan:[{step:"A",status:"pending"}]})"#), tour.clone()], true, None).unwrap().plan.avancement().is_null(), "une nouvelle demande la périme");
    }
}
