//! Quoi annoncer, quand, et avec quel bruit. Sans horloge ni disque : tout arrive en paramètre, pour pouvoir l'essayer.
use crate::js::{Lire, debut, longueur, net, serrer};
use crate::motif;
use crate::statut::{self, Statut};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::sync::{LazyLock, Mutex, PoisonError};

const MIN: i64 = 60_000;
pub fn court(s: &str, n: usize) -> String {
    let s = serrer(s);
    if longueur(&s) > n { format!("{}…", debut(&s, n - 1)) } else { s }
}

// ---------- Ce que dit un message ----------
// Un agent te demande quelque chose quand son app te montre une carte à boutons (`carte`, voir cartes.rs), quand son message finit par une question, ou quand sa fin dit qu'il t'attend (`demande`). Plus haut dans le texte, elle ne compte pas.
const PANNE: &str = r"^(?:API Error|You['’]ve (?:hit|reached) your|Claude (?:AI )?usage limit|Prompt is too long|Credit balance|Invalid API key|Please run \/login)";

// Sans question à la fin, il peut quand même attendre. Toi (`TOI`) : c'est à traiter. Une autre conversation ou une relecture : il est « En attente », ou « À relire ».
// On regarde ses deux derniers paragraphes, phrase par phrase.
const ATTENTE: &str = r"\bj['’]attend(?:s|rai)\b|\battend(?:ent)? (?:(?:toujours|encore|maintenant) )?(?:ton|ta|tes|que tu)\b|\b(?:l['’](?:installation|envoi|essai)|la (?:suite|fusion|publication|pr|pull request)|le (?:commit|déploiement)) attend\b|\ben attente (?:de|d['’]|du|des|que)\b|\b(?:dis|préviens)(?:-le)?[- ]moi\b|(?<!\p{L})à toi de\b|\bil reste (?:donc )?(?:ton|ta) (?:essai|test|réponse|avis|accord|validation)|\b(?:avant|donnes?|jusqu['’]à|besoin de|il me faut|il me manque|donne-moi|donner|demande) (?:ton|ta) (?:avis|accord|feu vert|réponse|décision|choix|validation|signal|retour|go|oui)\b|\b(?:ton|ta) (?:avis|accord|feu vert|réponse|décision|choix|validation)\b[^.]*\b(?:reste|manque|attend)|\bj['’]ai besoin (?:de toi|que tu)|\b(?:reste|restent) à (?:valider|confirmer|choisir) (?:avec|par) toi|^(?:choisis|confirme|valide|réponds(?!-(?:lui|leur)))\b|\blet me know\b|\b(?:i['’]?m|i am|still|currently) waiting (?:for|on)\b|\bwaiting (?:for|on) (?:you|your)|\bneeds? your (?:approval|decision|input|review)";
// « Sans ton accord » est le plus souvent une règle ou un rappel : « rien n'est installé sans ton accord ». Il n'attend quelque chose qu'en tête de phrase, ou dans « je ne publie pas sans ton accord ». « Avec ton accord, j'ai publié » : c'est fait.
const ACCORD: &str = r"^sans (?:ton|ta) |^(?!.*\bai\b).*(?:\bje n(?:e |['’]).*\bsans|\b(?:avec|sur)) (?:ton|ta) (?:avis|accord|feu vert|réponse|décision|choix|validation|signal|go|oui)\b";
const TOI: &str = r"\b(?:j['’]attend(?:s|rai)|attend(?:ent)?|(?:en )?attente) (?:(?:toujours|encore|maintenant|donc|plus que|juste|seulement|que|de|d['’]avoir|sur) )*(?:ton|ta|tes|toi|tu)\b|\b(?:dis|préviens)(?:-le)?[- ]moi\b|(?<!\p{L})à toi de\b|\bil reste (?:donc )?(?:ton|ta)\b|\b(?:avant|donnes?|jusqu['’]à|besoin de|il me faut|il me manque|donne-moi|donner|demande) (?:ton|ta) (?:« ?)?(?:avis|accord|feu vert|réponse|décision|choix|validation|signal|retour|verdict|ressenti|connexion|reconnexion|go|oui|ok)\b|\b(?:ton|ta) (?:avis|accord|feu vert|réponse|décision|choix|validation)\b[^.]*\b(?:reste|manque|attend)|\bj['’]ai besoin (?:de toi|que tu)|\b(?:reste|restent) à (?:valider|confirmer|choisir) (?:avec|par) toi|^(?:choisis|confirme|valide|réponds(?!-(?:lui|leur)))\b|\blet me know\b|\bwaiting (?:for|on) (?:you|your)\b|\bneeds? your (?:approval|decision|input|review)";
const PLUS_TARD: &str = r"\b(?:dis|préviens)(?:-le)?[- ]moi à ce moment"; // il attend d'abord autre chose
// Le statut d'une étape ultérieure ne demande rien à lui seul. La phrase entière doit être un rappel.
const RAPPEL_ETAPE: &str = r"^(?:la suite|(?:la |l['’])?(?:(?:prochaine|deuxième|seconde) (?:phase|étape)|(?:phase|étape) (?:suivante|prochaine|\d+|[ivx]+)))\s*(?:[:–—-]\s*)?(?:attend|(?:(?:reste|est) )?en attente de) (?:ton (?:feu vert|accord|go|ok)|ta (?:validation|confirmation|autorisation))[.!…]?$";
const FACULTATIF: &str = r"^(?:si|s['’]ils?|quand|dès que|lorsque|if|when)\b|\bs(?:i |['’]ils? )[^.;]*, (?:dis|préviens)(?:-le)?[- ]moi\b|^pour (?:reprendre|continuer|relancer|revenir|annuler)\b.*\b(?:dis|préviens)(?:-le)?[- ]moi\b|\b(?:aucune?|rien|plus|sans)\b.*\ben attente\b"; // « Si ça te plaît, dis-le-moi » n'oblige à rien
const FACULTATIF_SI: &str = r"^(?:si|s['’]ils?|if)\b";
const SUITE: &str = r"^(?:quand|dès que|lorsque|une fois)\b.*\b(?:dis|préviens)(?:-le)?[- ]moi\b.*\bje\b.*\p{L}rai\b"; // « Quand elle aura fini, dis-le-moi et je fusionnerai » : il lui reste du travail
// Il attend qu'un autre agent ait fini : « mieux vaut attendre que l'autre agent ait commité », « une fois ces sessions terminées », « je reprends dès que la session a fini ».
// « Quand l'agent a fini, il part » décrit seulement ce que fait un programme : il faut un futur, « ces sessions-là », ou que ce soit lui qui reprenne.
const AUTRE: &str = r"\b(?:mieux vaut|vaut mieux|(?:simple|mieux|prudent|sûr) est|(?<!ne )faut|faudra|dois|devra|préfère|conseille|propose)\b.*\battendre (?:que |qu['’]|la fin )|\b(?:quand|lorsque|que|qu['’]|lorsqu['’]) ?(?:\S+ ){0,3}?(?:sessions?|agents?|conversations?|fils?|travail|travaux|tâches?|autres?|elles?|ils?)\b.{0,80}?\b(?:aura|auront|ait|aient|sera|seront|soit|soient) (?:(?:bien|tout|enfin) )?(?:fini|terminé|committ?é|rendu|livré|libéré|à l['’]arrêt|au repos)|\bune fois (?:l['’]autre|les (?:deux )?autres|cette|cet|ces|ce) (?:sessions?|agents?|conversations?|fils?|travail|travaux|tâches?)\b.{0,60}?(?:fini|terminé|committ?é|libéré|à l['’]arrêt|au repos)|\b(?:je |j['’]).*\b(?:dès que|quand) (?:la|l['’]autre|les autres|cette|cet|ces) ?(?:sessions?|agents?|conversations?)\b|\bj(?:e |['’]).*\bdès qu['’]elles?\b|\b(?:once|until|when) (?:the|that) other (?:session|agent|conversation)s?\b";
// Il reprendra quand autre chose que toi aura avancé : « je relance dès que cette session m'écrit », « une fois les essais finis, je publie », « je reste en pause », « mes essais attendent leur tour ».
const REPRISE: &str = r"(?<!\p{L})(?:je (?!n(?:e |['’])|(?:pense|peux|crois|suppose|soupçonne)(?!\p{L})|\p{L}+ais\b)|j['’](?!ai\b|avais\b|aurais\b|étais\b))[^.]*(?<!\p{L})(?:dès qu|quand (?!même)|lorsqu|une fois (?=[^,;:]{0,70}?\p{L}{2}(?:[éiu]|it|ait|ert)e?s?(?!\p{L})))(?![^,;:]*(?<!\p{L})(?:tu|on|toi|ton|ta|tes|vous|votre|vos)(?!\p{L}))|(?:^|[,;:–—-] )(?:donc |ensuite,? )?(?:dès qu|quand (?!même)|lorsqu|une fois (?=[^,;:]{0,70}?\p{L}{2}(?:[éiu]|it|ait|ert)e?s?(?!\p{L}))|à la fin d)(?![^,;:]*(?<!\p{L})(?:tu|on|toi|ton|ta|tes|vous|votre|vos)(?!\p{L}))[^,;:]*, (?:je (?!n(?:e |['’])|(?:pense|peux|crois|suppose|soupçonne)(?!\p{L})|\p{L}+ais\b)|j['’](?!ai\b|avais\b|aurais\b|étais\b))|\bje (?:reste|suis|me mets|me tiens) (?:donc |encore |toujours )?en (?:pause|attente)\b|\ben pause jusqu|\bje (?:reprends|reprendrai) (?:à la fin|après) (?!ton|ta|tes)|\b(?:mes?|ma|mon) [^.;:]{0,40}?\b(?:pass|part|démarr|repren)\p{L}* [^.;:]{0,30}(?:dès qu|quand (?!même))(?!(?:e |['’])?tu\b)|(?<!\p{L})(?:mes?|ma|mon|la|les?|l['’]|ils?|elles?|ces?|cette) ?[^.;:]{0,60}(?<!qui )\battend(?:ent|ra|ront)? (?:(?:toujours|encore|maintenant|donc|aussi|d['’]abord) )*(?:(?:mon|son|leur) tour\b|la fin\b|qu(?:e |['’])(?!tu\b))";
// Une promesse pour plus tard : « j'attendrai ton accord après ton essai », « aucun commit avant ton accord ». S'il attend autre chose d'ici là, il ne te demande rien.
const PROMESSE: &str = r"\bj['’]attendrai\b|\b(?:aucune?|rien|pas|plus|ni|jamais)\b.*\b(?:avant|sans) (?:ton|ta)\b|\b(?:puis|ensuite|alors)\b.*\bj['’]attends\b";
const DONNE: &str = r"(?<!\p{L})(?:déjà|été)(?!\p{L})"; // « déjà réglée, avec ton accord » : tu l'as donné
const AILLEURS: &str = r"\b(?:sessions?|conversations?)\b[^.]*\battend(?:ent)?\b|\bchez elles?\b|\bdans (?:sa|leurs?) (?:session|conversation|fenêtre)s?\b|\bdans chacune\b|(?<!\p{L})là-bas(?!\p{L})"; // « l'autre session attend ton accord » : elle te le demande elle-même
const CONSEIL: &str = r"(?<!\bj['’])\battends (?:bien |donc |d['’]abord )?(?:que|qu['’]|la fin)"; // « avant de fermer l'app, attends que les agents aient fini » : un conseil pour toi, lui a fini
// Un travail tourne encore, sans le mot « attendre » : « la CI tourne encore », « troisième passage en cours », « je surveille », « il manque toujours la réponse de l'équipe ».
// On ne le cherche qu'en dernier, et ce qui a une fin seulement : un serveur allumé, ou le « travail en cours » d'un autre, n'en est pas un.
const EN_COURS: &str = concat!(
    r"\b(?:essais?|tests?|tsc|lint|ci|contrôles?|compilation|build|fabrication|publication|déploiement|mesures?|comparaison|série|passage|tour|revues?|relectures?|captures?|vérifications?|suite|lots?|parties|banc|non-régression|checks?|jobs?|runs?)\b[^.;!?]{0,80}?(?:\btourne(?:nt)?\b|(?<!(?:travail|changements?|modifications?|fichiers?) )\ben cours\b(?! d['’]utilisation| de (?!démarrage|fabrication|compilation|calcul|publication))|\battend(?:ent)? (?:toujours|encore) (?!ton |ta |tes |toi)|\b(?:est|sont) (?:re)?lancée?s?(?!\p{L})(?! (?:par|avec|à|quand)(?!\p{L}))|\bcontinue(?:nt)? seule?s?\b)",
    r"|\btourne(?:nt)? (?:(?:encore|toujours|maintenant|déjà) )?en (?:arrière-plan|fond|tâche de fond)\b|\b(?:encore|toujours) en cours\b(?! d['’]utilisation)",
    r"|\bje (?:la |le |les |l['’])?surveille\b|\bsous surveillance\b|\bje continue (?:de |à )(?:guetter|surveiller)|\bl['’]attente continue\b|^(?:toujours )?en attente[.\s]*$|^toujours en attente\b|\bje suis (?:la |le |les |l['’]).*\ben arrière-plan\b",
    r"|\bje (?:reprends|continue)\b[^.]*(?<!\p{L})à (?:leur|son|sa) (?:retour|fin)\b|\bje (?:te|vous) (?:dis|donne|rends|relaie|préviens)\b[^.]*(?<!\p{L})(?:à la fin|à (?:leur|son) retour|au retour|dès que)(?!\p{L})",
    r"|\bmanque (?:toujours|encore) (?:la |le |une |un |les )?(?:réponses?|retours?|verdict|accord|validation) (?:de |du |des |d['’])(?!ta |ton )|\bpartir(?:a|ont) seule?s? (?:dès|quand|s['’])",
    r"|\b(?:i['’]m|still) (?:re)?running\b|\bstill in progress\b|\brunning in the background\b");
