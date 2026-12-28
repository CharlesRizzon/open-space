//! Ce que fait le PC, et les agents lancés d'ici : mesures, gros logiciels, file d'attente, quotas, départs et réponses.
pub mod conso;
pub mod depart;
pub mod logiciels;
pub mod mesure;
pub mod modeles;
pub mod quota;
pub mod repondre;
pub mod travail;

use serde_json::Value;
use std::sync::{Mutex, MutexGuard};

/// Un fil qui a paniqué n'empêche pas les autres de continuer.
fn verrou<T>(m: &Mutex<T>) -> MutexGuard<'_, T> { m.lock().unwrap_or_else(|e| e.into_inner()) }
/// Un nombre écrit comme en JavaScript : 3 et non 3.0.
fn nombre(x: f64) -> Value { if x.fract() == 0. && x.abs() < 9e15 { Value::from(x as i64) } else { Value::from(x) } }
/// `Number(v)`, pour les nombres et les textes ; NaN sinon.
fn en_nombre(v: &Value) -> f64 { v.as_f64().or_else(|| v.as_str()?.trim().parse().ok()).unwrap_or(f64::NAN) }
