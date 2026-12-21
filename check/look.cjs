const {chromium}=require('playwright-core');
(async()=>{
const b=await chromium.launch({channel:'msedge'});
try{
const p=await b.newPage({viewport:{width:1366,height:768}});
p.on('pageerror',e=>console.log(e.message));
p.on('console',m=>{if(m.type()==='warning'||m.type()==='error')console.log(m.text().slice(0,200))});
await p.goto(process.env.GEO_ORIGIN);
await p.getByText('Войти в демо').click({timeout:10000});
await p.waitForTimeout(900);
await p.screenshot({path:'check/home.png'});
await p.locator('.study-title').first().click({timeout:3000});
await p.waitForTimeout(500);
await p.screenshot({path:'check/edit.png'});
}finally{await b.close()}
})();
