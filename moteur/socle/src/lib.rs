//! Le socle du moteur : ce que tous les modules partagent.
//! Le moteur d'origine était écrit en JavaScript. Les règles de lecture (motifs, longueurs de texte, dates) sont restées exactement les mêmes : `js` les fournit.
pub mod annonces;
pub mod antigravity;
pub mod attente;
pub mod cartes;
pub mod js;
pub mod journal;
pub mod questions;
pub mod statut;
