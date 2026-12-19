const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  for(const width of [390,768,1440]){
   const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});
   const page=await context.newPage();
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto('http://127.0.0.1:3000/',{waitUntil:'networkidle'});
   const mot=page.getByRole('link',{name:'Book Your MOT',exact:true});
   await mot.waitFor({state:'visible'});assert.equal(await mot.getAttribute('href'),'/booking?service=MOT%20Interest');
   assert.match(await page.getByRole('heading',{level:1}).innerText(),/Is your MOT due\?\s*MOT testing in Stroud\./i);
   assert.equal(await mot.count(),1);
   assert.ok(await mot.evaluate(el=>Boolean(el.closest('.premiumHero'))),'MOT must be in the lead hero');
   const box=await mot.boundingBox();assert.ok(box&&box.y>=0&&box.y+box.height<=844-75,'MOT primary action should be above mobile navigation and not require scrolling at '+width+'px: '+JSON.stringify(box));
   assert.ok(box.height>=48,'MOT must be a large touch target');
   await mot.click();
   await page.getByRole('heading',{name:'Which vehicle?',exact:true}).waitFor();
   await page.getByPlaceholder('AB12 CDE').fill('AB12 CDE');
   await page.getByRole('button',{name:/CONTINUE/}).click();
   await page.getByRole('heading',{name:'Choose a preferred date.',exact:true}).waitFor();
   const min=await page.locator('input[type=date]').getAttribute('min');assert.ok(min);
   await page.locator('input[type=date]').fill(min);
   await page.getByRole('button',{name:/CONTINUE/}).click();
   await page.getByPlaceholder('Your name').fill('Synthetic Customer');
   await page.getByPlaceholder('07...').fill('07000000000');
   await page.getByRole('button',{name:/CONTINUE/}).click();
   await page.getByRole('heading',{name:'Check your request.',exact:true}).waitFor();
   assert.match(await page.locator('.bookingSummary').innerText(),/MOT/);
   // No real booking is submitted; deliberately no database configured.
   await page.goto('http://127.0.0.1:3000/dashboard/jobs');
   await page.getByRole('heading',{name:'Workspace access required'}).waitFor();
   assert.equal(errors.length,0,errors.join('\n'));
   console.log('PASS: '+width+'px homepage -> MOT booking review -> private route fails closed');
   await context.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
