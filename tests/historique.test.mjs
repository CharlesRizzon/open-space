// Une vraie lecture d'index, avec deux projets et leurs journaux jetables.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { setTimeout as dormir } from 'node:timers/promises';
import { MOTEUR } from './lancer.mjs';

test('Projets sépare les conversations anciennes, les pages, les dossiers et les dépôts', {timeout:30000}, async t => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'open-space-historique-'));
  const dossier = (...noms) => {
    const p = path.join(d,...noms);
    fs.mkdirSync(p,{recursive:true});
    return p;
  };
  const journaux = dossier('claude','projects','tests'), donnees = dossier('donnees');
  const a = dossier('Atelier'), b = dossier('Notes'), sans = dossier('Sans activité');
  const ajoutes = [a,b,sans].map(dossier => ({dossier, nom:path.basename(dossier), t:Date.now()}));
  fs.writeFileSync(path.join(donnees,'taches.json'),JSON.stringify({ajoutes,accueilVu:true,son:'aucun'}));
  execFileSync('git',['init','-q','-b','main'],{cwd:a,windowsHide:true});
  fs.writeFileSync(path.join(a,'à suivre.txt'),'essai');
  for (let i=0; i<10; i++) {
    const m = {type:'user',timestamp:new Date(Date.now() - (30+i)*86400000).toISOString(),
      cwd:i===9 ? b : i===8 ? path.join(a,'ancien sous-dossier') : a,message:{role:'user',content:'Historique numéro '+i}};
    fs.writeFileSync(path.join(journaux,'fil-'+i+'.jsonl'),JSON.stringify(m)+'\n');
  }
  const proc = spawn(...MOTEUR,{windowsHide:true,stdio:['pipe','pipe','inherit'],env:{...process.env,
    BUREAU_APP:'1',BUREAU_DISCRET:'1',BUREAU_DONNEES:donnees,CLAUDE_CONFIG_DIR:path.join(d,'claude'),
    CODEX_HOME:dossier('codex'),BUREAU_ANTIGRAVITY:dossier('antigravity'),GEMINI_CLI_HOME:dossier('gemini')}});
  t.after(async () => { proc.kill(); await dormir(300); fs.rmSync(d,{recursive:true,force:true,maxRetries:5}); });
  let texte = '';
  proc.stdout.setEncoding('utf8').on('data',s => { texte += s; });
  for (let i=0; i<100 && !/PORT \d+/.test(texte); i++) await dormir(50);
  const port = texte.match(/PORT (\d+)/)?.[1];
  assert.ok(port);
  const lire = async u => (await fetch('http://localhost:'+port+'/api/'+u)).json();
  const historique = 'conversations-projet?projet=';
  let r;
  for (let i=0; i<60; i++) {
    r = await lire(historique+'Atelier');
    if (r.etat.pret && !r.etat.enCours) break;
    await dormir(100);
  }
  assert.equal(r.total,9);
  const lanceur = (await lire('projets')).projets;
  for (const nom of ['Atelier','Notes','Sans activité']) {
    const p = lanceur.find(p => p.nom === nom), h = r.projets.find(p => p.nom === nom);
    assert.deepEqual([p.nombre,p.t], [h.nombre,h.t], nom + ' a le même rang dans le lanceur et dans Projets');
  }
  assert.equal(lanceur.find(p => p.nom === 'Sans activité').t, 0, 'un ajout manuel ne crée pas d’activité');
  assert.equal(lanceur.find(p => p.nom === 'Atelier').t, r.conversations[0].t, 'seul le dernier échange compte');
  const tous = await lire(historique+'&page=1');
  assert.equal(tous.total,10);
  assert.deepEqual(tous.conversations.map(c=>[c.projet,c.id]),[['Atelier','claude:fil-8'],['Notes','claude:fil-9']]);
  assert.deepEqual(r.conversations.map(c=>c.id),Array.from({length:8},(_,i)=>'claude:fil-'+i));
  assert.equal(r.suite,true);
  assert.ok(r.projets.some(p=>p.nom==='Sans activité' && p.nombre===0));
  assert.ok(r.conversations.every(c=>!('cwd' in c) && !('lien' in c)));
  assert.deepEqual((await lire(historique+'Atelier&page=1')).conversations.map(c=>c.id),['claude:fil-8']);
  assert.deepEqual((await lire(historique+'Notes')).conversations.map(c=>c.id),['claude:fil-9']);
  assert.deepEqual(await lire('historique-git?projet=Notes'),[]);
  assert.deepEqual(await lire('historique-git?projet='+encodeURIComponent(a)),[]);
  const [depot] = await lire('historique-git?projet=Atelier');
  assert.equal(depot.branche,'main');
  assert.deepEqual(depot.modifs,[{chemin:'à suivre.txt',etat:'Nouveau'}]);
  assert.deepEqual(depot.commits,[]);

  // Les journaux, les ajouts manuels et le cache du moteur connaissent encore ces dossiers.
  fs.rmdirSync(b);
  fs.rmdirSync(sans);
  const apres = await lire(historique+'&page=1');
  assert.deepEqual(apres.projets.map(p=>[p.nom,p.nombre]),[['Atelier',9]]);
  assert.equal(apres.total,9);
  assert.deepEqual(apres.conversations.map(c=>c.id),['claude:fil-8']);
  assert.equal((await lire(historique+'Notes')).total,0);
  dossier('Notes');
  assert.deepEqual((await lire(historique+'Notes')).conversations.map(c=>c.id),['claude:fil-9']);
});
