//! Un téléchargement vérifié, qui reprend là où il s'était arrêté.
use crate::{client, dire};
use sha2::{Digest, Sha256};
use std::fs::{self, File, OpenOptions};
use std::io::{ErrorKind, Read, Write};
use std::path::Path;
use std::time::Duration;

const MUET: &str = "la connexion ne répond plus";

pub(crate) fn taille(f: &Path) -> u64 { fs::metadata(f).map_or(0, |m| m.len()) }
fn empreinte(f: &Path) -> std::io::Result<String> {
    let (mut f, mut h, mut b) = (File::open(f)?, Sha256::new(), vec![0; 1 << 20]);
    loop {
        let n = f.read(&mut b)?;
        if n == 0 { return Ok(h.finalize().iter().map(|o| format!("{o:02x}")).collect()); }
        h.update(&b[..n]);
    }
}
/// Reprend là où un téléchargement coupé s'était arrêté. Le fichier ne prend son nom qu'une fois son empreinte vérifiée. `avancer` reçoit le nombre d'octets déjà là.
pub fn telecharger(url: &str, attendue: u64, sha: &str, cible: &Path, avancer: &mut dyn FnMut(u64)) -> Result<(), String> {
    let disque = |e: std::io::Error| e.to_string();
    if taille(cible) == attendue { avancer(attendue); return Ok(()); } // déjà vérifié : il ne prend son nom qu'après
    let partiel = { let mut p = cible.as_os_str().to_owned(); p.push(".partiel"); std::path::PathBuf::from(p) };
    if taille(&partiel) > attendue { fs::remove_file(&partiel).map_err(disque)?; }
    let mut recu = taille(&partiel);
    if recu < attendue {
        let minute = Some(Duration::from_secs(60)); // sans rien recevoir ; la durée totale n'est pas limitée
        let site = client(|c| c.timeout_resolve(minute).timeout_connect(minute).timeout_per_read(minute).timeout_per_write(minute));
        let mut q = site.get(url);
        if recu > 0 { q = q.header("Range", format!("bytes={recu}-")); }
        let r = q.call().map_err(|e| dire(e, MUET))?;
        if !r.status().is_success() { return Err(format!("le site a répondu {}", r.status().as_u16())); }
        if r.status() != 206 { recu = 0; }
        let mut f = OpenOptions::new().create(true).write(true).append(recu > 0).truncate(recu == 0).open(&partiel).map_err(disque)?;
        let (mut corps, mut b) = (r.into_body().into_reader(), vec![0; 1 << 16]);
        while recu <= attendue {
            let n = match corps.read(&mut b) { Ok(0) => break, Ok(n) => n, Err(e) if e.kind() == ErrorKind::Interrupted => continue, Err(e) => return Err(if e.kind() == ErrorKind::TimedOut { MUET } else { "terminated" }.into()) };
            f.write_all(&b[..n]).map_err(disque)?;
            recu += n as u64;
            avancer(recu);
        }
    }
    if empreinte(&partiel).map_err(disque)? != sha { fs::remove_file(&partiel).map_err(disque)?; return Err("le fichier reçu est abîmé".into()); }
    fs::rename(&partiel, cible).map_err(disque)?;
    avancer(attendue);
    Ok(())
}

#[cfg(test)]
mod essais {
    use super::*;
    use crate::essai::{Dossier, Site, noms};
    use std::sync::{Arc, Mutex};

    #[test]
    fn un_telechargement_coupe_reprend_un_fichier_abime_est_refuse() {
        let (d, contenu, plages) = (Dossier::neuf("telechargement"), "0123456789".repeat(1000).into_bytes(), Arc::new(Mutex::new(vec![])));
        let (c, p) = (contenu.clone(), plages.clone());
        let s = Site::ouvrir(move |_, plage| {
            p.lock().unwrap().push(plage.to_string());
            let de: usize = plage.trim_start_matches("bytes=").trim_end_matches('-').parse().unwrap_or(0);
            (if de > 0 { 206 } else { 200 }, c[de..].to_vec())
        });
        let sha: String = Sha256::digest(&contenu).iter().map(|o| format!("{o:02x}")).collect();
        let (cible, mut vu) = (d.0.join("f.bin"), 0);
        fs::write(d.0.join("f.bin.partiel"), &contenu[..4000]).unwrap();
        telecharger(&s.url, 10_000, &sha, &cible, &mut |n| vu = n).unwrap();
        assert_eq!((fs::read(&cible).unwrap() == contenu, vu, plages.lock().unwrap().clone()), (true, 10_000, vec!["bytes=4000-".to_string()]));
        telecharger(&s.url, 10_000, &sha, &cible, &mut |_| {}).unwrap();
        assert_eq!(plages.lock().unwrap().len(), 1); // déjà là
        let e = telecharger(&s.url, 10_000, "0", &d.0.join("g.bin"), &mut |_| {}).unwrap_err();
        assert!(e.contains("abîmé"), "{e}");
        assert_eq!(noms(&d.0), ["f.bin"]);
    }
    #[test]
    fn un_site_introuvable_ou_ferme_est_dit() {
        let d = Dossier::neuf("telechargement");
        let essai = |url: &str| telecharger(url, 10, "0", &d.0.join("f"), &mut |_| {}).unwrap_err();
        assert_eq!(essai("https://site-qui-n-existe-pas.invalid/f"), "pas de connexion à Internet");
        assert_eq!(essai("http://127.0.0.1:9/f"), "fetch failed");
    }
}