const RIEN: &str = r"(?<!\p{L})(?:rien|aucune?|sans|était|étaient)(?!\p{L})[^.;,]{0,40}(?:\btourne|\ben cours\b|\battend|\ben arrière-plan\b)|\bje ne (?:la |le |les )?surveille\b|\bserveurs?\b|(?<!\p{L})(?:tant que|pendant que|à chaque|une fois)(?!\p{L}).*\btourne|\btourne(?:nt)?,? (?:puis|à chaque)|^no\b"; // « rien ne tourne plus » : il a fini
const PASSE: &str = r"\bj['’]ai\b|\bne serai pas\b"; // « une fois ces sessions terminées, j'ai fusionné » : c'est fait

// Parmi ceux qui attendent, son travail est fini quand il n'y manque qu'un regard : une relecture, ou ton essai. Une question n'en est une que si elle te propose de regarder.
const RELECTURE: &str = r"\b(?:attend(?:s|ent|rai|re)?|attente|reste|manque|besoin|needs?|waiting) (?:(?:toujours|encore|maintenant|donc|plus que|de|du|la|le|une|ta|ton|sa|leur|for|on|a|the|your|code) |d['’]une )*(?:relecture|review|revue|(?:essai|test)(?! (?:de |d['’])(?:l['’]autre|une autre|cette|la) (?:session|agent|conversation)))\b|(?:\battend(?:s|rai)? (?:que tu (?:la |le |les |l['’])?|d['’]être )|(?<!\p{L})à toi (?:de |d['’])(?:la |le |les |l['’])?)(?:relire|relises|relue?|tester|testes|essayer|essaies|vérifier|vérifies|regarder|regardes)\b|\b(?:pr|pull request) attend(?! (?:que|ton (?:accord|feu vert|go)))\b|\b(?:dis|préviens)(?:-le)?[- ]moi (?:surtout )?(?:si|ce que tu en penses)\b";
const PROPOSE: &str = r"\b(?:(?:peux|pourrais|veux)-tu|tu (?:peux|pourrais|veux)) (?:la |le |les |l['’])?(?:relire|tester|essayer|vérifier|regarder)\b";

