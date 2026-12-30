/* Gruppe: Profil, Einladung, Übersicht und Vergleich. Läuft nur in der eigenständigen App und nur, wenn build.py eine Firebase-Konfiguration findet.
 Die Runden selbst bleiben in index.html (localStorage 'schiessbuch1'). Hier liegt nur ein eigener Merkzettel unter 'schiessbuch-gruppe'.
 Grundsatz: In der Datenbank stehen nur dann Runden, wenn man Mitglied einer Gruppe ist und zugestimmt hat. Notizen, Preise, Wetter, Flugrichtung und Fehlerursachen gehen nie hinaus. */
import {initializeApp} from 'firebase/app';
import {initializeAuth,connectAuthEmulator,indexedDBLocalPersistence,browserLocalPersistence,onAuthStateChanged,createUserWithEmailAndPassword,signInWithEmailAndPassword,signOut,sendPasswordResetEmail,reauthenticateWithCredential,EmailAuthProvider,deleteUser} from 'firebase/auth';
import {getFirestore,connectFirestoreEmulator,doc,collection,getDoc,getDocs,setDoc,writeBatch,query,where,serverTimestamp,Timestamp} from 'firebase/firestore/lite';

const SB=window.SB,{D,esc,pct,calc,row,ask,ds,hm}=SB,$=i=>document.getElementById(i),CF=window.SCHIESSBUCH_FB;
const app=initializeApp(CF),auth=initializeAuth(app,{persistence:[indexedDBLocalPersistence,browserLocalPersistence]}),db=getFirestore(app);
auth.languageCode='de';
if(CF.emulator){connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});connectFirestoreEmulator(db,'127.0.0.1',8080)}

/* S: uid, email, name, gid, gname, owner, code, since (Runden, die ab dann beendet wurden, werden geteilt; fehlt = noch nicht gefragt),
 up {Runde: hochgeladener Stand}, miss (Runden im Konto, die hier fehlen), mem {uid:{name,j}}, res {id: Ergebnis}, last (jüngster Serverstand), at (letzter Abgleich) */
const KEY='schiessbuch-gruppe';
let S={},ready=false,err='',tab='feed',who=null,mode='new',fk='',fp='365',gen=0,run=null,busy=false,timer;
try{S=JSON.parse(localStorage.getItem(KEY)||'{}')}catch{}
const keep=()=>{try{localStorage.setItem(KEY,JSON.stringify(S))}catch{}};
const reset=o=>{S=o;gen++;who=null;keep()};
let invite=(new URLSearchParams(location.search).get('g')||'').toUpperCase();
const AB='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',rnd=(n,a)=>[...crypto.getRandomValues(new Uint8Array(n))].map(x=>a[x%a.length]).join('');
const newCode=()=>rnd(8,AB),show=c=>c?c.slice(0,4)+'-'+c.slice(4):'';
const slow=p=>Promise.race([p,new Promise((_,n)=>setTimeout(()=>n({code:'timeout'}),25000))]);
const P=(...x)=>doc(db,...x),members=g=>collection(db,'groups',g,'members'),results=g=>collection(db,'groups',g,'results');
const meRounds=()=>collection(db,'users',S.uid,'rounds');
const msg=e=>({'auth/email-already-in-use':'Für diese E-Mail gibt es schon ein Profil. Melde dich damit an.','auth/invalid-email':'Diese E-Mail-Adresse stimmt nicht.','auth/weak-password':'Das Passwort braucht mindestens 6 Zeichen.','auth/password-does-not-meet-requirements':'Das Passwort ist zu einfach. Nimm ein längeres.','auth/invalid-credential':'E-Mail oder Passwort stimmt nicht.','auth/wrong-password':'Das Passwort stimmt nicht.','auth/user-not-found':'E-Mail oder Passwort stimmt nicht.','auth/too-many-requests':'Zu viele Versuche. Warte ein paar Minuten.','auth/network-request-failed':'Keine Verbindung. Versuch es mit Empfang noch einmal.',timeout:'Keine Verbindung. Versuch es mit Empfang noch einmal.',unavailable:'Keine Verbindung. Versuch es mit Empfang noch einmal.','resource-exhausted':'Das Tageslimit der Datenbank ist erreicht. Morgen geht es weiter.'}[e?.code]||e?.de||'Das hat nicht geklappt. Versuch es noch einmal.');

