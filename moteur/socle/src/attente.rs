//! Ce qu'un agent Claude attend après avoir rendu la main : une commande laissée en arrière-plan, une surveillance, un réveil programmé.
//! Claude note le départ et la fin de chacun dans son journal, et reprend tout seul à la fin : d'ici là, sa tâche n'est pas finie.
use crate::js::{Lire, serrer};
use crate::motif;
use serde_json::Value;

const MIN: i64 = 60_000;
pub const LIMITE: i64 = 6 * 60 * MIN; // au-delà, on ne l'attend plus : mieux vaut annoncer une fin trop tôt que jamais
const REPRISE: i64 = 15_000; // le temps qu'il reprenne la main, une fois le travail fini

// Un serveur laissé allumé ne finit jamais : l'agent ne l'attend pas. Une attente annoncée comme telle passe avant (« Wait for the server »).
const GUETTE: &str = r"^(?:keep |continue (?:à|de |d['’]))?(?:wait|watch|await|attend|surveill|guett|poll)";
const SUIVI: &str = r"\bgh (?:run watch|pr checks)\b.*--watch|\bgh run watch\b";
const SERVEUR: &str = r"\b(?:npm|pnpm|yarn|bun)(?: run)? (?:dev|start|serve|preview)\b|\b(?:next|vite|nuxt|astro|wrangler|expo)(?:\.cmd)? (?:dev|start|serve|preview)\b|\b(?:vite|nodemon|uvicorn|gunicorn|hypercorn|livekit-server|litellm|ngrok|cloudflared|http-server|json-server|live-server|webpack-dev-server|storybook)\b|\bhttp\.server\b|\b(?:runserver|flask run|rails s|php -S|docker compose up|kubectl port-forward|ssh -[LNR])\b|\b(?:PORT|_PORT)=\d+|--port[ =]\d+|\b(?:serveur|server)\.(?:mjs|cjs|js|ts|py)\b|\bdist[\\/]main\b|\.worker (?:start|dev)\b|--watch(?:All)?\b(?!=false)";
const NOMME: &str = r"\b(?:serveurs?|servers?|proxy|tunnel|workers?|localhost|dev server|port \d{4,5}|(?:sur|on|:)\s?\d{4,5})\b";
const LANCE: &str = r"^(?:(?:re)?(?:start|launch|lanc|serv|open|ouvr|boot)|démarr|redémarr|retry|run\b.*\bport\b|allum)";
pub fn serveur(commande: &str, quoi: &str) -> bool {
    let q = serrer(quoi);
    !motif!(GUETTE, "i").test(&q) && !motif!(SUIVI).test(commande) && (motif!(SERVEUR, "i").test(commande) || motif!(LANCE, "i").test(&q) && motif!(NOMME, "i").test(quoi))
}
/// Au premier plan, l'agent garde la main mais ne fait rien d'autre qu'attendre : « Wait for the build », « sleep 300 ».
pub fn patiente(commande: &str, quoi: &str) -> bool {
    motif!(r"^(?:keep |continue (?:à|de |d['’]))?(?:wait|await|attend)", "i").test(&serrer(quoi)) || motif!(SUIVI).test(commande)
        || motif!(r"\b(?:start-sleep(?: -s\w*)?|sleep) (\d+)\b", "i").toutes(commande).any(|m| m.t(1).parse::<f64>().is_ok_and(|n| n >= 60.))
}

