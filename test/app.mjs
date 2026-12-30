// Durchlauf der ganzen App gegen die Firebase-Emulatoren. Vorher: Emulatoren starten, mit SB_OUT/SB_FB nach OUT bauen
import {createRequire} from 'module';import http from 'http';import fs from 'fs';import path from 'path';
const {chromium,devices}=createRequire('/')('playwright'),OUT=process.env.SB_OUT||'/tmp/web',SHOT=process.env.SHOT||'/tmp/shot';fs.mkdirSync(SHOT,{recursive:true});
const T={'.html':'text/html','.js':'text/javascript','.png':'image/png','.woff2':'font/woff2','.webmanifest':'application/manifest+json'};
const srv=http.createServer((q,r)=>{let p=new URL(q.url,'http://x').pathname;if(p=='/')p='/index.html';try{const b=fs.readFileSync(OUT+p);r.writeHead(200,{'content-type':T[path.extname(p)]||'text/plain'});r.end(b)}catch{r.writeHead(404);r.end()}}).listen(8099);
const PJ='demo-sb',FS=`http://127.0.0.1:8080/emulator/v1/projects/${PJ}/databases/(default)/documents`,AU=`http://127.0.0.1:9099/emulator/v1/projects/${PJ}/accounts`;
await fetch(FS,{method:'DELETE'});await fetch(AU,{method:'DELETE'});
const admin=async p=>(await fetch(`http://127.0.0.1:8080/v1/projects/${PJ}/databases/(default)/documents/${p}`,{headers:{authorization:'Bearer owner'}})).json();
let ok=0,bad=0;const is=(n,c,x='')=>{c?ok++:(bad++,console.log('FEHLER',n,x))};
const b=await chromium.launch(),errs=[];
const H=864e5,now=Date.now(),round=(i,k,n,hits,days,x={})=>{const s=now-days*H-36e5;return['r'+i+'abcde'+i,{k,n,s,e:s+6e5,u:s+6e5,t:Array.from({length:n},(_,j)=>j<hits?(j%4==3?{a:0,ta:s+j*2e4,b:1,tb:s+j*2e4+900}:{a:1,ta:s+j*2e4}):{a:0,ta:s+j*2e4,b:0,tb:s+j*2e4+900,c:1}),...x}]};
const phone=async(name,rounds,url='')=>{const c=await b.newContext({...devices['iPhone 13'],defaultBrowserType:undefined,locale:'de-AT',timezoneId:'Europe/Vienna'});const p=await c.newPage();p.on('pageerror',e=>errs.push(name+': '+e.message));
 await p.addInitScript(r=>{if(!localStorage.schiessbuch1&&r)localStorage.schiessbuch1=JSON.stringify({rounds:Object.fromEntries(r),dirty:{},saved:0})},rounds);
 await p.goto('http://localhost:8099/'+url);return p};
const tx=p=>p.locator('#v-group').innerText(),tap=(p,x,v)=>p.click(`#v-group [data-x=${x}]${v?`[data-v="${v}"]`:''}`),dlg=(p,t)=>p.locator('#dlg button',{hasText:t}).click();
const idle=async p=>{await p.waitForTimeout(150);await p.waitForFunction(()=>!document.querySelector('#v-group').hasAttribute('aria-busy'))};
const reg=async(p,n)=>{await p.click('#n-group');await p.fill('#q-name',n);await p.fill('#q-mail',n.toLowerCase()+'@example.com');await p.fill('#q-pw','geheim123');await p.check('#q-ok');await p.click('#q-form .pri');await p.waitForSelector('#q-code')};
const store=p=>p.evaluate(()=>JSON.parse(localStorage.schiessbuch1).rounds);
const sync=async p=>{await tap(p,'tab','feed');await tap(p,'sync');await idle(p)};
const shot=(p,n)=>p.screenshot({path:`${SHOT}/${n}.png`});