/* ---- Abgleich ---- */
const day=t=>{const d=new Date(t);return d.getFullYear()*1e4+(d.getMonth()+1)*100+d.getDate()};
const day2=d=>new Date(Math.floor(d/1e4),Math.floor(d/100)%100-1,d%100).getTime();
const rid=(id,r)=>`${S.uid}_${day(r.s)}${id.slice(-5)}`; // ohne Uhrzeit, die steckt sonst in der Kennung der Runde
const priv=r=>({k:r.k,n:r.n,s:r.s,e:r.e,u:r.u,...(r.pl?{pl:r.pl}:{}),t:r.t.map(x=>x.a?1:x.b==null?'x':x.b?2:0).join('')});
const pub=r=>({uid:S.uid,t:serverTimestamp(),k:r.k,d:day(r.s),n:r.t.length,h:calc(r.t).h,...(r.pl?{pl:r.pl}:{})});
const due=()=>S.gid&&S.since!=null?SB.done().filter(r=>S.up[r.id]!==r.u&&(S.up[r.id]!=null||r.e>=S.since)):[];
const older=()=>SB.done().filter(r=>S.up?.[r.id]==null);
const gone=()=>Object.keys(S.up||{}).filter(id=>SB.rounds[id]?.del);
async function wipe(refs){for(let i=0;i<refs.length;i+=200){const b=writeBatch(db);refs.slice(i,i+200).forEach(r=>b.delete(r));await slow(b.commit())}}
const refs=async q=>(await slow(getDocs(q))).docs.map(d=>d.ref);

async function load(){ // nach dem Anmelden: Profil und Stand der hochgeladenen Runden holen
 const g=gen,u=auth.currentUser,d=await slow(getDoc(P('users',u.uid)));if(g!=gen)return;
 S.uid=u.uid;S.email=u.email;S.name=d.data()?.name||'';S.gid=d.data()?.gid||'';S.up={};S.res={};S.mem={};S.last=0;delete S.since;
 if(S.gid)await account();S.loaded=1;keep()}
async function account(){const s=await slow(getDocs(meRounds()));let m=0;for(const d of s.docs){S.up[d.id]=d.data().u;if(!SB.rounds[d.id])m++}S.miss=m;if(!older().length)S.since=Date.now()}
async function pull(){ // Runden aus dem Konto auf dieses Gerät holen. Vorhandene bleiben unangetastet
 const s=await slow(getDocs(meRounds()));let n=0;
 for(const d of s.docs){const r=d.data();if(SB.rounds[d.id])continue;
  // u-1: Eine Sicherung mit Notizen und Uhrzeiten gewinnt beim späteren Einlesen
  const o={k:r.k,n:r.n,s:r.s,e:r.e,u:r.u-1,pl:r.pl,t:[...r.t].map(c=>c=='1'?{a:1,ta:r.s}:{a:0,ta:r.s,b:c=='x'?null:+(c=='2'),tb:c=='x'?0:r.s})};
  if(SB.add(d.id,o)){S.up[d.id]=o.u;n++}}
 S.miss=0;keep();return n}
function sync(){return run||=(async()=>{try{await step();err=''}catch(e){err=e?.code=='auth/network-request-failed'||e?.code=='timeout'||e?.code=='unavailable'||!navigator.onLine?'Keine Verbindung. Deine Runden sind auf dem iPhone gespeichert und werden später geteilt.':msg(e)}
 run=null;keep();soft()})()}
