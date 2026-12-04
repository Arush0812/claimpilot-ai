import { copyFile, readdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
// Cache only build-owned assets. User evidence, Firebase and other requests bypass this cache.
const assets = (await readdir("dist/assets")).map((f) => "/assets/" + f);
const paths = ["/index.html", "/mark.svg", "/manifest.webmanifest", ...assets];
const hash = createHash("sha256")
  .update(await readFile("dist/index.html"))
  .update(paths.join(","))
  .digest("hex")
  .slice(0, 16);
const source = `const name='claimpilot-shell-${hash}',paths=${JSON.stringify(paths)};
self.addEventListener('install',event=>event.waitUntil(caches.open(name).then(cache=>cache.addAll(paths))));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('claimpilot-shell-')&&k!==name).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{const url=new URL(event.request.url);if(event.request.method!=='GET'||url.origin!==self.location.origin)return;
if(event.request.mode==='navigate'){event.respondWith(fetch(event.request).catch(()=>caches.open(name).then(c=>c.match('/index.html'))));return}
if(paths.includes(url.pathname))event.respondWith(caches.open(name).then(async cache=>(await cache.match(url.pathname))||fetch(event.request)));});`;
await writeFile("dist/sw.js", source);
await copyFile(
  "node_modules/@fontsource/inter/LICENSE",
  "dist/Inter-LICENSE.txt",
);