// Te proposer de ranger sa conversation ne demande rien : son travail est fini. La question entière doit s'y tenir, après au plus un constat (« Tout est terminé ici : … ») : « Je publie et j'archive cette session ? » ou « J'archive ces fichiers ? » restent à traiter.
const ARCHIVER: &str = r"^(?:(?![^,:;–—]*\b(?:je|on|tu|vous|ou|i|we|you)\b)[^,:;–—?]+[,:;–—]\s*)?(?:(?:est-ce que|(?:veux|voulez|souhaites|souhaitez)-(?:tu|vous)|(?:tu|vous) (?:veux|voulez|souhaites|souhaitez)|dois-je|puis-je|faut-il|(?:est-ce que )?(?:je|on|tu|vous) (?:peux|peut|pouvez)|(?:do you )?want me to|would you like me to|should i|shall i|can i|may i) (?:que |qu['’])?)?(?:(?:j['’]|je |on |tu |vous )?(?:archives?|archiver|archivez)) (?:maintenant |donc |aussi |now )?(?:cette|la|ma|ta|ces|les|mes|tes|this|the|that|these) (?:(?!(?:ou|et)\b)[\p{L}\d]+ )?(?:sessions?|conversations?|discussions?|fils?|chats?)(?!\p{L})(?:(?!(?<!\p{L})(?:ou|et|puis|or|and|then|avant|après|before|after)(?!\p{L}))[^?,:;])*\?$";

