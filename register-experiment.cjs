// Optional UI adapter. The user signs in; this script never reads credentials.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const [url,...files]=process.argv.slice(2);
 if(!url||!files.length)throw Error('Usage: node register-experiment.cjs HTTPS_DEMO_RUNS_URL execution.zip [...]');
 const target=new URL(url);assert(target.protocol==='https:'&&!target.username&&!target.password&&!target.search&&!target.hash,'Use a session-free HTTPS Demo Runs URL');
 for(const f of files){assert(path.extname(f)==='.zip'&&fs.statSync(f).size<=2*1024*1024,'Invalid ZIP or larger than 2 MiB');}
 const {chromium}=require('playwright');const b=await chromium.launch({headless:false});
 try{
  const p=await b.newPage();await p.goto(target.href);
  console.log('Sign in manually. ZIPs will only be uploaded to '+target.origin+target.pathname);
  await p.locator('#lab-first, #lab-open').first().waitFor({timeout:180000});
  const same=()=>{const u=new URL(p.url());assert.equal(u.origin,target.origin);assert.equal(u.pathname,target.pathname);};
  for(const f of files){same();await p.locator('#lab-open').click();await p.locator('#lab-zip').setInputFiles(f);
   await p.locator('#lab-name').fill(path.basename(f,'.zip'));same();await p.locator('#lab-save').click();
   await p.waitForFunction(()=>!document.querySelector('#lab-save').disabled);
   if(await p.locator('dialog[open]').count())throw Error(await p.locator('#lab-error').innerText());
   console.log('Registered '+path.basename(f));}
 }finally{await b.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
