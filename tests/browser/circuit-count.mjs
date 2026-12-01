import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const engines=createRequire(import.meta.url)(process.env.CLIMBLOG_PLAYWRIGHT_MODULE||'playwright');
const engine=process.env.CLIMBLOG_BROWSER_ENGINE||'chromium',root=process.cwd(),artifacts=fs.mkdtempSync(path.join(os.tmpdir(),'climblog-circuit-count-'));
const server=http.createServer((req,res)=>{
 const name=new URL(req.url,'http://localhost').pathname;
 if(!/^\/(?:index\.html|config\.js|service-worker\.js|manifest\.webmanifest|assets\/[\w./-]+)?$/.test(name)){res.writeHead(404);res.end();return;}
 const file=path.resolve(root,'.'+(name==='/'?'/index.html':name));
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404);res.end();return;}
 res.writeHead(200,{'Content-Type':/\.m?js$/.test(file)?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.gif')?'image/gif':file.endsWith('.png')?'image/png':file.endsWith('.svg')?'image/svg+xml':'text/html'});
 res.end(name==='/config.js'?'window.CLIMBLOG_CONFIG={};':fs.readFileSync(file));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;let browser;
try{
 browser=await engines[engine].launch({headless:true,...(engine==='chromium'?{executablePath:process.env.CLIMBLOG_BROWSER||'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{})});
 for(const [width,theme] of (engine==='webkit'?[[390,'dark']]:[[320,'light'],[390,'dark'],[1280,'light']])){
  const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'}),errors=[],external=[];
  await context.route('**/*',r=>(r.request().url().startsWith(origin)||r.request().url().startsWith('blob:'+origin+'/'))?r.continue():(external.push(r.request().url()),r.abort()));
  const page=await context.newPage();page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));await page.clock.install({time:new Date('2026-12-01T10:00:00Z')});await page.clock.pauseAt(new Date('2026-12-01T10:01:00Z'));
  await page.goto(origin);await page.waitForFunction(()=>window.climbLogAuthReady===true);
  await page.evaluate(theme=>window.climbLogStateApi.apply({gyms:[{name:'テストジム',grades:[['4級','#77aa66'],['3級','#ee8833']]}],preferences:{...window.climbLogStateApi.get().preferences,theme}}),theme);
  const panel=page.locator('.gradeCircuit'),flush=()=>page.evaluate(()=>navigator.locks.request('climbLogGradeCircuit:'+window.climbLogAccountId,()=>{}));
  const act=async action=>{await panel.locator('[data-circuit="'+action+'"]').click();await flush();};
  const open=async()=>{await page.locator('#calendarTab').click();await page.locator('#calendarView [data-open-workout]').click();await page.locator('[data-workout-act=grade-circuit]').click();};
  const draft=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('climbLogGradeCircuit:'+window.climbLogAccountId)));
  const settings=async()=>{if(!await panel.locator('.circuitSettings').evaluate(el=>el.open))await panel.locator('.circuitSettings summary').click();};
  const total=async value=>{await settings();await panel.locator('[data-form=total] [name=total]').fill(value);await panel.getByRole('button',{name:'総課題数を変更',exact:true}).click();await flush();};
  const grade=async id=>{await panel.locator('[data-grade-id="'+id+'"]').click();await flush();};
  // Start without either total, then populate the first grade with numbered cards.
  await open();await panel.locator('[name=grade][value="1"]').check();await panel.locator('[data-setup-start]').click();await flush();
  assert.equal(await panel.locator('[data-route-index]').count(),0);assert.ok(await panel.locator('[name=numbered]').isChecked());
  await total('3');assert.equal(await panel.locator('[data-route-index]').count(),3);assert.match(await panel.locator('.circuitMessage').innerText(),/3課題の番号/);
  let s=await draft();assert.equal(s.grades[0].total,3);assert.equal(s.grades[1].total,null);assert.equal(s.total,null);assert.equal(s.routes.length,3);
  const same=JSON.stringify(s);await total('3');assert.equal(JSON.stringify(await draft()),same);
  await act('start');await settings();assert.ok(await panel.locator('[data-form=total] [name=total]').isDisabled());assert.match(await panel.locator('.circuitSettings').innerText(),/登攀中は変更できません/);
  await page.clock.fastForward(12000);await act('sent');await panel.locator('.circuitNotes summary').click();await panel.locator('[data-note=route]').fill('元の課題メモ');await panel.locator('[data-note=session]').fill('今日のメモ');await flush();
  await page.clock.fastForward(8000);await total('5');s=await draft();assert.equal(s.routes.length,5);assert.equal(s.routes[0].sends,1);assert.equal(s.routes[0].note,'元の課題メモ');assert.equal(s.memo,'今日のメモ');assert.equal(s.timing.climbMs,12000);assert.equal(s.timing.phase,'rest');
  const unchanged=JSON.stringify(s);await total('2');assert.equal(JSON.stringify(await draft()),unchanged);assert.match(await panel.locator('.circuitMessage').innerText(),/登録済み/);assert.equal(await panel.locator('[name=total]').inputValue(),'2');
  // A quota failure must leave the stored draft and typed total intact for retry.
  await page.evaluate(()=>{const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k.startsWith('climbLogGradeCircuit:')){Storage.prototype.setItem=original;throw new Error('テスト用容量不足');}return original.call(this,k,v);};});
  await total('6');assert.match(await panel.locator('.circuitMessage').innerText(),/テスト用容量不足/);assert.equal(JSON.stringify(await draft()),unchanged);assert.equal(await panel.locator('[name=total]').inputValue(),'6');
  await total('6');assert.equal(await panel.locator('[data-route-index]').count(),6);
  await settings();assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));await panel.locator('[data-form=total]').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(artifacts,engine+'-'+width+'-'+theme+'-settings.png')});
  // Marked/tape problems keep the total-only path; no numbered cards are invented.
  await grade('grade-1');await act('add');await act('tape');await panel.locator('[name=wall]').fill('ルーフ左');await panel.locator('form button.primary').click();await flush();
  await settings();assert.equal(await panel.locator('[name=numbered]').isChecked(),false);await total('2');assert.equal(await panel.locator('[data-route-index]').count(),1);assert.equal((await draft()).total,8);
  await act('close');await page.reload();await page.waitForFunction(()=>window.climbLogAuthReady===true);await open();assert.equal((await draft()).routes.length,7);
  await grade('grade-0');assert.equal(await panel.locator('[data-route-index]').count(),6);assert.match(await panel.locator('.circuitCurrent').innerText(),/完登 1回/);
  await act('start');await page.clock.fastForward(4000);await act('fall');await act('finish');await act('save');await panel.waitFor({state:'hidden'});
  const state=await page.evaluate(()=>window.climbLogStateApi.get());assert.equal(state.records.length,1);assert.equal(state.records[0].sends,1);assert.equal(state.records[0].tries,2);assert.equal(state.records[0].circuitTotal,6);
  const saved=state.workoutReceipts[0].circuitSession;assert.equal(saved.routes.length,7);assert.equal(saved.memo,'今日のメモ');assert.equal(saved.timing.climbMs,16000);assert.ok(saved.timing.restMs>=8000);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);console.log('PASS '+engine+' '+width+' '+theme+' unknown-total/add/increase/no-duplicates/validation/quota/tape/reload/timer/notes/save');await context.close();
 }
 console.log('Screenshots: '+artifacts);
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