// Une autre conversation attend l'utilisateur : « La conversation « Décor » attend encore ton feu vert ». C'est elle qui le lui demande, pas lui.
const RELAYE: &str = r"(?<!\p{L})(?:sessions?|conversations?)(?!\p{L})[^.]*(?<!\p{L})attend(?:ent)?(?!\p{L})[^.]*(?<!\p{L})(?:ton|ta|tes|toi|que tu)(?!\p{L})";
// À côté de cette phrase, tout ce qui s'adresse à toi doit renvoyer à l'autre conversation : « Écris-le là-bas, ou ici et je transmets ». Au moindre doute, il te demande vraiment quelque chose.
const TRANSMET: &str = r"(?<!\p{L})(?:là-bas|je (?:(?:le|la|les|lui|leur) )*(?:transmet|relaie|relaye))|(?<!\p{L})dans (?:sa|leurs?|cette|l['’]autre) (?:session|conversation)";
const POUR_LUI: &str = r"(?<!\p{L})(?:ton|ta|tes|tu|toi|moi|your?)(?!\p{L})|\bil (?:me |m['’]en )?(?:faut|manque)\b|\bj['’]ai besoin\b|\bje ne (?:peux|sais)\b|(?<!\p{L})bloqué";
// Il a confié la suite à une autre conversation, nommée par un lien dans la même phrase.
const CONFIE: &str = r"(?:\bj['’]ai [^.]{0,40}?|(?<!\p{L})(?:conversation|session) (?:est|a été) |\bc['’]est )(?<!\p{L})(?:transmis|relayé|confié|lancé|envoyé)e?s?(?!\p{L})";

