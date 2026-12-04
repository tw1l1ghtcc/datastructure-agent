import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
const {chromium}=await import(process.env.TEST_PLAYWRIGHT_MODULE?pathToFileURL(process.env.TEST_PLAYWRIGHT_MODULE).href:'playwright');
const child=spawn(process.execPath,['backend/src/server.js'],{cwd:fileURLToPath(new URL('../',import.meta.url)),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:'0',HOST:'127.0.0.1',AGENT_MOCK:'true',DEEPSEEK_API_KEY:'',RATE_LIMIT:'false'}});
let browser;const passed=[];
try{
 const base=await new Promise((resolve,reject)=>{let out='';const timer=setTimeout(()=>reject(Error('server timeout')),10000);child.on('error',reject);child.stdout.on('data',b=>{out+=b;const m=out.match(/http:\/\/127\.0\.0\.1:\d+/);if(m){clearTimeout(timer);resolve(m[0]);}});});
 browser=await chromium.launch({channel:process.env.TEST_BROWSER_CHANNEL||'msedge',headless:true});
 const page=await browser.newPage({viewport:{width:1440,height:1050}}),errors=[];let knowledgeRequests=0;
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.url().includes('/assets/notes/'))knowledgeRequests++;});
 await page.addInitScript(()=>{window.__steps=[];document.addEventListener('workbench:step',e=>window.__steps.push(e.detail));});
 async function nav(name){const link=page.locator('.nav-item[data-page-link="'+name+'"]');if(!await link.isVisible())await page.click('#sidebar-toggle');await link.click();await page.waitForFunction(name=>document.body.dataset.page===name,name);}
 async function shot(name){if(process.env.TEST_SCREENSHOT_DIR){await page.evaluate(()=>window.scrollTo(0,0));await page.locator('.sidebar nav').evaluate(async node=>{await Promise.all(node.getAnimations({subtree:true}).map(animation=>animation.finished.catch(()=>{})));});await mkdir(process.env.TEST_SCREENSHOT_DIR,{recursive:true});await page.screenshot({path:process.env.TEST_SCREENSHOT_DIR+'/'+name+'.png',fullPage:true});}}
 await page.goto(base);await page.waitForFunction(()=>document.querySelector('#exercise-select').options.length>0);
 assert.equal(await page.locator('[data-page-view]:visible').count(),1);assert.equal(knowledgeRequests,0);assert.equal(await page.locator('#exercise-panel').isVisible(),false);assert.equal(await page.locator('#tutor-window [role=tab],#tutor-window #knowledge-cards').count(),0);assert.ok(!(await page.locator('#tutor-window').textContent()).includes('步骤问答'));
 assert.equal(await page.locator('.nav-item').first().getAttribute('data-page-link'),'catalog');
 await nav('catalog');assert.equal(await page.locator('#catalog').isVisible(),true);assert.equal(await page.locator('#tutor-toggle').isVisible(),false);assert.equal(await page.locator('.topbar h1').innerText(),'数据结构课程目录');
 assert.equal(await page.locator('.course-card').count(),8);
 assert.equal(await page.locator('.course-topics li').count(),71);
 assert.equal(await page.locator('.course-topics a[href^="#knowledge?"]').count(),71);
 assert.equal(await page.locator('.catalog-hero h2').innerText(),'看懂每一步');
 assert.doesNotMatch(await page.locator('#catalog').textContent(),/从二分查找开始|可演示|已开放|读笔记/);
 const invalidNoteLinks = await page.evaluate(async () => {
   const links = Array.from(document.querySelectorAll('.course-topics a[href^="#knowledge?"]'));
   const destinations = links.map(link => new URLSearchParams(link.hash.split('?')[1]));
   const units = [...new Set(destinations.map(params => params.get('unit')))];
   const chapters = new Map(await Promise.all(units.map(async unit => {
     const response = await fetch('/assets/notes/' + unit + '.html');
     const chapter = new DOMParser().parseFromString(await response.text(), 'text/html');
     return [unit, chapter];
   })));
   return destinations.filter(params => !chapters.get(params.get('unit')).getElementById(params.get('section')))
     .map(params => params.toString());
 });
 assert.deepEqual(invalidNoteLinks,[]);
 knowledgeRequests=0;
 assert.deepEqual(await page.locator('.course-card h2').allTextContents(),['数据结构概述','线性表','栈、队列与数组','串','树与二叉树','图','查找','排序']);
 const firstChapter = page.locator('.course-card').first();
 const collapsedCard=await firstChapter.boundingBox();
 const overviewGrid=await page.locator('.catalog-grid').boundingBox();
 const hero=await page.locator('.catalog-hero').boundingBox();
 await page.mouse.click(collapsedCard.x+collapsedCard.width-24,collapsedCard.y+36);
 const catalogBack=page.locator('#catalog-back');
 await catalogBack.waitFor();
 assert.equal(await page.locator('.course-card:visible').count(),1);
 assert.deepEqual(await page.locator('.catalog-hero').boundingBox(),hero);
 assert.equal(await firstChapter.locator('.course-topics a:visible').count(),6);
 const expandedCard=await firstChapter.boundingBox();
 assert.ok(expandedCard.width>collapsedCard.width*2&&expandedCard.height>collapsedCard.height);
 const expandedGrid=await page.locator('.catalog-grid').boundingBox();
 assert.equal(expandedGrid.y,overviewGrid.y);
 assert.ok(Math.abs(expandedCard.y-expandedGrid.y-(expandedGrid.height-expandedCard.height)/2)<1);
 assert.ok(expandedCard.height<=overviewGrid.height+1);
 assert.match(page.url(),/#catalog\?chapter=intro$/);
 await shot('catalog-chapter-desktop');
 await catalogBack.click();
 await page.waitForFunction(()=>document.querySelectorAll('.course-card:not([hidden])').length===8);
 assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-controls')),'course-units-0');
 await page.goForward();
 await catalogBack.waitFor();
 await page.keyboard.press('Escape');
 await catalogBack.waitFor({state:'hidden'});
 passed.push('a chapter expands within the knowledge map; the hero stays in place and return, browser history and Escape restore the card grid');
 await shot('catalog-desktop');
 await page.click('#catalog-enter-workbench');assert.equal(await page.locator('body').getAttribute('data-page'),'workbench');
 await page.click('#fillDemo');await page.click('#startBtn');await page.waitForFunction(()=>window.__steps.at(-1)?.stepIndex===0);await page.click('#nextBtn');const run=await page.evaluate(()=>window.__steps.at(-1));
 await page.click('#tutor-toggle');await page.fill('#question-input','为什么这一轮要更新左边界？');await page.click('#send-btn');await page.waitForFunction(()=>!document.querySelector('#send-btn').disabled);assert.ok(await page.locator('.message.assistant').count()>0);await page.fill('#question-input','切换页面后保留的草稿');
 await nav('catalog');await page.click('#catalog-enter-workbench');assert.equal(await page.evaluate(()=>window.__steps.at(-1).runId),run.runId);assert.equal(await page.inputValue('#question-input'),'切换页面后保留的草稿');
 await nav('knowledge');
 assert.equal(await page.locator('#tutor-window').isVisible(),false);assert.equal(await page.locator('#tutor-toggle').isVisible(),false);
 assert.equal(await page.locator('#knowledge-heading').innerText(),'学习笔记');
 assert.equal(await page.locator('.nav-item[aria-current=page]').getAttribute('data-page-link'),'knowledge');
 assert.equal(await page.locator('#note-unit option').count(),9);
 assert.equal(await page.inputValue('#note-unit'),'');
 assert.equal(await page.locator('#note-content').isVisible(),false);
 assert.equal(await page.locator('#note-sidebar').isVisible(),false);
 assert.equal(await page.locator('#note-chapters a:visible').count(),8);
 assert.equal(knowledgeRequests,0);
 await shot('notes-start-desktop');
 await page.locator('#note-chapters a[href="#knowledge?unit=intro"]').click();
 await page.locator('#note-content h2').waitFor();
 assert.equal(await page.locator('#note-start').isVisible(),false);
 assert.equal(await page.locator('#note-sidebar').isVisible(),true);
 assert.equal(await page.locator('#note-content h2').innerText(),'绪论');
 for(const selector of ['table','pre code','math[display="block"]','p math']){
   assert.ok(await page.locator('#note-content '+selector).count()>0,selector);
 }
 await shot('knowledge-desktop');
 await page.selectOption('#note-unit','graph');
 await page.locator('#note-content #graph-1').waitFor();
 await page.goBack();
 await page.locator('#note-content h2').waitFor();
 assert.equal(await page.locator('#note-content h2').innerText(),'绪论');
 await nav('catalog');
 await firstChapter.locator('.course-open').click();
 await firstChapter.getByRole('link',{name:'基本概念与逻辑/存储结构',exact:true}).click();
 await page.waitForFunction(()=>document.activeElement?.id==='basics');
 await page.goBack();
 await catalogBack.waitFor();
 assert.match(page.url(),/#catalog\?chapter=intro$/);
 await firstChapter.getByRole('link',{name:'算法的基本概念与评价',exact:true}).click();
 await page.waitForFunction(()=>document.activeElement?.id==='algorithm-analysis');
 const directTopic = await browser.newPage();
 await directTopic.goto(base+'/#knowledge?unit=intro&section=algorithm-analysis');
 await directTopic.waitForFunction(()=>document.activeElement?.id==='algorithm-analysis');
 await directTopic.reload();
 await directTopic.waitForFunction(()=>document.activeElement?.id==='algorithm-analysis');
 await directTopic.close();
 await nav('catalog');
 await page.locator('.course-card').nth(5).locator('.course-open').click();
 await page.getByRole('link',{name:'邻接表',exact:true}).click();
 await page.waitForFunction(()=>document.activeElement?.id==='adjacency-list');
 await nav('catalog');
 await page.locator('.course-card').last().locator('.course-open').click();
 await page.getByRole('link',{name:'快速排序',exact:true}).click();
 await page.waitForFunction(()=>document.activeElement?.id==='quick-sort');
 await nav('catalog');
 const treeChapter = page.locator('.course-card').nth(4);
 await treeChapter.locator('.course-open').click();
 await treeChapter.getByRole('link',{name:'二叉排序树与平衡二叉树',exact:true}).click();
 await page.waitForFunction(()=>document.activeElement?.id==='tree-5');
 assert.equal(await page.inputValue('#note-unit'),'search');
 await nav('catalog');
 await page.locator('.course-card').nth(6).locator('.course-open').click();
 await page.getByRole('link',{name:'二分查找',exact:true}).click();
 await page.waitForFunction(()=>document.activeElement?.id==='search-2');
 await page.getByRole('link',{name:'进入二分查找工作台 →',exact:true}).click();
 await page.waitForFunction(()=>document.body.dataset.page==='workbench');
 assert.equal(await page.evaluate(()=>window.__steps.at(-1).runId),run.runId);
 await nav('knowledge');
 assert.equal(await page.inputValue('#note-unit'),'');
 assert.equal(await page.locator('#note-content').isVisible(),false);
 assert.equal(await page.locator('#note-start').isVisible(),true);
 assert.equal(await page.locator('#note-sidebar').isVisible(),false);
 passed.push('all 71 links resolve across eight Markdown chapters, common subtopics open directly, and the binary-search note opens the live workbench');
 await nav('practice');await page.fill('#exercise-value','1');await page.click('#submit-exercise');await page.waitForFunction(()=>!document.querySelector('#submit-exercise').disabled);
 assert.equal(await page.locator('#exercise-feedback').isVisible(),true);assert.match(await page.locator('#exercise-feedback').innerText(),/回答不正确/);await shot('practice-desktop');
 await nav('records');assert.equal(await page.locator('.learning-record').count(),1);assert.match(await page.locator('#learning-progress').innerText(),/保留 1 次作答/);assert.equal(await page.locator('#exercise-form').isVisible(),false);await shot('records-desktop');
 await page.getByRole('button',{name:'重练此题',exact:true}).click();assert.equal(await page.locator('body').getAttribute('data-page'),'practice');assert.equal(await page.inputValue('#exercise-value'),'');assert.equal(await page.locator('#exercise-select').inputValue(),'bs-q01');
 await page.fill('#exercise-value','3');await page.click('#submit-exercise');await page.waitForFunction(()=>!document.querySelector('#submit-exercise').disabled);await nav('records');
 await page.selectOption('#records-filter','pending');assert.equal(await page.locator('.learning-record').count(),0);await page.selectOption('#records-filter','wrong');assert.equal(await page.locator('.learning-record').count(),1);
 await page.goBack();assert.equal(await page.locator('body').getAttribute('data-page'),'practice');await page.goForward();assert.equal(await page.locator('body').getAttribute('data-page'),'records');
 await nav('workbench');assert.equal(await page.locator('#varMid').innerText(),'2');assert.equal(await page.evaluate(()=>window.__steps.at(-1).runId),run.runId);
 await page.click('#tutor-toggle');assert.equal(await page.inputValue('#question-input'),'切换页面后保留的草稿');await shot('tutor-desktop');await page.click('#tutor-close');
 await page.click('#playBtn');await nav('knowledge');const index=await page.evaluate(()=>window.__steps.at(-1).stepIndex);assert.equal(await page.evaluate(()=>window.__steps.at(-1).playing),false);await page.waitForTimeout(1100);assert.equal(await page.evaluate(()=>window.__steps.at(-1).stepIndex),index);
 passed.push('practice grading and records share the same store; retry opens practice; back/forward, run/draft retention and navigation pause work');
 await page.goto(base+'/#catalog');assert.equal(await page.locator('body').getAttribute('data-page'),'catalog');await page.reload();assert.equal(await page.locator('#catalog').isVisible(),true);
 await page.goto(base+'/#records');await page.waitForFunction(()=>document.querySelector('#exercise-select').options.length>0);assert.equal(await page.locator('body').getAttribute('data-page'),'records');assert.match(await page.locator('#learning-progress').innerText(),/保留 2 次作答/);
 for(const width of [390,320]){await page.setViewportSize({width,height:844});for(const name of ['catalog','workbench','knowledge','practice','records']){await nav(name);assert.equal(await page.locator('[data-page-view]:visible').count(),1);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' at '+width);} }
 await nav('catalog');await firstChapter.locator('.course-open').click();await catalogBack.waitFor();await shot('catalog-mobile');await nav('knowledge');await shot('knowledge-mobile');
 await page.locator('#note-chapters a[href="#knowledge?unit=intro"]').click();await page.locator('#note-content h2').waitFor();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'intro notes fit at 320px');
 await shot('intro-note-mobile');
 await page.goto(base+'/#knowledge?unit=sort&section=sort-2');
 await page.getByRole('link',{name:'进入冒泡排序工作台 →',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#algorithm-trigger').dataset.algorithm==='bubble-sort');
 assert.equal(await page.locator('#workbench-heading').innerText(),'冒泡排序');
 await page.reload();
 await page.waitForFunction(()=>document.body.dataset.page==='workbench');
 assert.equal(await page.locator('#algorithm-trigger').getAttribute('data-algorithm'),'bubble-sort');
 await page.goto(base+'/#knowledge?unit=search&section=search-2');
 await page.getByRole('link',{name:'进入二分查找工作台 →',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#algorithm-trigger').dataset.algorithm==='binary-search');
 assert.equal(await page.locator('#workbench-heading').innerText(),'二分查找');

 const menuIds = await page.locator('[data-algorithm-choice]').evaluateAll(
   nodes => nodes.map(node => node.dataset.algorithmChoice).filter(id => id !== 'custom-array'));
 const units = await page.locator('#note-unit option').evaluateAll(options => options.map(option => option.value).filter(Boolean));
 const linkedIds = [];
 const shortcutPrefix = '#workbench?algorithm=';
 for (const unit of units) {
   await page.goto(base + '/#knowledge?unit=' + unit);
   await page.waitForFunction(unit => document.body.dataset.page === 'knowledge' &&
     document.querySelector('#note-unit').value === unit, unit);
   await page.locator('#note-content h2').waitFor();
   const brokenOutlineLinks = await page.locator('#note-outline a').evaluateAll(anchors => anchors
     .map(anchor => anchor.dataset.noteSection)
     .filter(section => !document.querySelector('#note-content').contains(document.getElementById(section))));
   assert.deepEqual(brokenOutlineLinks, [], unit);
   assert.ok(await page.locator('#note-outline > ul > li').count(), unit);
   const links = await page.locator('#note-content a[href^="' + shortcutPrefix + '"]').evaluateAll(
     anchors => anchors.map(anchor => anchor.getAttribute('href')));
   for (const href of links) {
     const id = href.slice(shortcutPrefix.length);
     assert.ok(menuIds.includes(id), unit + ' links to an unknown algorithm: ' + id);
     await page.locator('#note-content a[href="' + href + '"]').click();
     await page.waitForFunction(id => document.body.dataset.page === 'workbench' &&
       document.querySelector('#algorithm-trigger').dataset.algorithm === id, id);
     assert.equal(new URL(page.url()).hash, href);
     linkedIds.push(id);
     await page.goBack();
     await page.waitForFunction(unit => document.body.dataset.page === 'knowledge' &&
       document.querySelector('#note-unit').value === unit, unit);
   }
 }
 assert.deepEqual(linkedIds.sort(), menuIds.sort());
 passed.push('all ' + linkedIds.length + ' built-in algorithm entries have a note link that selects the corresponding workbench');

 await page.setViewportSize({width:1440,height:1050});
 await page.goto(base + '/#knowledge?unit=graph');
 const outline = page.getByRole('navigation', { name: '本章目录' });
 const basicsLink = outline.getByRole('link', { name: '6.1 图的基本概念', exact: true });
 await basicsLink.click();
 await page.waitForFunction(() => document.activeElement?.id === 'graph-1');
 assert.equal(await basicsLink.getAttribute('aria-current'), 'location');
 assert.equal(await outline.getByRole('button', { name: /6\.1 图的基本概念/ }).count(), 0);

 const storage = outline.getByRole('link', { name: '6.2 图的存储及基本操作', exact: true });
 const toggleStorage = outline.getByRole('button', { name: /6\.2 图的存储及基本操作/ });
 const storageChild = outline.getByRole('link', { name: '6.2.3 十字链表', exact: true });
 assert.equal(await storageChild.isVisible(), false);
 await toggleStorage.click();
 assert.equal(await toggleStorage.getAttribute('aria-expanded'), 'true');
 await toggleStorage.click();
 assert.equal(await storageChild.isVisible(), false);
 await storage.click();
 await page.waitForFunction(() => document.activeElement?.id === 'section-6-2');
 assert.equal(await storageChild.isVisible(), true);
 await storageChild.click();
 await page.waitForFunction(() => document.activeElement?.id === 'section-6-2-3');
 assert.equal(await storageChild.getAttribute('aria-current'), 'location');
 assert.ok(await page.evaluate(() => {
   const directory = document.querySelector('#note-outline').getBoundingClientRect();
   const reader = document.querySelector('#note-content').getBoundingClientRect();
   const heading = document.activeElement.getBoundingClientRect();
   return directory.right < reader.left && heading.top >= reader.top && heading.bottom <= reader.bottom;
 }));
 await shot('notes-outline-desktop');
 await page.reload();
 await page.waitForFunction(() => document.activeElement?.id === 'section-6-2-3');
 assert.equal(await storageChild.getAttribute('aria-current'), 'location');
 await page.goBack();
 await page.waitForFunction(() => document.activeElement?.id === 'section-6-2');
 await page.setViewportSize({width:320,height:844});
 await storageChild.click();
 await page.waitForFunction(() => document.activeElement?.id === 'section-6-2-3');
 assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
 passed.push('chapter outlines have valid links, open subtopics alongside the notes, flatten single subtopics, and work after reload and on mobile');
 assert.deepEqual(errors,[]);passed.push('direct page URLs/reload preserve records, and 390/320px views fit');
 console.log(JSON.stringify({passed:passed.length,checks:passed},null,2));
}finally{await browser?.close();child.kill();if(child.exitCode===null)await once(child,'exit');}