const IR=[round(1,'trap',25,21,0,{pl:'Schießpark Süd',nt:'GEHEIMNOTIZ',pp:.31,pt:.25,w:['Wind']}),round(2,'trap',25,17,9,{pl:'Schießpark Süd'}),round(3,'jung',10,8,9),round(4,'trap',25,19,30)];
const I=await phone('Ivan',IR);const before=await store(I);
await I.click('#n-group');is('Einwilligung Pflicht',await(async()=>{await I.fill('#q-name','X');await I.fill('#q-mail','x@example.com');await I.fill('#q-pw','geheim123');await I.click('#q-form .pri');return(await tx(I)).includes('bestätige den Datenschutz')})());
await shot(I,'1-anmelden');await tap(I,'privacy');is('Datenschutz',(await I.locator('#dlg').innerText()).includes('Testkontakt'));await shot(I,'2-datenschutz');await dlg(I,'Schließen');
await reg(I,'Ivan');await shot(I,'3-gruppe-waehlen');
await I.fill('#q-gname','Tontaubenrunde');await tap(I,'found');await I.waitForSelector('#v-group [data-x=all]');
const uid=async p=>p.evaluate(()=>JSON.parse(localStorage['schiessbuch-gruppe']).uid),iu=await uid(I),gid=await I.evaluate(()=>JSON.parse(localStorage['schiessbuch-gruppe']).gid);
is('vor Zustimmung nichts hochgeladen',!(await admin(`users/${iu}/rounds`)).documents);
await tap(I,'all');await idle(I);await I.waitForFunction(()=>document.querySelector('#v-group').innerText.includes('21 / 25'));
const up=await admin(`users/${iu}/rounds`),rs=await admin(`groups/${gid}/results`);is('4 Runden hochgeladen',up.documents?.length==4&&rs.documents?.length==4);
is('keine Notiz, Preise, Wetter in Datenbank',!/GEHEIM|"pp"|"nt"|"w"|"pt"/.test(JSON.stringify([up,rs])));is('Ergebnis ohne Treffer je Taube',Object.keys(rs.documents[0].fields).every(k=>['uid','t','k','d','n','h','pl'].includes(k)));
is('lokale Runden unverändert',JSON.stringify(before)==JSON.stringify(await store(I)));
await tap(I,'tab','grp');const code=await I.locator('#v-group .num').first().innerText();await shot(I,'4-mitglieder');

const M=await phone('Max',[round(5,'trap',25,23,0,{pl:'Schießpark Süd'}),round(6,'trap',25,15,9),round(7,'rollhase',10,6,3)],'?g='+code.replace('-',''));
await reg(M,'Max');is('Code aus Link',await M.inputValue('#q-code')==code);
await M.fill('#q-code','AAAA-AAAA');await tap(M,'join');await idle(M);is('falscher Code',(await tx(M)).includes('gibt es nicht'));
await M.fill('#q-code',code.toLowerCase());await tap(M,'join');await M.waitForSelector('#v-group [data-x=fresh]');await tap(M,'fresh');await idle(M);
is('Max sieht Ivan',(await tx(M)).includes('Ivan'));is('Nur neue: nichts von Max',(await admin(`users/${await uid(M)}/rounds`)).documents==null);
await tap(M,'tab','grp');await tap(M,'all');await idle(M);is('Max teilt alte nach',(await admin(`users/${await uid(M)}/rounds`)).documents?.length==3);
await sync(I);const f=await tx(I);is('Rangliste des Tages',f.includes('Rangliste des Tages')&&f.indexOf('23 / 25')<f.indexOf('21 / 25'),f);await shot(I,'5-uebersicht');
await tap(I,'tab','cmp');const c=await tx(I);is('Vergleich Quote Ivan 76 % und Max 76 %',c.includes('57 / 75')&&c.includes('38 / 50'),c);await shot(I,'6-vergleich');
await I.locator('#v-group .cr',{hasText:'Max'}).click();is('direkter Vergleich',(await tx(I)).includes('Du und Max'));await I.screenshot({path:SHOT+'/7-direkt.png',fullPage:true});await I.evaluate(()=>document.querySelector('#main').scrollTop=350);await shot(I,'8-direkt-unten');await tap(I,'back');

