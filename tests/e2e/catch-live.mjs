import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch({channel:"msedge"});
try {
  const pages = await Promise.all([1280,390].map(async width => {
    const p = await browser.newPage({baseURL, viewport:{width,height:844}});
    await p.addInitScript(() => {
      window.tones = [];
      window.flights = 0;
      const schedule = AudioParam.prototype.setValueAtTime;
      AudioParam.prototype.setValueAtTime = function(value,time) {
        if (value === 247 || value === 165) window.tones.push(value);
        return schedule.call(this,value,time);
      };
      const animate = Element.prototype.animate;
      Element.prototype.animate = function(...args) {
        if (this.matches(".game-flying-card.back")) window.flights++;
        return animate.apply(this,args);
      };
    });
    await p.goto("/play");
    return p;
  }));
  const [a,b] = pages;
  await a.fill("#name","Host QA");
  await a.fill("#roomName","Catch test");
  await a.selectOption("#cards","5");
  await a.click("form .submit-btn");
  await a.waitForURL("**/lobby/*");
  await b.goto("/play?join="+a.url().split("/").pop());
  await b.fill("#name","Guest QA");
  await b.click("form .submit-btn");
  await b.getByRole("button",{name:"I'm ready"}).click();
  await a.getByRole("button",{name:"Start Game"}).click();
  for (const p of pages) {
    await p.waitForURL("**/game/*");
    await p.locator(".hand-card").first().waitFor();
    await p.mouse.click(2,2);
  }
  const api = "/api/v1/matches/"+a.url().split("/").pop();
  const state = async p => (await (await p.request.get(api+"/state")).json()).round.state;
  const ids = await Promise.all(pages.map(async p => (await state(p)).players.find(x=>x.hand).id));
  let s = await state(a);
  for(let turn=0; !s.unoCatchTargetPlayerId && turn<80; turn++){
    const p=pages[ids.indexOf(s.currentPlayerId)];
    const current=await state(p);
    const hand=current.players.find(x=>x.hand).hand;
    const top=current.topCard;
    const card=hand.find(c=>current.drawnCardId ? c.id===current.drawnCardId :
      current.pendingDrawAmount ? c.kind==="DRAW_TWO" : c.color===current.activeColor ||
      !c.color || (c.kind===top.kind && c.value===top.value));
    const action=current.pendingWildFour?"accept-wild-four":current.phase==="AWAITING_OPENING_COLOR"?"choose-opening-color":card?"play-card":"draw-card";
    const payload=action==="play-card"?{cardId:card.id,...(!card.color?{chosenColor:"RED"}:{})}:action==="choose-opening-color"?{color:"RED"}:{};
    const res=await p.request.post(api+"/actions/"+action,{data:{expectedVersion:current.version,idempotencyKey:crypto.randomUUID(),payload}});
    if(!res.ok()) throw Error(await res.text());
    s=(await res.json()).round.state;
  }
  const target=ids.indexOf(s.unoCatchTargetPlayerId);
  assert.ok(target>=0);
  const catcher=pages[1-target];
  await catcher.getByText("Catch UNO",{exact:true}).waitFor();
  await a.waitForTimeout(1800);
  for(const p of pages) await p.evaluate(()=>{window.flights=0;window.tones=[]});
  await catcher.getByText("Catch UNO",{exact:true}).click();
  await a.waitForTimeout(2500);
  for(const p of pages){
    const after=await state(p);
    const count=after.players.find(x=>x.id===ids[target]).cardCount;
    const result=await p.evaluate(()=>({tones:window.tones,flights:window.flights,notice:document.querySelector(".unomgb-x-log-panel li")?.textContent}));
    console.log(p.viewportSize().width, count, result);
    assert.equal(count,5);
    assert.equal(after.drawPileCount,s.drawPileCount-4);
    assert.equal(await p.locator('[data-player-id="'+ids[target]+'"] .opponent-count span').innerText(),"5");
    assert.equal(result.flights,4);
    assert.match(result.notice, /missed UNO! \+4 cards/);
    assert.ok(result.tones.includes(247)&&result.tones.includes(165));
  }
} finally {await browser.close();}