/// Le sujet est chez une autre conversation. Où elle en est décide de son statut à lui (`relayes.rs`, dans le moteur).
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Relaye {
    pub phrase: String,     // celle qui le dit
    pub liens: Vec<String>, // les conversations nommées par un lien : « local_… »
    pub demande: bool,      // c'est elle qui attend l'utilisateur ; sinon, il lui a seulement confié la suite
}
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Extrait {
    pub relaye: Option<Relaye>,
    pub question: bool,
    pub promesse: bool, // sa demande n'est que pour plus tard : elle ne compte pas tant qu'un travail ou son équipe tourne encore
    pub panne: bool,
    pub attente: Option<String>, // terminé, mais il attend autre chose que toi, ou une relecture : la phrase qui le dit
    pub relecture: Option<bool>, // il l'a dit lui-même (statut.rs) : ce qu'il attend est ton essai ou ta relecture, ou non
    pub texte: String,
}
fn paragraphes(texte: &str) -> Vec<String> {
    let sans_code = motif!(r"```[\s\S]*?(```|$)").remplace(statut::sans_marque(texte), |_| String::new());
    motif!(r"\n\s*\n").coupe(&sans_code).into_iter().map(|p| {
        let p = motif!(r"!?\[([^\]]*)\]\([^)]*\)").remplace(p, |m| m.t(1).into());
        let p = motif!(r"^\s*(#+|[-*>]|\d+\.)\s+", "m").remplace(&p, |_| String::new());
        net(&motif!(r"[*`]|__").remplace(&p, |_| String::new())).to_string()
    }).filter(|p| !p.is_empty() && !p.starts_with('|') && !p.starts_with("::") && !p.starts_with('<')).collect()
}
/// La panne, la question de sa carte, celle qui finit son message ou ce qu'il attend de toi ; sinon le premier paragraphe, là où se trouve le résultat.
/// Le même message revient à chaque relevé, pour chaque conversation arrêtée : sa lecture est gardée.
pub fn extrait(texte: &str, panne: bool, carte: Option<&str>) -> Extrait {
    type Lus = HashMap<String, Vec<(bool, Option<String>, Extrait)>>;
    static LUS: LazyLock<Mutex<Lus>> = LazyLock::new(Mutex::default);
    let lus = || LUS.lock().unwrap_or_else(PoisonError::into_inner);
    if let Some(e) = lus().get(texte).and_then(|l| l.iter().find(|x| x.0 == panne && x.1.as_deref() == carte)) { return e.2.clone(); }
    let e = lire_extrait(texte, panne, carte);
    let mut l = lus();
    if l.len() >= LUS_MAX { l.clear(); }
    l.entry(texte.into()).or_default().push((panne, carte.map(String::from), e.clone()));
    e
}
const LUS_MAX: usize = 300;
fn lire_extrait(texte: &str, panne: bool, carte: Option<&str>) -> Extrait {
    let (p, entier) = (paragraphes(texte), texte);
    let premier = p.first().map_or("", |s| s);
    let panne = panne || motif!(PANNE, "i").test(premier);
    let dit = statut::declare(texte).filter(|_| !panne && carte.is_none() && question_finale(&p).is_none()); // une carte, une panne ou une question à la fin passe avant : mieux vaut te déranger que la manquer
    if let Some(s) = dit {
        let e = declare(s, &p, premier);
        return Extrait { relaye: match s { Statut::Toi => relaye(texte, &p).filter(|_| dernieres(&p[p.len().saturating_sub(1)..]).last().is_some_and(renvoie)), // il finit sur « Ferme l'éditeur » : c'est bien lui qui est bloqué
             Statut::Attente => relaye(texte, &p).or_else(|| confie(texte)), _ => None }, ..e };
    }
    let mut promesse = false;
    let finale = if panne || carte.is_some() { None } else { question_finale(&p).or_else(|| demande(&p, false)).or_else(|| demande(&p, true).filter(|_| !dernieres(&p).any(guette)).inspect(|_| promesse = true)) };
    let carte = carte.or(finale.as_deref());
    let texte = if panne && premier.is_empty() { "Claude a renvoyé une erreur." } else if panne { premier } else { carte.unwrap_or(premier) };
    let question = panne || carte.is_some();
    let attente = if question { None } else { attente(&p) };
    let relaye = attente.as_ref().and_then(|_| relaye(entier, &p));
    Extrait { question, promesse, panne, attente, texte: court(texte, 220), relecture: None, relaye }
}
/// Il a déclaré son statut. Ses phrases ne servent plus qu'à montrer la bonne : celle qui le dit, sinon la dernière.
fn declare(s: Statut, p: &[String], premier: &str) -> Extrait {
    let derniere = || p.last().and_then(|p| phrases(p).last().map(|s| net(s).to_string())).unwrap_or_default();
    let e = Extrait { texte: court(premier, 220), ..Default::default() };
    match s {
        Statut::Toi => Extrait { question: true, texte: court(&demande(p, false).or_else(|| demande(p, true)).unwrap_or_else(derniere), 220), ..e },
        Statut::Fini => e,
        s => {
            let relire = s == Statut::Relecture;
            let a = attente(p).filter(|a| pour_toi(a) == relire).unwrap_or_else(|| court(&derniere(), 220));
            Extrait { attente: Some(if a.is_empty() { if relire { "À essayer" } else { "En attente" }.into() } else { a }), relecture: Some(relire), ..e }
        }
    }
}
fn liens(texte: &str) -> Vec<String> {
    let mut l: Vec<String> = vec![];
    for m in texte.split("](#local_").skip(1).filter_map(|x| x.split_once(')')) { let x = format!("local_{}", m.0); if !l.contains(&x) { l.push(x); } }
    l
}
fn renvoie(s: &str) -> bool { let nu = sans_citation(s); motif!(RELAYE, "iu").test(&nu) || motif!(TRANSMET, "iu").test(&nu) }
/// Ses deux derniers paragraphes disent qu'une autre conversation attend l'utilisateur, et lui ne demande rien pour son compte.
fn relaye(texte: &str, p: &[String]) -> Option<Relaye> {
    let phrase = dernieres(p).find(|s| motif!(RELAYE, "iu").test(&sans_citation(s)))?;
    if demande(p, false).is_some() || !dernieres(p).all(|s| renvoie(s) || !motif!(POUR_LUI, "iu").test(&sans_citation(s))) { return None; }
    let blocs = motif!(r"\n\s*\n").coupe(statut::sans_marque(texte).trim_end());
    Some(Relaye { phrase: court(phrase, 220), liens: liens(&blocs[blocs.len().saturating_sub(2)..].join("\n\n")), demande: true })
}
/// « La nouvelle conversation est lancée : [Décor](#local_…) ».
fn confie(texte: &str) -> Option<Relaye> {
    let nu = statut::sans_marque(texte);
    let mut l = phrases(nu).into_iter().filter(|s| motif!(CONFIE, "iu").test(s)).filter_map(|s| { let l = liens(s); (l.len() == 1).then(|| (s, l)) });
    let (s, l) = l.next()?;
    Some(Relaye { phrase: court(paragraphes(s).first()?, 220), liens: l, demande: false })
}
fn phrases(p: &str) -> Vec<&str> { motif!(r"\n|(?<=[.!?…])\s+(?![\s»”])").coupe(p) }
fn sans_citation(s: &str) -> String { net(&motif!("«[^»]*»|\"[^\"]*\"|“[^”]*”").remplace(s, |_| String::new())).to_string() }
/// La question sur laquelle il s'arrête. Te proposer de relire, d'essayer ou d'archiver n'en est pas une : son travail est fini (`relecture`, `archivage`).
fn question_finale(paragraphes: &[String]) -> Option<String> {
    let s = net(phrases(paragraphes.last()?).last()?).to_string();
    (sans_citation(&s).trim_end_matches([')', ' ']).ends_with('?') && !relecture(&s) && !archivage(&s)).then_some(s)
}
fn dernieres(paragraphes: &[String]) -> impl Iterator<Item = &str> {
    paragraphes.iter().rev().take(2).flat_map(|p| phrases(p))
        .filter(|s| !motif!(RAPPEL_ETAPE, "iu").test(net(s)))
}
fn d_un_autre(nu: &str) -> bool { motif!(AUTRE, "iu").test(nu) && !motif!(PASSE, "iu").test(nu) && !motif!(CONSEIL, "iu").test(nu) }
/// Il attend autre chose que toi, sans doute possible.
fn guette(phrase: &str) -> bool {
    let nu = sans_citation(phrase);
    let nu = nu.as_str();
    if relecture(nu) || motif!(FACULTATIF_SI, "iu").test(nu) { return false; }
    d_un_autre(nu) || motif!(REPRISE, "iu").test(nu) && !motif!(AILLEURS, "iu").test(nu) || motif!(r"\bj['’]attends\b", "iu").test(nu) && !motif!(TOI, "iu").test(nu)
}
/// `promesse` : seulement celles pour plus tard, sinon seulement les autres. Sans finir par une question, il s'arrête sur ce qu'il attend de toi : « J'attends ton retour avant d'aller plus loin », « Dis-moi quand c'est fait ».
fn demande(paragraphes: &[String], promesse: bool) -> Option<String> {
    dernieres(paragraphes).find(|s| {
        let nu = sans_citation(s);
        let nu = nu.as_str();
        motif!(PROMESSE, "iu").test(nu) == promesse && !relecture(nu) && !archivage(nu) && !d_un_autre(nu) && !motif!(SUITE, "iu").test(nu) && !motif!(PLUS_TARD, "iu").test(nu) && !motif!(FACULTATIF, "iu").test(nu) && (nu.ends_with('?') || (motif!(TOI, "iu").test(nu) || motif!(ACCORD, "iu").test(nu) && !motif!(DONNE, "iu").test(nu)) && !motif!(AILLEURS, "iu").test(nu))
    }).map(|s| net(s).into())
}
fn attente(paragraphes: &[String]) -> Option<String> {
    dernieres(paragraphes).find(|s| guette(s)).or_else(|| dernieres(paragraphes).find(|s| {
        let nu = sans_citation(s);
        let nu = nu.as_str();
        nu.ends_with('?') && !archivage(nu) || motif!(SUITE, "iu").test(nu) || motif!(ATTENTE, "iu").test(nu) && !motif!(FACULTATIF, "iu").test(nu)
    })).or_else(|| dernieres(paragraphes).find(|s| { let nu = sans_citation(s); motif!(EN_COURS, "iu").test(&nu) && !motif!(RIEN, "iu").test(&nu) && !motif!(AILLEURS, "iu").test(&nu) })).map(|s| court(s, 220))
}
/// Il te propose seulement d'archiver sa conversation : il a fini.
pub fn archivage(question: &str) -> bool { motif!(ARCHIVER, "iu").test(&sans_citation(question)) }
/// Ce qu'il attend (`attente`) est une relecture : son travail à lui est fini.
pub fn relecture(attente: &str) -> bool { if attente.ends_with('?') { motif!(PROPOSE, "iu").test(attente) } else { motif!(RELECTURE, "iu").test(attente) } }
const TU: &str = r"(?<!\p{L})(?:ton|ta|tes|tu|toi|moi|your?)(?!\p{L})";
/// Ce regard-là dépend de toi : « il reste ton essai », « dis-moi si ça te va ». Son travail est fini. « La PR attend la relecture de Paul » : il attend quelqu'un d'autre.
pub fn pour_toi(attente: &str) -> bool { relecture(attente) && motif!(TU, "iu").test(&sans_citation(attente)) }
/// La même chose pour une tâche gardée. Ce que l'agent a déclaré passe avant sa phrase.
pub fn a_voir(q: &Value) -> bool { q["relecture"].as_bool().unwrap_or_else(|| pour_toi(q["attente"].s())) }
/// Une relecture, la tienne ou celle d'un autre : elle s'annonce, sans son.
pub fn a_relire(q: &Value) -> bool { q["relecture"].as_bool().unwrap_or_else(|| relecture(q["attente"].s())) }
/// Il s'est arrêté pour attendre autre chose que toi, comme une autre conversation : sa ligne « En attente » suffit, sans notification.
/// Une relecture, un essai ou une question en passant s'annoncent : son travail à lui est fini.
fn patiente(q: &Value) -> bool { let a = q["attente"].s(); q["type"] == "fini" && !a.is_empty() && !a.ends_with('?') && !a_relire(q) }
/// L'app Claude dessine ses boutons sous une réponse qui finit par une question, quelques secondes après elle. Rien à attendre s'il propose seulement d'archiver.
pub fn finit_par_question(texte: &str) -> bool { paragraphes(texte).last().is_some_and(|p| motif!(r"\?[\s»”\x22)]*$").test(p) && !phrases(p).last().is_some_and(|s| archivage(net(s)))) }
/// `extrait(texte, …).panne`, sans lire tout le message quand aucune panne n'y est nommée.
pub fn est_panne(texte: &str) -> bool {
    motif!(r"API Error|(?:hit|reached) your|usage limit|Prompt is too long|Credit balance|Invalid API key|\/login", "i").test(texte) && extrait(texte, false, None).panne
}

