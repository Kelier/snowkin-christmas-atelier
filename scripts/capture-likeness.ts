import {mkdtemp,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';
import {KINDS} from '../src/family-data';

/** 从近看入口获取静态 WebGPU 基线，随后以逐角色的参照与允许误差校验本次实际输出。 */
async function verifyLikeness():Promise<void>{
  const output=process.argv[2]?resolve(process.argv[2]):await mkdtemp(join(tmpdir(),'family-likeness-'));
  await mkdir(output,{recursive:true});
  const server=await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'});
  await server.listen();
  try{
    const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
    try{
      const page=await browser.newPage({viewport:{width:1040,height:596},deviceScaleFactor:1,reducedMotion:'reduce'});
      const url=server.resolvedUrls?.local[0];
      if(!url)throw Error('无法读取校验服务地址');
      await page.goto(url+'?edit=1');
      await page.waitForSelector('canvas[data-ornaments]');
      await page.locator('.assembly-launcher').click();
      await page.addStyleTag({content:'.inspect-viewport{background:#16232c}.inspect-viewport canvas:focus-visible{outline:none!important}'});
      const stage=page.locator('.inspect-viewport');
      for(const kind of KINDS){
        const cover=page.locator('[data-look]');
        if(await cover.getAttribute('data-kind')!==kind)await page.locator('[data-next]').click();
        if(await cover.getAttribute('data-kind')!==kind)throw Error('浏览顺序与图鉴不符 '+kind);
        await page.locator('[data-look]').click();
        await page.locator('[data-view-options]').click();
        const canvas=stage.locator('canvas[data-view-mode="mesh"][data-renderer="WebGPU"]');
        await canvas.press('Home');
        await page.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
        await stage.screenshot({path:join(output,kind+'-front.png')});
        await page.locator('[data-back]').click();
      }
    }finally{await browser.close();}
  }finally{await server.close();}
  const check=spawnSync(process.env.PYTHON??'python3',['scripts/verify-likeness.py',output],{stdio:'inherit'});
  if(check.error)throw check.error;
  if(check.status!==0)throw Error('角色近看未通过本轮对照，截图保存在 '+output);
  console.log('逐款近看实拍及测量结果已保存至 '+output);
}
await verifyLikeness();
