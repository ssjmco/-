// Run from the project root after building dist/. Uses no production source or personal data.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile,mkdir,realpath} from "node:fs/promises";
import {extname,resolve,sep} from "node:path";
import {chromium,webkit} from "playwright";

const root = await realpath("dist");
await mkdir("test-results",{recursive:true});
const mime = {
  ".html":"text/html; charset=utf-8", ".css":"text/css; charset=utf-8",
  ".js":"text/javascript; charset=utf-8", ".mjs":"text/javascript; charset=utf-8",
  ".webmanifest":"application/manifest+json", ".json":"application/json",
  ".svg":"image/svg+xml", ".png":"image/png", ".ico":"image/x-icon"
};
const host = createServer(async (req,res)=>{
  try {
    let path=decodeURIComponent(new URL(req.url,"http://127.0.0.1").pathname);
    if (path.endsWith("/")) path+="index.html";
    const file=await realpath(resolve(root,"."+path));
    if (!file.startsWith(root+sep) || !["GET","HEAD"].includes(req.method)) throw Error();
    const data=await readFile(file);
    res.writeHead(200,{"Content-Type":mime[extname(file)] || "application/octet-stream",
      "X-Content-Type-Options":"nosniff","Cache-Control":"no-store"});
    res.end(req.method==="HEAD" ? undefined : data);
  } catch {
    res.writeHead(req.url==="/favicon.ico"?204:404);
    res.end();
  }
});
await new Promise((ok,fail)=>host.once("error",fail).listen(0,"127.0.0.1",ok));
const origin="http://127.0.0.1:"+host.address().port;
const screens=[[320,568],[390,844],[1024,1366]];