#[derive(Clone, Debug, PartialEq)]
pub struct Travail {
    pub t: i64,
    pub fin: i64,
    pub quoi: String,
    pub reveil: bool,
    finie: i64,
}
#[derive(Clone, Debug, Default)]
struct Appel { quoi: String, serveur: bool, reveil: bool }
/// Les appels d'outils pas encore rendus, et les travaux qui tournent, dans l'ordre de leur départ.
#[derive(Clone, Debug, Default)]
pub struct Fond { appels: Vec<(String, Appel)>, travaux: Vec<(String, Travail)> }
fn poser<T>(l: &mut Vec<(String, T)>, cle: &str, v: T) {
    match l.iter_mut().find(|x| x.0 == cle) { Some(x) => x.1 = v, None => l.push((cle.into(), v)) }
}
fn texte_de(c: &Value) -> String {
    match c { Value::String(s) => s.clone(), Value::Array(l) => l.iter().filter(|b| b["type"] == "text").map(|b| b["text"].s()).collect::<Vec<_>>().join("\n"), _ => String::new() }
}
impl Fond {
    pub fn suivre(&mut self, e: &Value, t: i64) {
        let (c, sorte) = (&e["message"]["content"], e["type"].s());
        if sorte == "assistant" {
            self.travaux.retain(|(_, x)| x.finie == 0); // il a repris
            for b in c.l().iter().filter(|b| b["type"] == "tool_use") {
                let (i, id) = (&b["input"], b["id"].s());
                match b["name"].s() {
                    // demeure : Antigravity dit lui-même que c'est fait pour rester ouvert
                    n @ ("Bash" | "PowerShell" | "Monitor") => poser(&mut self.appels, id, Appel { quoi: serrer(i["description"].s()), serveur: n != "Monitor" && (i["demeure"] == true || serveur(i["command"].s(), i["description"].s())), reveil: false }),
                    "ScheduleWakeup" => {
                        self.oublier("reveil");
                        let d = i["delaySeconds"].as_f64().or_else(|| i["delaySeconds"].s().parse().ok()).unwrap_or(0.);
                        if !i["stop"].vrai() && d != 0. { self.travaux.push(("reveil".into(), Travail { t, fin: t + (d.clamp(60., 3600.) * 1000.) as i64 + MIN, quoi: serrer(i["reason"].s()), reveil: true, finie: 0 })); }
                    }
                    "CronCreate" => poser(&mut self.appels, id, Appel { reveil: true, ..Default::default() }),
                    _ => {}
                }
            }
            return;
        }
        let annonce = match sorte { "queue-operation" => e["content"].s().to_string(), "attachment" => texte_de(&e["attachment"]["prompt"]), "user" => texte_de(c), _ => String::new() };
        for n in annonce.split("<task-notification>").skip(1) {
            if !motif!(r"<status>\w+").test(n) { continue; } // sans statut : une simple nouvelle d'une surveillance
            let Some(id) = motif!("<task-id>([^<]+)").trouve(n).map(|m| m.t(1)) else { continue };
            if let Some((_, x)) = self.travaux.iter_mut().find(|x| x.0 == id) && x.finie == 0 { x.finie = t; }
        }
        if sorte != "user" { return; }
        if !e["isMeta"].vrai() && !annonce.is_empty() { self.oublier("reveil"); } // réveillé, ou relancé par l'utilisateur
        let r = &e["toolUseResult"];
        for b in c.l().iter().filter(|b| b["type"] == "tool_result") {
            let id = b["tool_use_id"].s();
            let a = self.appels.iter().position(|x| x.0 == id).map(|i| self.appels.remove(i).1);
            if !r.is_object() { continue; }
            let quoi = a.as_ref().map_or(String::new(), |a| a.quoi.clone());
            if r["task_type"].vrai() && r["task_id"].vrai() { self.oublier(&r["task_id"].texte()); } // arrêté par l'agent
            else if r["backgroundTaskId"].vrai() {
                if !a.is_some_and(|a| a.serveur) { poser(&mut self.travaux, &r["backgroundTaskId"].texte(), Travail { t, fin: t + LIMITE, quoi, reveil: false, finie: 0 }); }
            } else if a.is_some() && r["taskId"].vrai() && r.get("timeoutMs").is_some() {
                let d = r["timeoutMs"].n();
                poser(&mut self.travaux, &r["taskId"].texte(), Travail { t, fin: t + if r["persistent"].vrai() { LIMITE } else { LIMITE.min(if d == 0 { LIMITE } else { d } + MIN) }, quoi, reveil: false, finie: 0 });
            } else if a.is_some_and(|a| a.reveil) && r["nextFireAt"].vrai() && !r["recurring"].vrai() {
                poser(&mut self.travaux, &format!("cron {}", r["id"].texte()), Travail { t, fin: r["nextFireAt"].n() + MIN, quoi: String::new(), reveil: true, finie: 0 });
            }
        }
    }
    fn oublier(&mut self, id: &str) { self.travaux.retain(|x| x.0 != id); }
    /// Le travail attendu, le dernier lancé d'abord. `depuis` : le départ de sa session ; ce qu'elle avait lancé avant est mort avec la précédente.
    pub fn attendu(&self, now: i64, depuis: i64) -> Option<&Travail> {
        self.travaux.iter().map(|x| &x.1).filter(|x| x.t >= depuis && now < if x.finie != 0 { x.finie + REPRISE } else { x.fin }).fold(None, |r: Option<&Travail>, x| if r.is_none_or(|r| x.t >= r.t) { Some(x) } else { r })
    }
}
