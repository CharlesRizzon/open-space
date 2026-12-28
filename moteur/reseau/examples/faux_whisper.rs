//! Un faux Whisper pour les essais de la dictée : il répond comme le vrai, et rend ce qu'il a reçu.
use tiny_http::{Response, Server};

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let apres = |nom: &str| a.iter().position(|x| x == nom).map_or("", |i| a[i + 1].as_str());
    let (port, secret) = (apres("--port"), apres("--request-path"));
    let options = a.iter().filter(|x| ![port, secret, "--port", "--request-path"].contains(&x.as_str())).cloned().collect::<Vec<_>>().join(" ");
    for mut r in Server::http(format!("127.0.0.1:{port}")).unwrap().incoming_requests() {
        let mut corps = vec![];
        r.as_reader().read_to_end(&mut corps).unwrap();
        if r.url() == format!("{secret}/health") { let _ = r.respond(Response::from_string("ok")); continue; }
        if r.url() != format!("{secret}/inference") { let _ = r.respond(Response::empty(404)); continue; }
        let son = corps.windows(4).position(|m| m == b"RIFF").unwrap();
        let taille = 8 + u32::from_le_bytes(corps[son + 4..son + 8].try_into().unwrap()) as usize;
        let suite = String::from_utf8(corps[son + taille..].to_vec()).unwrap(); // les champs après le son
        let champ = |nom: &str| suite.split(&format!("name=\"{nom}\"\r\n\r\n")).nth(1).map_or("", |s| s.split("\r\n--").next().unwrap()).to_string();
        if champ("prompt").contains("Lenteur") { std::thread::sleep(std::time::Duration::from_secs(1)); }
        let texte = format!("  prompt={}\\n wav={taille} vad={} options={options} pid={} un petit robot ", champ("prompt"), champ("vad"), std::process::id());
        let _ = r.respond(Response::from_string(format!("{{\"text\":\"{texte}\"}}")));
    }
}
