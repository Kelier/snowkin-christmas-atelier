import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';
import {KINDS,COLORS} from '../src/family-data';

/** 用同一套近看着色器拍摄角色与印色组合，浏览时只需解码一张静帧。 */
async function bakeCarousel():Promise<void>{
  const server=await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'});
  await server.listen();
  try{
    const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
    try{
      const page=await browser.newPage();
      await page.route('**/bake-carousel.html',route=>route.fulfill({
        contentType:'text/html',body:'<script type="module" src="/scripts/carousel-frame.ts"></script>'
      }));
      await page.goto(server.resolvedUrls!.local[0]+'bake-carousel.html');
      await page.waitForFunction(()=>typeof window.renderCarouselFrame==='function');
      for(const kind of KINDS){
        for(const [color] of COLORS.entries()){
          const frame=await page.evaluate(([id,ink])=>window.renderCarouselFrame(id,ink),[kind,color] as const);
          const dest=resolve('public/portraits',kind+'-'+color+'-cover.webp');
          await writeFile(dest,Buffer.from(frame.split(',')[1],'base64'));
        }
      }
    }finally{await browser.close();}
  }finally{await server.close();}
}
await bakeCarousel();
