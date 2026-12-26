import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'msedge'});
const ctx=await browser.newContext({viewport:{width:390,height:844}});ctx.setDefaultTimeout(12000);
const pages=await Promise.all(Array.from({length:4},()=>ctx.newPage()));
const [host,...guests]=pages;
let room;
try{
await Promise.all(pages.map(p=>p.goto((process.env.E2E_BASE_URL ?? "http://localhost:3000") + "/play",{waitUntil:"domcontentloaded"})));
await host.getByPlaceholder("Your name").fill("Host Test");
await host.getByPlaceholder("Friday Night Game").fill("Lobby QA");
const response=host.waitForResponse(r=>r.url().endsWith("/api/v1/rooms")&&r.request().method()==="POST");
await host.locator('button[type=submit]').first().click();room=(await (await response).json()).room;
await Promise.all(guests.map(async(p,i)=>{
await p.getByText("Join Room",{exact:true}).first().click();
await p.getByPlaceholder("Your name").fill("Guest "+(i+1));
await p.getByPlaceholder("A7K9P2").fill(room.code);
await p.locator('button[type=submit]').first().click();
await p.locator('.lobby-nxt2-player-name').nth(3).waitFor();
}));
await host.locator('.lobby-nxt2-player-name').nth(3).waitFor();
await guests[1].reload({waitUntil:"domcontentloaded"});
for(const [i,p] of pages.entries()){
const mine=await p.locator('.lobby-nxt2-player-name').filter({hasText:"(You)"}).innerText();
console.log(i,mine);assert.ok(mine.includes(i?'Guest '+i:'Host Test'));
assert.equal(await p.locator('.lobby-nxt2-player-name').count(),4)}
await Promise.all(guests.map(p=>p.locator(".lobby-nxt2-start-btn").click()));
await host.getByRole('button',{name:'Start Game'}).waitFor();
assert.ok(await host.locator('.lobby-nxt2-start-btn').isEnabled());console.log("4/4 ready, start enabled");
} catch(e){console.log(e.message.slice(0,220));for(const p of pages)console.log((await p.locator('body').innerText()).slice(-105));process.exitCode=1}finally{
if(room)for(const p of [...pages].reverse())if(p.url().includes('/lobby/')) console.log("leave",await p.evaluate(async id=>{const slot=sessionStorage.getItem("uno-seat");return (await fetch('/api/v1/rooms/'+id+'/leave',{method:'POST',headers:{'Content-Type':'application/json',...(slot?{'x-uno-seat':slot}:{})},body:'{}'})).status},room.id).catch(()=>0));
await browser.close()}