// ---------- Annonces ----------
// Les fins et les questions gardent le son choisi, même si d’autres agents travaillent.
pub const CALME: i64 = 2000; // certains agents repartent tout seuls, souvent aussitôt
pub const RAPPEL: i64 = 30 * MIN; // un seul rappel par question, jamais pendant une absence
pub const ECART: i64 = 15_000; // deux notifications de suite se recouvriraient : les fins suivantes attendent et se groupent ; seule une urgence passe devant

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Sorte { Urgent, Rappel, Fini }
#[derive(Debug, Clone, PartialEq)]
pub struct Annonce {
    pub sorte: Sorte,
    pub son: bool,
    pub taches: Vec<Value>,
}
#[derive(Clone, Copy)]
struct Vue { vu: i64, dit: i64, rappele: bool }
#[derive(Default)]
pub struct Annonceur {
    vues: Option<HashMap<String, Vue>>, // id + heure -> ce qui en a été dit
    dernier: Option<i64>,
}
impl Annonceur {
    /// Quelque chose reste à annoncer.
    pub fn en_suspens(&self) -> bool { self.vues.as_ref().is_some_and(|v| v.values().any(|v| v.dit == 0)) }
    pub fn annoncer(&mut self, liste: &[Value], now: i64, absent: bool) -> Option<Annonce> {
        let premier = self.vues.is_none();
        let vues = self.vues.get_or_insert_default();
        let (mut cles, mut urgent, mut rappels, mut pretes) = (HashSet::new(), vec![], vec![], vec![]);
        for q in liste {
            let (cle, t) = (format!("{}@{}", q["id"].s(), q["t"].n()), q["t"].n());
            let (type_fini, question) = (q["type"] == "fini", q["type"] == "question");
            cles.insert(cle.clone());
            if type_fini && q["enCours"].vrai() { vues.remove(&cle); continue; } // rien n'est fini tant que ses sous-conversations travaillent
            if q["geste"].vrai() { vues.insert(cle, Vue { vu: 0, dit: now, rappele: true }); continue; }
            if patiente(q) && !q["revenu"].vrai() && q["relais"] != "pret" { vues.remove(&cle); continue; } // oublié, pas « dit » : si cette fin devient une question, elle s'annonce
            let v = vues.entry(cle.clone()).or_insert(if premier || type_fini && q["parent"].vrai() { Vue { vu: 0, dit: t, rappele: now - t >= RAPPEL } } else { Vue { vu: now, dit: 0, rappele: false } }); // au lancement, la liste suffit
            if q["revenu"].vrai() { if !absent { rappels.push((q, cle)); } }
            else if v.dit == 0 {
                if now - v.vu < CALME { continue; }
                if type_fini && q["relais"] != "pret" { pretes.push((q, cle)); } else { v.dit = now; urgent.push(q.clone()); }
            } else if question && !v.rappele && !absent && now - v.dit >= RAPPEL { rappels.push((q, cle)); }
        }
        vues.retain(|c, _| cles.contains(c));
        if !urgent.is_empty() { self.dernier = Some(now); return Some(Annonce { sorte: Sorte::Urgent, son: true, taches: urgent }); }
        if self.dernier.is_some_and(|d| now - d < ECART) { return None; }
        if !rappels.is_empty() {
            for (_, c) in &rappels { if let Some(v) = vues.get_mut(c) { if v.dit == 0 { v.dit = now; } v.rappele = true; } }
            self.dernier = Some(now);
            return Some(Annonce { sorte: Sorte::Rappel, son: true, taches: rappels.into_iter().map(|(q, _)| q.clone()).collect() });
        }
        if pretes.is_empty() { return None; }
        for (_, c) in &pretes { if let Some(v) = vues.get_mut(c) { v.dit = now; } }
        self.dernier = Some(now);
        let son = pretes.iter().any(|(q, _)| !q["attente"].vrai() && !q["aVoir"].vrai()); // un groupe de simples relectures reste silencieux
        Some(Annonce { sorte: Sorte::Fini, son, taches: pretes.into_iter().map(|(q, _)| q.clone()).collect() })
    }
}
fn depuis(ms: i64) -> String {
    let m = ((ms as f64 / MIN as f64).round() as i64).max(1);
    if m < 60 { format!("{m} min") } else if m < 1440 { format!("{} h", m / 60) } else { format!("{} j", m / 1440) }
}
pub fn titre(sorte: Sorte, n: usize) -> String {
    match sorte { Sorte::Urgent => format!("{n} tâches à traiter"), Sorte::Rappel => format!("{n} tâches t'attendent toujours"), Sorte::Fini => format!("{n} tâches finies") }
}
pub fn phrase(q: &Value, sorte: Sorte, now: i64) -> String {
    let texte = q["texte"].s();
    if q["relais"] == "pret" { return "Le résumé est prêt. Ouvre Open Space pour continuer dans une conversation neuve.".into(); }
    if q["revenu"].vrai() { return format!("Tu l'avais mis de côté : {texte}"); }
    if sorte == Sorte::Rappel { return format!("T'attend depuis {} : {texte}", depuis(now - q["t"].n())); }
    if q["coupe"].vrai() { return texte.into(); }
    if q["verification"].vrai() { return format!("Vérification bloquée · {texte}"); }
    if q["attente"].vrai() { return format!("En attente : {}", q["attente"].s()); }
    if q["aVoir"].vrai() { return format!("C'est fait : {}", q["aVoir"].s()); }
    format!("{} : {texte}", if q["panne"].vrai() { "En panne" } else if q["type"] == "question" { "Te demande" } else { "C'est fait" })
}