async function step(){
 if(!auth.currentUser)return;if(!S.loaded||!S.gid)await load();if(!S.gid)return;const g=gen,gid=S.gid;let ms;
 try{ms=await slow(getDocs(members(gid)))}
 catch(e){if(e?.code!='permission-denied')throw e;const own=await slow(getDoc(P('groups',gid,'members',S.uid)));if(own.exists())throw e;
  const now=(await slow(getDoc(P('users',S.uid)))).data()?.gid||'';if(g!=gen)return;if(now!=gid){out();await load();return} // auf einem anderen Gerät ausgetreten oder gewechselt
  await wipe(await refs(meRounds()));await slow(setDoc(P('users',S.uid),{name:S.name,gid:''}));out('Du bist nicht mehr in der Gruppe. Deine Runden sind weiter auf diesem iPhone.');return}
 const G=(await slow(getDoc(P('groups',gid)))).data();if(g!=gen)return;
 S.mem=Object.fromEntries(ms.docs.map(d=>[d.id,{name:d.data().name,j:d.data().j.toMillis()}]));if(G){S.gname=G.name;S.owner=G.owner;S.code=G.code}
 const a=due();for(let i=0;i<a.length;i+=100){const c=a.slice(i,i+100),b=writeBatch(db);for(const r of c){b.set(doc(meRounds(),r.id),priv(r));b.set(doc(results(gid),rid(r.id,r)),pub(r))}await slow(b.commit());if(g!=gen)return;for(const r of c)S.up[r.id]=r.u;keep()}
 for(const id of gone()){const b=writeBatch(db),old=await slow(getDoc(doc(meRounds(),id)));b.delete(doc(meRounds(),id));if(old.exists())b.set(doc(results(gid),rid(id,old.data())),{uid:S.uid,t:serverTimestamp(),del:true});await slow(b.commit());if(g!=gen)return;delete S.up[id];keep()}
 // nur Neues seit dem letzten Mal lesen, eine Minute Überlappung
 const rs=await slow(getDocs(query(results(gid),where('t','>',Timestamp.fromMillis(Math.max(0,S.last-6e4))))));if(g!=gen)return;
 for(const d of rs.docs){const r=d.data(),t=r.t.toMillis();S.last=Math.max(S.last,t);if(r.del)delete S.res[d.id];else S.res[d.id]={uid:r.uid,k:r.k,d:r.d,n:r.n,h:r.h,pl:r.pl||'',t}}
 for(const i in S.res){const m=S.mem[S.res[i].uid];if(!m||S.res[i].t<m.j)delete S.res[i]}
 S.at=Date.now()}
function out(t){reset({uid:S.uid,email:S.email,name:S.name,gid:'',up:{},res:{},mem:{},last:0,loaded:1});if(t)ask(t,'',[['OK']])}
async function leave(){ // eigene Daten aus der Gruppe und der Datenbank nehmen, auf dem iPhone bleibt alles
 const gid=S.gid;if(run)await run;gen++;
 const ms=(await slow(getDocs(members(gid)))).docs.filter(d=>d.id!=S.uid).sort((a,b)=>a.data().j.toMillis()-b.data().j.toMillis()),G=(await slow(getDoc(P('groups',gid)))).data();
 await wipe(await refs(ms.length?query(results(gid),where('uid','==',S.uid)):results(gid)));await wipe(await refs(meRounds()));
 const b=writeBatch(db);if(G.owner==S.uid){if(ms.length)b.update(P('groups',gid),{owner:ms[0].id});else{b.delete(P('invites',G.code));b.delete(P('groups',gid))}}
 b.delete(P('groups',gid,'members',S.uid));b.set(P('users',S.uid),{name:S.name,gid:''});await slow(b.commit());out()}
async function kick(uid){if(run)await run;const gid=S.gid,c=newCode(),b=writeBatch(db);
 b.delete(P('groups',gid,'members',uid));b.delete(P('invites',S.code));b.update(P('groups',gid),{code:c});b.set(P('invites',c),{gid,name:S.gname});await slow(b.commit());S.code=c;
 await wipe(await refs(query(results(gid),where('uid','==',uid))));await sync()}
async function found(name){const gid=rnd(20,AB),c=newCode(),b=writeBatch(db);
 b.set(P('groups',gid),{name,owner:S.uid,code:c});b.set(P('groups',gid,'members',S.uid),{name:S.name,j:serverTimestamp(),code:c});b.set(P('invites',c),{gid,name});b.set(P('users',S.uid),{name:S.name,gid});
 await slow(b.commit());Object.assign(S,{gid,gname:name,owner:S.uid,code:c});entered()}
async function join(c){const i=await slow(getDoc(P('invites',c)));if(!i.exists())throw{de:'Diesen Code gibt es nicht. Lass dir den aktuellen Code geben.'};
 const {gid,name}=i.data(),b=writeBatch(db);b.set(P('groups',gid,'members',S.uid),{name:S.name,j:serverTimestamp(),code:c});b.set(P('users',S.uid),{name:S.name,gid});await slow(b.commit());
 Object.assign(S,{gid,gname:name,code:c});invite='';entered()}
function entered(){gen++;S.up={};S.res={};S.last=0;S.miss=0;delete S.since;if(!SB.done().length)S.since=Date.now();tab='feed';keep()}

