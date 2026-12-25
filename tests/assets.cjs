// Static checks and service-worker routing. No browser or network required.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const read = file => fs.readFileSync(__dirname + '/../' + file, 'utf8');
const html = read('index.html');
const scripts = ['workspace.js','diagnostic.js','settings.js','plots.js','loading.js','movements.js','recovery.js','appearance.js','desktop-auth.js'].map(file => {
  assert(html.includes('src="' + file + '"'));
  const source = read(file);
  new vm.Script(source, {filename:file});
  return source;
});
const symbols = [...read('icons.svg').matchAll(/<symbol id="([^"]+)"/g)].map(m=>m[1]);
assert.equal(symbols.length, new Set(symbols).size);
for (const [,id] of [html,...scripts].join('\n').matchAll(/(?:icons\.svg#|data-icon="|uiIcon\('|icon: '|ico: ')([a-z][a-z0-9-]*)/g)) {
  assert(symbols.includes(id), 'Missing icon '+id);
}
for (const [,source] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) new vm.Script(source);
const scope = 'https://example.test/patrimoine-dashboard/';
const events = {};
const clients = {openWindow: async url=>url};
const self = { registration:{scope}, addEventListener:(name,fn)=>{events[name]=fn} };
vm.runInNewContext(read('sw.js'),{self, clients, URL});
async function click(url, tabs=[]) {
  clients.matchAll = async()=>tabs.map(url=>({url,focus:()=>url}));
  let result;
  events.notificationclick({notification:{close(){},data:{url}},waitUntil:promise=>{result=promise}});
  return result;
}
(async()=>{
  assert.equal(await click(undefined),scope);
  assert.equal(await click('../other/'),scope);
  assert.equal(await click('https://outside.test/'),scope);
  assert.equal(await click('#overview'),scope+'#overview');
  assert.equal(await click(null,['https://example.test/other/',scope+'#analyse']),scope+'#analyse');
  console.log('PASS inline scripts, '+symbols.length+' unique icons and notification routing.');
})().catch(err=>{console.error(err); process.exitCode=1});