async function check(browser,width,height){
  const engine=browser.browserType().name(), id=engine+"-"+width;
  const context=await browser.newContext({
    viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1,
    locale:"ru-RU",timezoneId:"Pacific/Pago_Pago",colorScheme:"dark",
    reducedMotion:width===320 ? "reduce" : "no-preference"
  });
  const errors=new Set();
  const page=await context.newPage();
  page.setDefaultTimeout(7500);
  page.on("pageerror",e=>errors.add(e.stack||e.message));
  page.on("console",m=>{
    if (m.type()==="error") errors.add(m.location().url+":"+m.location().lineNumber+" "+m.text());
  });
  page.on("response",r=>{if(r.status()>=400) errors.add(r.status()+" "+r.url())});
  await context.route(/^https?:\/\//,route=>{
    const url=new URL(route.request().url());
    if (url.origin===origin) return route.continue();
    errors.add("Unexpected external request to "+url.origin);
    return route.abort();
  });
  const el=selector=>page.locator(selector);
  async function tab(index){
    const target=["today","events","settings"][index];
    await el("nav button").nth(index).click();
    await el("#"+target).waitFor();
    assert.equal(await el("nav button[aria-current=page]").getAttribute("data-tab"),target);
  }
  async function capture(label,fullPage=true){
    await page.evaluate(()=>document.fonts.ready.then(()=>true));
    await page.screenshot({path:"test-results/"+id+"-"+label+".png",animations:"disabled",fullPage});
    if(process.env.CI && engine==="chromium" && (label==="active" || (width===390 && ["first","preview"].includes(label)))){
      const buffer=await page.screenshot({type:'jpeg',quality:44,animations:'disabled'})
      console.log("RENDER-"+width+"-"+label+" "+buffer.toString("base64"))
    }
    const over=await page.evaluate(()=>{
      const doc=document.documentElement;
      const issues=[];
      if (doc.scrollWidth>doc.clientWidth+1) issues.push("document "+doc.scrollWidth+" > "+doc.clientWidth);
      for(const node of document.querySelectorAll("nav button, .lf-face, .lf-lesson, .lf-numbers, .lf-room, dialog[open], .panel, input, select")) {
        const r=node.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        if (r.left < -1 || r.right>doc.clientWidth+1)
          issues.push((node.id||node.className||node.tagName)+" bounds "+r.left+"…"+r.right);
      }
      return issues;
    });
    assert.deepEqual(over,[],id+" "+label+" overflow: "+over.join(", "));
  }
  const verifyToday=async()=>{
    await el("#today .lf-lesson.live").waitFor();
    assert.equal(await el("#today .lf-lesson").count(),1);
    assert.match(await el("#today .lf-face h2").textContent(),/Геометрия <i>тест<\/i>/);
    assert.equal(await el("#today .lf-face h2 i").count(),0,"HTML escaped");
    assert.equal(await el("#today [role=timer]").getAttribute("aria-label"),"30:00");
    assert.equal(await el("#today [role=progressbar]").getAttribute("aria-valuenow"),"33");
  };
  try {
    // At 13:15 Moscow the emulated phone still shows yesterday.
    await page.clock.setFixedTime(new Date("2026-12-17T10:15:00Z"));
    await page.goto(origin+"/");
    await el("#today [data-connect]").waitFor();
    assert.equal(await page.title(),"Lesson Flow");
    assert.equal(await el("nav button").count(),3);
    assert.equal(await el("#today .lf-lesson").count(),0);
    assert.equal(await page.evaluate(()=>window.innerWidth),width);
    const manifest=new URL(await el('link[rel=manifest]').getAttribute("href"),page.url());
    assert.equal(manifest.origin,origin);
    const config=await (await fetch(manifest)).json();
    assert.ok(["standalone","fullscreen"].includes(config.display));
    assert.ok(config.icons.length>0);
    for(const entry of config.icons){
      const icon=new URL(entry.src,manifest);
      assert.equal(icon.origin,origin);
      const response=await fetch(icon);
      assert.ok(response.ok && (await response.arrayBuffer()).byteLength>0,"manifest icon "+icon);
    }
    await capture("first");
    assert.ok(await el("#today [data-connect]").isEnabled());
    await tab(1);
    await el("#add").click();
    const field=name=>el("dialog[open] input[name="+name+"]");
    await field("title").fill("Геометрия <i>тест</i> и пространственное моделирование");
    if (await field("date").count()) assert.equal(await field("date").inputValue(),"2026-12-17");
    await field("start").fill("13:00");
    await field("end").fill("13:45");
    if(await field("room").count()) await field("room").fill("Кабинет 218Б (новый корпус)");
    if(await field("teacher").count()) await field("teacher").fill("Тестовый преподаватель с длинной фамилией");
    await capture("edit",false);
    await el("dialog[open] button[type=submit]").click();
    await el("dialog[open]").waitFor({state:"hidden"});
    await tab(0);
    await verifyToday();
    await capture("active");
    await tab(2);
    await el("#demoKind").evaluate(n=>{for(let p=n.parentElement;p;p=p.parentElement) if(p.tagName==="DETAILS") p.open=true});
    const kinds=await el("#demoKind option").evaluateAll(opts=>opts.map(o=>o.value));
    assert.ok(kinds.includes("active") && kinds.includes("gap"));
    for (const kind of ["gap","active"]){
      await el("#demoKind").selectOption(kind);
      await el("#settings .lf-face.mini").waitFor();
      if (kind==="gap") assert.match(await el("#settings .lf-face.mini h2").textContent(),/Окно/);
    }
    const progress=el("#settings .lf-face.mini [role=progressbar]");
    const old=await progress.getAttribute("aria-valuenow");
    await el("#demoRange").evaluate((node,initial)=>{
      const min=Number(node.min||0),max=Number(node.max||100);
      node.value=String(Number(initial)<50?max:min);
      node.dispatchEvent(new Event("input",{bubbles:true}));
      node.dispatchEvent(new Event("change",{bubbles:true}));
    },old);
    await page.waitForFunction(before=>document.querySelector("#settings .lf-face.mini [role=progressbar]")?.getAttribute("aria-valuenow")!==before,old);
    assert.notEqual(await progress.getAttribute("aria-valuenow"),old);
    await el("#demoKind").scrollIntoViewIfNeeded()
    await el("#mock").evaluate(n=>n.scrollIntoView({block:'center'}))
    await page.waitForTimeout(360)
    await capture("preview");
    await tab(0);
    await verifyToday();
    // Playwright exposes service worker testing on Chromium. WebKit still
    // exercises IndexedDB across page loads and navigation with the network off.
    if(engine==="chromium"){
      await page.waitForFunction(async()=>!!(await navigator.serviceWorker?.getRegistration())?.active);
      if(!await page.evaluate(()=>!!navigator.serviceWorker.controller)) await page.reload();
      await page.waitForFunction(()=>!!navigator.serviceWorker?.controller);
      await context.setOffline(true);
      const offline=await page.reload();
      assert.ok(offline?.fromServiceWorker(),"offline document must be served by service worker");
    }else{
      await page.reload();
      await el("#today .lf-lesson.live").waitFor();
      await context.setOffline(true);
      await tab(1);
      await tab(0);
    }
    await verifyToday();
    await capture("offline");
    await page.clock.setFixedTime(new Date("2026-12-17T10:45:00Z"));
    await page.waitForFunction(()=>document.querySelector("#today .lf-lesson.past") && !document.querySelector("#today .lf-lesson.live"));
    assert.equal(await el("#today [role=timer]").count(),0);
    await context.setOffline(false)
    await tab(1)
    await el('[data-edit]').first().click()
    await field("title").fill("Музыка")
    await el('dialog [name=weekly]').check()
    await el('dialog button[type=submit]').click()
    await el("dialog[open]").waitFor({state:"hidden"})
    await tab(0)
    assert.equal(await el("#today .lf-lesson b").textContent(),"Музыка")
    await page.clock.setFixedTime(new Date("2026-12-24T10:22:00Z"))
    await page.waitForFunction(()=>document.querySelector("#today .lf-lesson.live"))
    await tab(1)
    await el('[data-edit]').first().click()
    page.once("dialog", dialog=>dialog.accept())
    await el('#remove').click()
    await tab(0)
    assert.equal(await el("#today .lf-lesson").count(),0)
    assert.deepEqual([...errors],[],[...errors].join("\n"));
    console.log("PASS",id,engine==="chromium"?"SW offline reload":"IDB reload + offline navigation");
  } catch(err){
    await page.screenshot({path:"test-results/"+id+"-failure.png",animations:"disabled"}).catch(()=>{});
    throw new Error([id,err.stack,...errors].join("\n"));
  } finally {await context.close()}
}

const failures=[];
try {
  for(const type of [chromium,webkit]){
    let browser;
    try{
      browser=await type.launch({headless:true});
      for(const pair of screens){
        try {await check(browser,...pair)}
        catch(e){failures.push(e);console.error(e.message)}
      }
    } catch(e){failures.push(e);console.error(e.message)}
    finally {await browser?.close()}
  }
} finally {
  host.close();
  host.closeAllConnections();
}
if (failures.length) throw Error(failures.length+" browser tests failed. Inspect test-results/ and console output.");