/* ---- Ansichten ---- */
const V=()=>$('v-group'),nm=u=>u==S.uid?'Du':S.mem[u]?.name||'Kollege';
const inp=(id,l,x)=>`<label for="${id}">${l}</label><input id="${id}" ${x}>`,btn=(x,t,c='btn')=>`<button type="button" class="${c}" data-x="${x}">${t}</button>`;
const chips=(x,o,v)=>`<div class="chips">${o.map(([k,n])=>`<button data-x="${x}" data-v="${k}" aria-pressed="${k==v}">${n}</button>`).join('')}</div>`;
const tip='<div class="tip" id="q-msg" role="status"></div>';
const PS=[['30','30 Tage'],['365','12 Monate'],['all','Gesamt']];
const soft=()=>{if(SB.view()=='group'&&!/INPUT|TEXTAREA/.test(document.activeElement?.tagName)&&!busy)render()};
function render(){const v=V();if(!v)return;
 if(!ready){v.innerHTML='<h1>Gruppe</h1><p class="mute">Einen Moment …</p>';return}
 v.innerHTML=!auth.currentUser?sign():!S.loaded?`<h1>Gruppe</h1><p class="news">${err||'Dein Profil wird geladen …'}</p>${err?btn('sync','Noch einmal versuchen'):''}${btn('logout','Abmelden')}`:!S.name?noname():!S.gid?nogroup():main()}
function sign(){const n=mode=='new';return`<h1>Gruppe</h1><p style="margin-top:8px">Vergleiche deine Ergebnisse mit Kollegen. Dafür brauchst du ein Profil.</p>
 ${SB.installed()?'':`<p class="news">Am iPhone zuerst installieren: „Teilen“, dann „Zum Home-Bildschirm“. Öffne die App über das neue Symbol und melde dich erst dort an.${invite?` Dein Einladungscode: ${esc(show(invite))}`:''}</p>`}
 ${chips('mode',[['new','Neues Profil'],['old','Anmelden']],mode)}<form id="q-form" novalidate>${n?inp('q-name','Name, wie ihn Kollegen sehen','maxlength="40" autocomplete="name"'):''}${inp('q-mail','E-Mail','type="email" inputmode="email" autocapitalize="off" autocomplete="username"')}${inp('q-pw',n?'Passwort, mindestens 6 Zeichen':'Passwort',`type="password" autocomplete="${n?'new':'current'}-password"`)}
 ${n?`<label class="ck"><input type="checkbox" id="q-ok"><span>Ich habe den Datenschutzhinweis gelesen und bin einverstanden.</span></label>${btn('privacy','Datenschutzhinweis lesen','txt')}`:''}${tip}<button class="pri">${n?'Profil anlegen':'Anmelden'}</button></form>${n?'':`<p style="text-align:center;margin-top:12px">${btn('forgot','Passwort vergessen','txt')}</p>`}`}
const noname=()=>`<h1>Gruppe</h1><form id="q-form">${inp('q-name','Name, wie ihn Kollegen sehen','maxlength="40"')}${tip}<button class="pri">Weiter</button></form>`;
const nogroup=()=>`<h1>Hallo ${esc(S.name)}</h1><p style="margin-top:8px">Tritt einer Gruppe bei oder gründe selbst eine. Es wird noch nichts geteilt.</p>
 <section class="ch"><h2>Einladung einlösen</h2>${inp('q-code','Code',`autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="ABCD-EFGH" value="${esc(show(invite))}"`)}${btn('join','Beitreten')}</section>
 <section class="ch"><h2>Neue Gruppe</h2>${inp('q-gname','Name der Gruppe','maxlength="40" autocomplete="off"')}${btn('found','Gruppe gründen')}</section>${tip}${account_()}`;
const account_=()=>`<section class="ch"><h2>Profil</h2><p>${esc(S.name)}, ${esc(S.email||'')}</p>${btn('rename','Namen ändern')}${btn('privacy','Datenschutzhinweis')}${btn('logout','Abmelden')}${btn('delete','Profil und Daten löschen','btn danger')}</section>`;
function main(){if(who&&S.mem[who])return person();
 const n=older().length;
 return`<h1>${esc(S.gname||'Gruppe')}</h1>${chips('tab',[['feed','Übersicht'],['cmp','Vergleich'],['grp','Mitglieder']],tab)}
 ${S.since==null?`<div class="news">Willst du ${n==1?'deine bisherige Runde':`deine ${n} bisherigen Runden`} mit der Gruppe teilen? Kollegen sehen Datum, Platz, Disziplin und Ergebnis.${btn('all','Ja, bisherige Runden teilen')}${btn('fresh','Nur neue Runden teilen')}</div>`:''}
 ${S.miss?`<div class="news">${S.miss} ${S.miss==1?'Runde liegt':'Runden liegen'} in deinem Konto, aber nicht auf diesem Gerät. Uhrzeit je Schuss, Notizen und Preise kommen nur aus einer Sicherung.${btn('pull','Runden holen')}</div>`:''}
 ${err?`<p class="news">${esc(err)}</p>`:''}${{feed,cmp,grp}[tab]()}`}
