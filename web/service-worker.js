const CACHE='mtcs-static-v18';
const FILES=['./','./index.html','./styles.css','./app.js','./portal-import.mjs','./portal-ui.mjs','./portal-batch.mjs','./native-intake.mjs','./native-review.mjs','./reminders.mjs','./affidavit.mjs','./attempts.mjs','./records.mjs','./field-region.mjs','./read-choices.mjs','./review-fields.mjs','./addresses.mjs','./affidavit-print.css','./intake.mjs','./party-fields.mjs','./layout-fields.mjs','./packet-context.mjs','./model.mjs','./vault.mjs','./storage.mjs','./sync-ui.mjs','./sync-client.mjs','./sync-merge.mjs','./detainers.mjs','./pdf-review.mjs','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('mtcs-static-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if (event.request.method!=='GET'||url.origin!==self.location.origin) return;
  event.respondWith(caches.match(event.request).then(hit=>hit||fetch(event.request)));
});