// neue Runde wird von selbst geteilt, offline erst nachher
const shoot=async(p,n)=>{await p.click('nav [data-v=start]');await p.click('#disc [data-k=jung]');for(let i=0;i<10;i++){if(i<n)await p.click('#s-hit');else{await p.click('#s-miss');await p.waitForTimeout(370);await p.click('#s-miss')}await p.waitForTimeout(370)}if(n<10)await dlg(p,'Überspringen')};
await I.evaluate(()=>navigator.serviceWorker.ready);await I.waitForTimeout(500);
await I.context().setOffline(true);await I.reload();await I.click('#n-group');is('offline: Gruppe aus dem Speicher',(await tx(I)).includes('Tontaubenrunde'),await tx(I));
await shoot(I,9);is('offline: Runde gespeichert',Object.values(await store(I)).length==5);await I.waitForTimeout(3000);is('offline: Datenbank noch alt',(await admin(`users/${iu}/rounds`)).documents.length==4);
await I.click('#n-group');await I.waitForTimeout(500);await shot(I,'9-offline');
await I.context().setOffline(false);await I.waitForTimeout(4000);is('nach Empfang geteilt',(await admin(`users/${iu}/rounds`)).documents.length==5);
await sync(M);is('Max sieht neue Runde',(await tx(M)).includes('9 / 10'));
// ändern und löschen
await I.click('nav [data-v=log]');await I.locator('#v-log [data-r]').first().click();await I.click('#del');await dlg(I,'Endgültig');await I.waitForTimeout(4000);await sync(M);is('gelöschte Runde verschwindet',!(await tx(M)).includes('9 / 10'));is('gelöscht in Datenbank',(await admin(`users/${iu}/rounds`)).documents.length==4);
// zweites Gerät mit demselben Profil
const I2=await phone('Ivan2',null);await I2.click('#n-group');await tap(I2,'mode','old');await I2.fill('#q-mail','ivan@example.com');await I2.fill('#q-pw','falsch123');await I2.click('#q-form .pri');await idle(I2);is('falsches Passwort',(await tx(I2)).includes('stimmt nicht'),await tx(I2));
await I2.fill('#q-pw','geheim123');await I2.click('#q-form .pri');await I2.waitForSelector('#v-group [data-x=pull]');await tap(I2,'pull');await I2.waitForSelector('#dlg[open]');await dlg(I2,'OK');const s2=await store(I2);is('Runden geholt',Object.values(s2).length==4&&Object.values(s2).some(r=>r.t.filter(x=>x.a||x.b).length==21));
await I2.context().close();
// anderer Name auf demselben Stand, dann entfernen
await tap(I,'tab','grp').catch(async()=>{await I.click('#n-group');await tap(I,'tab','grp')});await tap(I,'kick');await dlg(I,'Entfernen');await idle(I);await I.waitForTimeout(500);const code2=await I.locator('#v-group .num').first().innerText();is('neuer Code nach Entfernen',code2!=code);is('Ergebnisse von Max weg',(await admin(`groups/${gid}/results`)).documents.every(d=>d.fields.uid.stringValue==iu));
await tap(M,'sync');await M.waitForSelector('#dlg[open]');is('Max informiert',(await M.locator('#dlg').innerText()).includes('nicht mehr in der Gruppe'));await dlg(M,'OK');is('Max: Datenbank leer, Handy voll',(await admin(`users/${await uid(M)}/rounds`)).documents==null&&Object.values(await store(M)).length==3);
await M.fill('#q-code',code2);await tap(M,'join');await M.waitForSelector('#v-group [data-x=all]');await tap(M,'all');await idle(M);
// Gründer löscht Profil, Max übernimmt
await sync(I);await tap(I,'tab','grp');await tap(I,'delete');await I.fill('#q-f','geheim123');await dlg(I,'Endgültig');await I.waitForFunction(()=>document.querySelector('#dlg').innerText.includes('Profil gelöscht'));await dlg(I,'OK');
is('Ivan restlos weg',(await admin(`users/${iu}/rounds`)).documents==null&&(await admin(`users/${iu}`)).error?.code==404&&!JSON.stringify(await admin(`groups/${gid}/results`)).includes(iu));
is('Runden noch auf dem Handy',Object.values(await store(I)).filter(r=>!r.del).length==4&&JSON.stringify(await store(I)).includes('GEHEIMNOTIZ'));
is('Konto gelöscht',(await(await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/'+PJ+'/accounts:query',{method:'POST',headers:{authorization:'Bearer owner','content-type':'application/json'},body:'{}'})).json()).userInfo?.length==1);
await sync(M);await tap(M,'tab','grp');is('Max verwaltet',(await tx(M)).includes('Verwaltet die Gruppe'));await tap(M,'leave');await dlg(M,'Verlassen');await M.waitForSelector('#q-code');is('Gruppe aufgelöst',(await admin(`groups/${gid}`)).error?.code==404&&!(await admin(`groups/${gid}/results`)).documents&&!(await admin('invites')).documents);
is('keine Skriptfehler',!errs.length,errs.join('\n'));console.log(ok,'bestanden,',bad,'fehlgeschlagen');await b.close();srv.close();process.exit(bad?1:0);
