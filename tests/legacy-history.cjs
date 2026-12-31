// Reproduire les pertes de visibilité de d41614d sans navigateur ni donnée de production.
const {execFileSync}=require('node:child_process'),fs=require('node:fs'),vm=require('node:vm');
const assert=require('node:assert/strict');
const old=execFileSync('git',['show','d41614d:index.html'],{encoding:'utf8'});
const current=fs.readFileSync('index.html','utf8');
function fn(s,name){
 const pos=s.indexOf('      function '+name+'(');
 assert(pos>0);
 return s.slice(pos,s.indexOf('\n      }',pos)+8);
}
const accounts=['livret','livret','banque','banque','especes','especes'].map((type,i)=>({id:i+1,name:'Exemple '+i,type}));
const history=Array.from({length:9},(_,i)=>({month_date:'2025-0'+(i+1)+'-01',total:300+i,livret:200,banque:100+i,esp:0,
 accountValues:i===8?{1:120,2:80,3:70,4:38,5:0,6:0}:null}));
const env=vm.createContext({D:{accounts,history},readHistoryAccountValues:()=>({}),rootSeriesColor:()=>'',evoTypeColor:()=>'',accountIconName:()=>'',EVO_LINE_DASHES:[null]});
vm.runInContext(['normalizeHistoryAccountValues','historyAccountValuesForRow','evoSeriesList','collectHistoriqueAccountValues'].map(n=>fn(old,n)).join('\n'),env);
assert.equal(history.filter(r=>Object.keys(env.historyAccountValuesForRow(r)).length).length,1);
history[0].accountValues={91:230,1:70};
assert(!env.evoSeriesList().some(s=>s.key==='91'));
env.document={getElementById:()=>({querySelectorAll:()=>accounts.map(a=>({getAttribute:()=>String(a.id),value:history[0].accountValues[a.id]??''}))})};
const lost=env.collectHistoriqueAccountValues('edit');
assert.equal(lost.total,70);
assert(!Object.hasOwn(lost.values,'91'));
env.D.accounts=[accounts[0]];
assert.equal(env.historyAccountValuesForRow(history[1])[1],200);
vm.runInContext(fs.readFileSync('integrity.js','utf8')+'\n'+fn(current,'historyAccountValuesForRow')+'\n'+fn(current,'evoSeriesList'),env);
assert.equal(env.historyAccountValuesForRow(history[1]),null);
assert(env.evoSeriesList().some(s=>s.key==='91'));
assert.equal(env.historyAccountValuesForRow(history[8])[5],0);
const run=code=>vm.runInContext(code,env);
run("D.history[2]=integrity.decode({total:302,account_values:null},{1:500})");
assert.equal(history[2].accountValues,null);assert.equal(history[2].clue[1],500);
assert.equal(history[0].total,300);
assert.equal(run("integrity.timeline([{month_date:'2025-01-01'},{month_date:'2025-03-01'}])[1]"),null);
console.log('PASS d41614d reproduced: 9 totals, 1 breakdown, hidden ID, incomplete save, single account attribution. Candidate preserves IDs, gaps, zeros and local clues.');
