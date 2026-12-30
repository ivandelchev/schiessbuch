# schiessbuch
Dokumentation und Analyse Tontauben schießen

- `app/index.html`: Quelle der App, `app/src-web/gruppe.js`: Gruppe mit Kollegen (Firebase)
- `app/src-web/build.py`: baut `app/web/`, das als Branch `gh-pages` veröffentlicht wird. Die Gruppe erscheint nur mit `app/src-web/firebase-web.json` (apiKey, projectId, appId, authDomain, contact)
- `firebase/firestore.rules`: Zugriffsregeln der Datenbank
- `test/`: `npm install`, Emulatoren mit `test/node_modules/.bin/firebase emulators:start --project demo-sb`, dann `node rules.mjs` und `node app.mjs`