const all=()=>Object.values(S.res),q=r=>r.n?r.h/r.n:0;
const line=r=>`<b class="num">${r.h} / ${r.n}</b>`;
function feed(){const G=new Map();for(const r of all().sort((a,b)=>b.d-a.d)){if(!G.has(r.d))G.set(r.d,[]);G.get(r.d).push(r)}
 const foot=`<p class="mute" style="margin-top:20px;font-size:14px">${S.at?`Stand: ${ds(S.at)}, ${hm(S.at)} Uhr`:'Noch nicht abgeglichen'}</p>${btn('sync','Aktualisieren')}`;
 if(!G.size)return`<p class="empty mute">Noch keine geteilte Runde. Sobald jemand eine Runde beendet, steht sie hier.${Object.keys(S.mem).length<2?' Lade unter „Mitglieder“ deine Kollegen ein.':''}</p>${foot}`;
 return[...G].slice(0,40).map(([d,a])=>`<div class="day"><h3>${SB.dl(day2(d))}</h3>${Object.keys(D).map(k=>{const x=a.filter(r=>r.k==k).sort((a,b)=>q(b)-q(a)||b.h-a.h);if(!x.length)return'';
  const duel=new Set(x.map(r=>r.uid)).size>1;return`<p class="kh">${D[k][0]}${duel?'<span class="mute">, Rangliste des Tages</span>':''}</p>${x.map(r=>`<button class="fr" data-x="who" data-v="${esc(r.uid)}"><span class="num">${duel?1+x.filter(y=>q(y)>q(r)).length+'.':''}</span><span><b>${esc(nm(r.uid))}</b>${r.pl?`<small class="mute">${esc(r.pl)}</small>`:''}</span>${line(r)}</button>`).join('')}`}).join('')}</div>`).join('')+foot}
const range=()=>{const l=fp=='all'?0:day(Date.now()-fp*864e5);return all().filter(r=>r.d>=l)};
const sum=a=>a.reduce((s,r)=>({n:s.n+r.n,h:s.h+r.h}),{n:0,h:0});
const picks=()=>{fk||=Object.keys(D).find(k=>all().some(r=>r.k==k))||'trap';return chips('fk',Object.entries(D).map(([k,d])=>[k,d[0]]),fk)+chips('fp',PS,fp)};
function cmp(){const h=picks(),a=range().filter(r=>r.k==fk),L=Object.keys(S.mem).map(u=>{const x=a.filter(r=>r.uid==u),s=sum(x);return{u,x,s,best:x.length?x.reduce((m,r)=>r.h>m.h?r:m):null}}).sort((x,y)=>q(y.s)-q(x.s)||y.x.length-x.x.length);
 return h+`<section class="ch"><h2>${D[fk][0]} im Vergleich</h2><p>Trefferquote mit beiden Schüssen. Tippe auf einen Namen für den direkten Vergleich.</p>${L.map(({u,x,s,best})=>`<button class="cr" data-x="who" data-v="${esc(u)}">${row(esc(nm(u)),s.h,s.n,u==S.uid?'--h1':'--h2')}<small class="mute">${best?`${x.length} ${x.length==1?'Runde':'Runden'}, beste ${best.h} / ${best.n}`:'Keine Runde in diesem Zeitraum'}</small></button>`).join('')}</section>`}
