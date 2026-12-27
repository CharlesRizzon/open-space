//! Ce qu'il reste des quotas de Claude et de Codex, et si le rythme tient jusqu'à la remise à zéro.
use machine::quota::{quota_claude, quota_codex, quotas};
use serde_json::{Value, json};

const H: i64 = 3_600_000;
const J: i64 = 24 * H;
fn now() -> i64 { socle::js::date("2026-12-27T08:00:00Z") }
fn un(reste: i64, fin: i64, minutes: i64, t: i64) -> Value { quotas(&Value::Null, &json!({ "t": t, "f": [{ "nom": "", "minutes": minutes, "reste": reste, "fin": fin }] }), now())[0].clone() }

#[test]
fn la_reponse_de_claude_donne_la_session_la_semaine_et_les_limites_par_modele() {
    let fin = "2026-12-28T06:00:00+00:00";
    let q = quota_claude(&json!({ "rate_limits": { "limits": [{ "kind": "session", "group": "session", "percent": 12, "resets_at": fin }, { "kind": "weekly_all", "group": "weekly", "percent": 54, "resets_at": fin, "scope": null }, { "kind": "weekly_scoped", "group": "weekly", "percent": 16, "resets_at": fin, "scope": { "model": { "display_name": "Fable" } } }, { "kind": "weekly_all", "group": "weekly", "percent": 3, "resets_at": null }] } }), now()).unwrap();
    assert_eq!(q["f"].as_array().unwrap().iter().map(|x| json!([x["nom"], x["minutes"], x["reste"]])).collect::<Vec<_>>(), [json!(["", 300, 88]), json!(["", 10080, 46]), json!(["Fable", 10080, 84])]);
    assert_eq!((quota_claude(&json!({ "rate_limits": null }), now()), quota_claude(&Value::Null, now())), (None, None));
}
#[test]
fn codex_ses_fenetres_sans_les_quotas_des_autres_produits() {
    assert_eq!(quota_codex(&json!({ "limit_id": "codex", "primary": { "used_percent": 5, "window_minutes": 10080, "resets_at": 1798931439 }, "secondary": null }), now()), Some(json!({ "t": now(), "f": [{ "nom": "", "minutes": 10080, "reste": 95, "fin": 1798931439000i64 }] })));
    assert_eq!(quota_codex(&json!({ "limit_id": "autre", "primary": { "used_percent": 5, "resets_at": 1 } }), now()), None);
}
#[test]
fn l_alerte_depend_du_rythme_pas_seulement_de_ce_qu_il_reste() {
    let (n, un) = (now(), |reste, fin| un(reste, fin, 10080, now()));
    let vite = un(30, n + 7 * J / 2);
    assert_eq!((&vite["temps"], &vite["niveau"], &vite["vide"]), (&json!(50), &json!("moyen"), &json!(n + 3 * J / 2))); // 70 % en 3,5 jours : 30 % de plus en 1,5 jour
    let tient = un(30, n + J);
    assert_eq!((&tient["vide"], &tient["niveau"]), (&json!(0), &json!("")));
    assert_eq!((&un(10, n + 3 * J)["niveau"], &un(10, n + H)["niveau"], &un(0, n + H)["niveau"]), (&json!("bas"), &json!("moyen"), &json!("bas")));
    assert_eq!(un(80, n + 62 * J / 10)["vide"], 0, "pas de prévision tant que plus de la moitié reste");
}
#[test]
fn un_quota_reparti_a_zero_est_plein_et_un_releve_trop_vieux_disparait() {
    let n = now();
    let r = un(3, n - H, 300, n - 2 * H);
    assert_eq!((&r["reste"], &r["fin"], &r["niveau"]), (&json!(100), &json!(0), &json!("")));
    assert!(un(3, n - 31 * J, 10080, n).is_null());
    assert_eq!(quotas(&Value::Null, &json!({ "t": 1 }), n), json!([]));
}
