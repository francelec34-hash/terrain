/* Francelec Terrain – couche réseau + hors ligne de l'appli installable.
   Remplace google.script.run : chaque appel part en POST vers l'Apps Script.
   Sans réseau : la journée vient du cache, Commencer / Terminer vont dans une file d'attente envoyée au retour du réseau. */
const EXEC='https://script.google.com/macros/s/AKfycbyJETWnOjZ6SOBs5z5_Gg0efjMkzPnmVVvBrjoArk-kDVRX5BFKscRuEJ8ou8BQ_iD_/exec';
class HorsLigne extends Error{constructor(){super('Pas de réseau');this.horsLigne=true}}
async function appelReseau(fn,args){
  let rep;
  try{rep=await fetch(EXEC,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({fn,args}),redirect:'follow'})}
  catch(e){throw new HorsLigne()}
  if(!rep.ok)throw new HorsLigne();
  let j;try{j=await rep.json()}catch(e){throw new Error('Réponse illisible du serveur')}
  if(!j.ok)throw new Error(j.err||'Erreur');
  return j.r;
}
/* ---- petite base IndexedDB : cache et file d'attente ---- */
const BD=(()=>{let p;const ouvrir=()=>p||(p=new Promise((ok,ko)=>{const r=indexedDB.open('francelec',1);r.onupgradeneeded=()=>{r.result.createObjectStore('cache');r.result.createObjectStore('file',{keyPath:'n',autoIncrement:true})};r.onsuccess=()=>ok(r.result);r.onerror=()=>ko(r.error)}));
  const tx=async(s,m,f)=>{const db=await ouvrir();return new Promise((ok,ko)=>{const t=db.transaction(s,m),st=t.objectStore(s);const r=f(st);t.oncomplete=()=>ok(r&&r.result);t.onerror=()=>ko(t.error)})};
  return{get:k=>tx('cache','readonly',s=>s.get(k)),set:(k,v)=>tx('cache','readwrite',s=>s.put(v,k)),
    ajouter:v=>tx('file','readwrite',s=>s.add(v)),tout:()=>tx('file','readonly',s=>s.getAll()),suppr:n=>tx('file','readwrite',s=>s.delete(n))}})();
const nouvelId=()=>(crypto.randomUUID?crypto.randomUUID():'r'+Date.now().toString(36)+Math.random().toString(36).slice(2,10));
const hhmm=d=>d.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
let ENVOI=false;
async function enAttente(){try{return (await BD.tout()).length}catch(e){return 0}}
async function bandeau(){const n=await enAttente(),b=document.getElementById('horsligne');if(!b)return;
  if(!navigator.onLine||n){b.style.display='block';b.textContent=(!navigator.onLine?'Hors ligne':'Réseau revenu')+(n?' · '+n+' envoi'+(n>1?'s':'')+' en attente':' · tout est enregistré sur le téléphone')}else b.style.display='none'}
async function viderFile(){
  if(ENVOI||!navigator.onLine)return bandeau();ENVOI=true;let fait=0;
  try{for(const it of await BD.tout()){try{await appelReseau(it.fn,it.args);await BD.suppr(it.n);fait++}catch(e){if(e.horsLigne)break;
        // erreur du serveur (ex. déjà envoyé) : on garde une trace et on retire de la file pour ne pas bloquer la suite
        console.warn('Envoi refusé',it.fn,e.message);await BD.suppr(it.n);try{const l=JSON.parse(localStorage.getItem('terrainRefus')||'[]');l.push({fn:it.fn,err:e.message,le:new Date().toISOString()});localStorage.setItem('terrainRefus',JSON.stringify(l.slice(-20)))}catch{}}}}
  finally{ENVOI=false;bandeau();if(fait&&typeof say==='function')say(fait+' envoi'+(fait>1?'s':'')+' en attente parti'+(fait>1?'s':'')+' ✓',5000)}
}
addEventListener('online',viderFile);addEventListener('offline',bandeau);setInterval(viderFile,60000);
/* ---- l'appel utilisé par l'appli ---- */
async function appel(fn,...args){
  const cle=fn==='journee'?'j_'+args[0]+'_'+args[1]:fn==='materielConnu'?'mat':fn==='noms'?'noms':fn==='accueil'?'acc':null;
  if(fn==='commencer'){const o=args[0]||{};o.rid=o.rid||nouvelId();o.quand=o.quand||new Date().toISOString();
    try{const r=await appelReseau(fn,args);return r}catch(e){if(!e.horsLigne)throw e;
      await BD.ajouter({fn,args});bandeau();
      let traj=0;if(o.depart){const d=new Date(o.depart);if(!isNaN(d))traj=Math.max(0,Math.min(300,Math.round((new Date(o.quand)-d)/6e4)))}
      return{rid:o.rid,arr:hhmm(new Date(o.quand)),trajet:traj,horsLigne:true}}}
  if(fn==='terminer'){const o=args[0]||{};o.quand=o.quand||new Date().toISOString();
    // s'il reste des envois en attente (ex. le « Commencer » de ce chantier), celui-ci passe derrière
    if(await enAttente()){await BD.ajouter({fn,args});viderFile();return{horsLigne:true}}
    try{return await appelReseau(fn,args)}catch(e){if(!e.horsLigne)throw e;await BD.ajouter({fn,args});bandeau();return{horsLigne:true}}}
  try{const r=await appelReseau(fn,args);if(cle)BD.set(cle,r).catch(()=>{});return r}
  catch(e){if(e.horsLigne&&cle){const c=await BD.get(cle).catch(()=>null);if(c!=null){bandeau();if(fn==='journee')c.horsLigne=true;return c}}
    if(e.horsLigne)throw new Error(fn==='journee'?'Pas de réseau et ce jour n’a pas été chargé avant':'Pas de réseau pour le moment');throw e}
}
/* Avec du réseau : on garde aussi en mémoire les 2 jours suivants. */
function prechargerJours(nom,code){if(!navigator.onLine||!nom)return;const a={nom,code};
  [1,2].forEach(n=>{const d=new Date();d.setDate(d.getDate()+n);const k=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
    appelReseau('journee',[nom,k,a]).then(r=>BD.set('j_'+nom+'_'+k,r)).catch(()=>{})})}
if('serviceWorker' in navigator)addEventListener('load',()=>navigator.serviceWorker.register('service-worker.js').catch(()=>{}));
addEventListener('load',()=>{bandeau();viderFile()});