function person(){const h=picks(),a=range(),me=who==S.uid,us=me?[who]:[S.uid,who],col=u=>u==S.uid?'--h1':'--h2';
 const last=u=>a.filter(r=>r.k==fk&&r.uid==u).sort((x,y)=>x.d-y.d||x.t-y.t).slice(-10),T=us.map(u=>[u,last(u)]).filter(x=>x[1].length>1),N=Math.max(0,...T.map(x=>x[1].length));
 const X=i=>44+i*(300/Math.max(1,N-1)),Y=v=>160-v*145;
 const chart=T.length?`<section class="ch"><h2>Verlauf ${D[fk][0]}</h2><p>Trefferquote der letzten Runden, höchstens 10, neueste rechts.</p><div class="key">${T.map(([u])=>`<span><span class="dot" style="--c:var(${col(u)})"></span>${esc(nm(u))}</span>`).join('')}</div><svg viewBox="0 0 354 170" role="img" aria-label="Verlauf der Trefferquote, Werte stehen unter Letzte Runden">${[0,.5,1].map(v=>`<line x1="44" x2="350" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="0" y="${Y(v)+4}">${v*100} %</text>`).join('')}${T.map(([u,x])=>{const o=N-x.length;return`<polyline fill="none" stroke="var(${col(u)})" stroke-width="2" points="${x.map((r,i)=>X(i+o)+','+Y(q(r))).join(' ')}"/>${x.map((r,i)=>`<circle cx="${X(i+o)}" cy="${Y(q(r))}" r="4.5" fill="var(${col(u)})" stroke="var(--bg)" stroke-width="2"/>`).join('')}`}).join('')}</svg></section>`:'';
 const ks=Object.keys(D).filter(k=>a.some(r=>r.k==k&&us.includes(r.uid)));
 return`<button class="txt" data-x="back">Zurück</button><h1>${me?'Deine Ergebnisse':'Du und '+esc(nm(who))}</h1>${h}${chart}
 <section class="ch"><h2>Alle Disziplinen</h2><p>Trefferquote im gewählten Zeitraum.</p>${ks.length?ks.map(k=>`<h3 style="margin-top:14px">${D[k][0]}</h3>${us.map(u=>{const s=sum(a.filter(r=>r.k==k&&r.uid==u));return row(esc(nm(u)),s.h,s.n,col(u))}).join('')}`).join(''):'<p class="mute">Keine Runde in diesem Zeitraum.</p>'}</section>
 <section class="ch"><h2>Letzte Runden</h2><p>${me?'Deine':'Von '+esc(nm(who))}, höchstens 20.</p>${a.filter(r=>r.uid==who).sort((x,y)=>y.d-x.d||y.t-x.t).slice(0,20).map(r=>`<div class="fr"><span></span><span><b>${D[r.k][0]}</b><small class="mute">${ds(day2(r.d))}${r.pl?', '+esc(r.pl):''}</small></span>${line(r)}</div>`).join('')}</section>`}
function grp(){const o=S.owner==S.uid,n=older().length;return`<section class="ch"><h2>Einladen</h2><p>Wer diesen Code hat, kann beitreten. Gib ihn nur an Kollegen weiter.</p><div class="num" style="font-size:34px;letter-spacing:.04em;user-select:all;-webkit-user-select:all">${esc(show(S.code))}</div>${btn('share','Einladung senden')}</section>
 <section class="ch"><h2>Mitglieder</h2>${Object.entries(S.mem).sort((a,b)=>a[1].j-b[1].j).map(([u,m])=>`<div class="fr"><span></span><span><b>${esc(m.name)}${u==S.uid?' (du)':''}</b><small class="mute">${u==S.owner?'Verwaltet die Gruppe':'dabei seit '+ds(m.j)}</small></span>${o&&u!=S.uid?`<button class="txt danger" data-x="kick" data-v="${esc(u)}">Entfernen</button>`:''}</div>`).join('')}</section>
 <section class="ch"><h2>Was du teilst</h2><p>Kollegen sehen Name, Datum, Platz, Disziplin und Ergebnis. Die Treffer je Taube liegen in deinem Konto und sind für Kollegen gesperrt. Notizen, Preise und Fehlerursachen verlassen dieses iPhone nicht.</p>${S.since!=null&&n?btn('all',n==1?'Eine ältere Runde auch teilen':`${n} ältere Runden auch teilen`):''}${btn('leave','Gruppe verlassen','btn danger')}</section>${account_()}`}
const PRIV=()=>`<h2>Datenschutzhinweis</h2><p><b>Wer ist verantwortlich?</b><br>${esc(CF.contact||'')}</p>
<p><b>Was wird gespeichert?</b><br>Name, E-Mail, Passwort (verschlüsselt, für niemanden lesbar) und deine Gruppe. Sobald du in einer Gruppe bist und Runden teilst, pro Runde: Beginn, Ende, Platz, Disziplin, Ergebnis und Treffer je Taube.</p>
<p><b>Wer sieht was?</b><br>Mitglieder deiner Gruppe sehen Name, Datum, Platz, Disziplin und Ergebnis und behalten eine Kopie davon auf ihrem Gerät, bis ihre App das nächste Mal abgleicht. Der Betreiber der App kann technisch alles einsehen, was in der Datenbank liegt, außer Passwörtern. Notizen, Preise, Wetter, Flugrichtung und Fehlerursachen bleiben auf deinem Gerät.</p>
<p><b>Wozu und auf welcher Grundlage?</b><br>Nur für den Vergleich in deiner Gruppe, mit deiner Einwilligung. Du kannst sie jederzeit widerrufen, indem du die Gruppe verlässt oder dein Profil löschst. Es gibt keine Werbung und keine Auswertung durch Dritte.</p>
<p><b>Wo liegen die Daten?</b><br>Bei Google Firebase. Ergebnisse liegen in der EU. Die Anmeldung (E-Mail, Passwort, IP-Adresse, Gerätekennung des Browsers) verarbeitet Google in den USA. Die App selbst wird von GitHub ausgeliefert, das dabei die IP-Adresse sieht.</p>
<p><b>Wie lange?</b><br>Bis du sie löschst. Verlässt du die Gruppe, werden deine Runden aus der Datenbank entfernt. Löschst du dein Profil, auch Name und E-Mail. Google entfernt Anmeldedaten danach innerhalb von 180 Tagen aus seinen Sicherungen, IP-Adressen nach einigen Wochen.</p>
<p><b>Deine Rechte</b><br>Du kannst Auskunft, Berichtigung, Löschung, Einschränkung und eine Kopie deiner Daten verlangen und dich bei der Österreichischen Datenschutzbehörde (dsb.gv.at) beschweren.</p>`;

/* ---- Bedienung ---- */
const say=t=>{const m=$('q-msg');if(m){m.textContent=t;m.scrollIntoView({block:'nearest'})}else ask(esc(t),'',[['OK']])};
async function work(f){if(busy)return;busy=true;V().setAttribute('aria-busy','true');let e0;try{await f()}catch(e){e0=e}busy=false;V().removeAttribute('aria-busy');if(e0)say(msg(e0));else render()}
function field(title,p,label,attr,ok,f){const d=$('dlg');d.onclick=null;d.innerHTML=`<h2>${title}</h2><p>${p}</p><form><label for="q-f">${label}</label><input id="q-f" ${attr}><button>${ok}</button><button type="button" id="q-no">Abbrechen</button></form>`;$('q-no').onclick=()=>d.close();d.querySelector('form').onsubmit=e=>{e.preventDefault();const v=$('q-f').value;if(!v.trim())return;d.close();f(v)};d.showModal()}
const drop=()=>signOut(auth);
const X={mode:v=>{mode=v;render()},tab:v=>{tab=v;render()},fk:v=>{fk=v;render()},fp:v=>{fp=v;render()},who:v=>{who=v;$('main').scrollTop=0;render()},back:()=>{who=null;render()},
 sync:()=>work(sync),
 privacy:()=>{const d=$('dlg');d.innerHTML=PRIV()+'<button>Schließen</button>';d.onclick=e=>{if(e.target==d||e.target.closest('button'))d.close()};d.showModal();d.scrollTop=0},
 forgot:()=>{const m=$('q-mail').value.trim();if(!m)return say('Trag zuerst oben deine E-Mail ein.');work(async()=>{await slow(sendPasswordResetEmail(auth,m));throw{de:'Wenn es dieses Profil gibt, ist eine E-Mail zum Zurücksetzen unterwegs. Schau auch im Spam-Ordner nach.'}})},
 join:()=>{const c=$('q-code').value.toUpperCase().replace(/^.*[?&]G=/,'').replace(/[^A-Z0-9]/g,'');if(c.length!=8)return say('Der Code hat 8 Zeichen, zum Beispiel ABCD-EFGH.');work(async()=>{await join(c);await sync()})},
 found:()=>{const n=$('q-gname').value.trim();if(!n)return say('Gib der Gruppe einen Namen.');work(async()=>{await found(n);await sync()})},
 all:()=>{S.since=0;keep();work(sync)},fresh:()=>{S.since=Date.now();keep();work(sync)},
 pull:()=>work(async()=>{const n=await pull();ask(`${n} ${n==1?'Runde':'Runden'} geholt`,'',[['OK']])}),
 share:async()=>{const url=location.origin+location.pathname+'?g='+S.code,t=`Komm in meine Schießbuch-Gruppe „${S.gname}“.\n1. Link in Safari öffnen, „Teilen“, dann „Zum Home-Bildschirm“\n2. App über das Symbol öffnen, „Gruppe“, Profil anlegen\n3. Code eingeben: ${show(S.code)}\n${url}`;
  try{if(navigator.share)await navigator.share({text:t});else{await navigator.clipboard.writeText(t);ask('Einladung kopiert','Füge sie in eine Nachricht ein.',[['OK']])}}catch(e){if(e?.name!='AbortError')ask('Einladung',esc(t).replace(/\n/g,'<br>'),[['OK']])}},
 kick:v=>ask(`${esc(nm(v))} entfernen?`,'Die geteilten Ergebnisse verschwinden aus der Gruppe. Der Einladungscode ändert sich.',[['Abbrechen'],['Entfernen',()=>work(()=>kick(v)),'danger']]),
 leave:()=>ask('Gruppe verlassen?','Deine Runden werden aus der Datenbank gelöscht. Auf diesem iPhone bleiben sie.'+(S.owner==S.uid?Object.keys(S.mem).length>1?' Die Verwaltung geht an das Mitglied, das am längsten dabei ist.':' Du bist allein in der Gruppe, sie wird aufgelöst.':''),[['Bleiben'],['Verlassen',()=>work(leave),'danger']]),
 rename:()=>field('Namen ändern','','Name',`maxlength="40" value="${esc(S.name)}"`,'Speichern',v=>work(async()=>{const name=v.trim(),b=writeBatch(db);b.set(P('users',S.uid),{name,gid:S.gid||''});if(S.gid)b.update(P('groups',S.gid,'members',S.uid),{name});await slow(b.commit());S.name=name;if(S.mem[S.uid])S.mem[S.uid].name=name;keep()})),
 logout:()=>{const n=due().length;ask('Abmelden?',`Deine Runden bleiben auf diesem iPhone.${n?` ${n} ${n==1?'Runde ist':'Runden sind'} noch nicht geteilt.`:''}`,[['Abbrechen'],['Abmelden',()=>work(drop)]])},
 delete:()=>field('Profil löschen?','Name, E-Mail, Gruppe und alle geteilten Runden werden endgültig aus der Datenbank gelöscht. Auf diesem iPhone bleiben deine Runden.','Passwort zur Bestätigung','type="password" autocomplete="current-password"','Endgültig löschen',v=>work(async()=>{const u=auth.currentUser;
  await slow(reauthenticateWithCredential(u,EmailAuthProvider.credential(u.email,v)));if(S.gid)await leave();await wipe(await refs(meRounds()));const b=writeBatch(db);b.delete(P('users',u.uid));await slow(b.commit());await slow(deleteUser(u));reset({});ask('Profil gelöscht','Deine Runden sind weiter auf diesem iPhone.',[['OK']])}))};
$('main').addEventListener('click',e=>{const b=e.target.closest('#v-group [data-x]');if(b)X[b.dataset.x](b.dataset.v)});
$('main').addEventListener('submit',e=>{if(e.target.id!='q-form')return;e.preventDefault();const val=i=>$(i)?.value.trim(),name=val('q-name');
 if($('q-name')&&!name)return say('Trag deinen Namen ein.');
 if(auth.currentUser)return work(async()=>{await slow(setDoc(P('users',S.uid),{name,gid:S.gid||''}));S.name=name;keep()});
 const m=val('q-mail'),p=$('q-pw').value;if(!m||!p)return say('Trag E-Mail und Passwort ein.');if($('q-ok')&&!$('q-ok').checked)return say('Bitte bestätige den Datenschutzhinweis.');
 document.activeElement?.blur();
 work(async()=>{hold=true;try{if(mode=='new'){const c=await slow(createUserWithEmailAndPassword(auth,m,p));reset({});await slow(setDoc(P('users',c.user.uid),{name,gid:''}))}else{await slow(signInWithEmailAndPassword(auth,m,p));reset({})}}finally{hold=false}await load();if(S.gid)await sync()})});
let hold=false;
onAuthStateChanged(auth,u=>{if(hold)return;ready=true;if(!u){if(S.uid)reset({})}else if(S.uid&&S.uid!=u.uid)reset({});soft();if(u)sync()});
addEventListener('online',()=>sync());
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Date.now()-(S.at||0)>6e4)sync()});
window.Gruppe={render(){render();if(ready&&auth.currentUser&&Date.now()-(S.at||0)>6e4)sync()},inGroup:()=>!!S.gid,
 changed(){if(!S.gid||S.since==null)return;clearTimeout(timer);timer=setTimeout(()=>{if(due().length||gone().length)sync()},2500)}};
if(SB.view()=='group')window.Gruppe.render();
