import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {mkdir} from 'node:fs/promises';
import {customCodeEnabled} from '../frontend/src/features/workbench/algorithm-menu.js';
const {chromium}=await import(process.env.TEST_PLAYWRIGHT_MODULE?pathToFileURL(process.env.TEST_PLAYWRIGHT_MODULE).href:'playwright');
const child=spawn(process.execPath,['backend/src/server.js'],{cwd:fileURLToPath(new URL('../',import.meta.url)),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:'0',HOST:'127.0.0.1',AGENT_MOCK:'true',DEEPSEEK_API_KEY:'',RATE_LIMIT:'false'}});
let browser;const passed=[];
try {
 const base=await new Promise((resolve,reject)=>{let out='';const timer=setTimeout(()=>reject(Error('server timeout')),10000);child.on('error',reject);child.stdout.on('data',b=>{out+=b;const m=out.match(/http:\/\/127\.0\.0\.1:\d+/);if(m){clearTimeout(timer);resolve(m[0]);}});});
 browser=await chromium.launch({channel:process.env.TEST_BROWSER_CHANNEL||'msedge',headless:true});
 const page=await browser.newPage({viewport:{width:1440,height:1050}}),errors=[],failures=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)failures.push(r.url());});
 await page.addInitScript(()=>{window.__steps=[];document.addEventListener('workbench:step',e=>window.__steps.push(e.detail));});
 await page.goto(customCodeEnabled ? base : base + '/#workbench?algorithm=custom-array');
 await page.waitForFunction(()=>document.querySelector('#exercise-select').options.length>0);
 if (!customCodeEnabled) {
  assert.equal(new URL(page.url()).hash, '#workbench');
  assert.equal(await page.locator('#algorithm-trigger').getAttribute('data-algorithm'), 'binary-search');
  assert.equal(await page.locator('#custom-code-fields').isVisible(), false);
 }
 const menu = page.locator('#algorithm-chapters');
 assert.equal(await menu.locator('[data-algorithm-choice^="plus:"]').count(), 0);
 assert.equal(await menu.locator('[data-algorithm-choice]:not([data-algorithm-choice="custom-array"])').count(), 57);
 assert.equal(await menu.locator('[data-algorithm-choice="custom-array"]').count(), Number(customCodeEnabled));
 assert.equal(await page.locator('#tutor-window').isVisible(),false);
 await page.click('#fillDemo');await page.click('#startBtn');await page.waitForFunction(()=>window.__steps.at(-1)?.stepIndex===0);
 await page.click('#nextBtn');await page.waitForTimeout(350);
 const code=await page.locator('#code-panel').boundingBox(),canvas=await page.locator('#visualization-panel').boundingBox();
 assert.equal(code.width,330);assert.ok(canvas.width>code.width*2);assert.ok(Math.abs(code.y-canvas.y)<1);assert.ok(code.x+code.width<canvas.x);
 assert.ok(Math.abs(code.height-canvas.height)<1);
 const compactSourceHeight = await page.locator('#code-lines').evaluate(node => node.clientHeight);
 const vars=await page.locator('.variables dd').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().y));assert.ok(vars.every(y=>Math.abs(y-vars[0])<1));
 assert.equal(await page.locator('#varMid').innerText(),'2');assert.equal(await page.locator('#varValue').innerText(),'5');
 assert.equal(await page.locator('[data-viz-body]').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(255, 255, 255)');
 assert.equal(await page.locator('[data-viz-body]').evaluate(n=>getComputedStyle(n).backgroundImage),'none');
 assert.equal(await page.locator('.viewport-grid,#speedSelect,.tl-right').count(),0);
 const controls=await page.locator('[data-tl-transport]').boundingBox(),ruler=await page.locator('[data-tl-ruler]').boundingBox();
 assert.ok(ruler.x>controls.x+controls.width+10);assert.ok(Math.abs((ruler.y+ruler.height/2)-(controls.y+controls.height/2))<2);
 const ball=await page.locator('#tutor-toggle').boundingBox();
 assert.ok(Math.abs(ball.x+ball.width-1414)<1 && Math.abs(ball.y+ball.height-1026)<1);
 const context=await page.evaluate(()=>window.__steps.at(-1));
 await page.click('#sidebar-toggle');assert.equal(await page.locator('#sidebar-toggle').getAttribute('aria-expanded'),'true');
 assert.equal(await page.evaluate(()=>window.__steps.at(-1).stepIndex),context.stepIndex);
 await page.click('#sidebar-toggle');assert.equal(await page.locator('#sidebar-toggle').getAttribute('aria-expanded'),'false');
 passed.push('330px code beside dominant white animation; four variables in one row; no grid/speed/counter; timeline follows transport; sidebar keeps current step');

 await page.click('#playBtn');await page.click('#tutor-toggle');assert.equal(await page.evaluate(()=>window.__steps.at(-1).playing),true);
 await page.click('#playBtn');assert.equal(await page.locator('#tutor-window').isVisible(),false);assert.equal(await page.evaluate(()=>document.activeElement.id),'playBtn');await page.click('#tutor-toggle');const drawer=await page.locator('#tutor-window').boundingBox();assert.ok(drawer.y>=12&&drawer.y+drawer.height<=1038);await page.click('#question-input');assert.equal(await page.locator('#tutor-window').isVisible(),true);await page.fill('#question-input','保留这条尚未发送的问题');await page.click('#tutor-close');await page.click('#tutor-toggle');
 assert.equal(await page.inputValue('#question-input'),'保留这条尚未发送的问题');
 let held;await page.route('**/api/agent/explain',route=>{held=route;});
 await page.click('#playBtn');assert.equal(await page.locator('#tutor-window').isVisible(),false);await page.click('#tutor-toggle');await page.click('#send-btn');while(!held)await new Promise(r=>setTimeout(r,5));
 assert.equal(await page.evaluate(()=>window.__steps.at(-1).playing),false);const body=held.request().postDataJSON();await page.fill('#question-input','等待回复时先写下一条问题');assert.equal(await page.locator('#send-btn').isDisabled(),true);
 await page.click('#nextBtn');assert.equal(await page.locator('#tutor-window').isVisible(),false);
 await held.fulfill({status:200,contentType:'application/json',body:JSON.stringify({runId:body.runId,stepIndex:body.stepIndex,hintLevel:body.hintLevel,answer:'收起期间收到的测试回复'})});
 await page.waitForFunction(()=>!document.querySelector('#send-btn').disabled);await page.click('#tutor-toggle');
 assert.equal(await page.inputValue('#question-input'),'等待回复时先写下一条问题');assert.match(await page.locator('.message.assistant').last().innerText(),new RegExp('步骤'+(body.stepIndex+1)));assert.match(await page.locator('.message.assistant').last().innerText(),/收起期间/);
 await page.unroute('**/api/agent/explain');
 const before=await page.locator('#tutor-window').boundingBox(),handle=await page.locator('[data-tutor-drag]').boundingBox();
 await page.mouse.move(handle.x+80,handle.y+25);await page.mouse.down();await page.mouse.move(handle.x+20,handle.y+40,{steps:4});await page.mouse.up();
 const after=await page.locator('#tutor-window').boundingBox();assert.ok(after.x<before.x-20);
 await page.locator('.nav-item[data-page-link="knowledge"]').click();
 assert.equal(await page.inputValue('#note-unit'),'');assert.equal(await page.locator('#note-content').isVisible(),false);
 await page.locator('.nav-item[data-page-link="workbench"]').click();await page.click('#tutor-toggle');await page.keyboard.press('Escape');assert.equal(await page.locator('#tutor-window').isVisible(),false);
 passed.push('floating tutor closes on outside click while keeping controls usable, stays open on inside clicks, preserves draft/history and pending answers, opens without pausing, pauses on send, retains original step, drags, uses separate knowledge page and closes with Escape');

 if(process.env.TEST_SCREENSHOT_DIR){await mkdir(process.env.TEST_SCREENSHOT_DIR,{recursive:true});await page.screenshot({path:process.env.TEST_SCREENSHOT_DIR+'/layout-desktop.png',fullPage:true});await page.locator('.workspace').screenshot({path:process.env.TEST_SCREENSHOT_DIR+'/layout-workspace.png'});await page.click('#tutor-toggle');await page.screenshot({path:process.env.TEST_SCREENSHOT_DIR+'/layout-tutor.png'});await page.click('#tutor-close');}
 await page.fill('#arrInput',Array.from({length:100},(_,i)=>i).join(','));await page.fill('#targetInput','100');await page.click('#startBtn');await page.waitForFunction(()=>window.__steps.at(-1)?.stepIndex===0);
 const total=await page.locator('.tl-tick').count();assert.ok(total>5);
 for(const width of [1000,390,320]) {
   await page.setViewportSize({width,height:844});await page.waitForTimeout(200);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow at '+width);
   if(width<760) {
     const [stackedCode, stackedCanvas] = await Promise.all([page.locator('#code-panel').boundingBox(), page.locator('.vizwin').boundingBox()]);
     assert.ok(stackedCode.y >= stackedCanvas.y + stackedCanvas.height);
     assert.equal(stackedCode.height, 500);
   }
   const a=await page.locator('[data-tl-transport]').boundingBox(),b=await page.locator('[data-tl-ruler]').boundingBox();assert.ok(b.x>a.x+a.width+5);assert.ok(Math.abs(b.y+b.height/2-a.y-a.height/2)<2);
   if(width===320)assert.ok(await page.locator('.tl-label').evaluateAll(nodes=>nodes.filter(n=>getComputedStyle(n).visibility==='visible').length)<total);
   await page.locator('[data-tl-ruler]').focus();await page.keyboard.press('End');assert.equal(await page.locator('[data-tl-ruler]').getAttribute('aria-valuenow'),String(total));
   await page.keyboard.press('Home');assert.equal(await page.locator('[data-tl-ruler]').getAttribute('aria-valuenow'),'1');
   await page.click('#tutor-toggle');const drawer=await page.locator('#tutor-window').boundingBox();assert.ok(drawer.x>=0&&drawer.y>=0&&drawer.x+drawer.width<=width+1&&drawer.y+drawer.height<=844);
   await page.click('#tutor-close');
 }
 await page.fill('#arrInput','-9007199254740991,9007199254740991');await page.fill('#targetInput','9007199254740991');await page.click('#startBtn');await page.waitForFunction(()=>window.__steps.at(-1)?.stepIndex===0);await page.click('#nextBtn');
 assert.equal(await page.locator('#varMid').innerText(),'0');assert.equal(await page.locator('#varValue').innerText(),'-9007199254740991');assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 if(process.env.TEST_SCREENSHOT_DIR){await page.click('#fillDemo');await page.click('#startBtn');await page.waitForFunction(()=>window.__steps.at(-1)?.stepIndex===0);await page.click('#nextBtn');await page.waitForTimeout(300);await page.screenshot({path:process.env.TEST_SCREENSHOT_DIR+'/layout-mobile.png',fullPage:true});}
 await page.setViewportSize({width:1440,height:1050});
 await page.goto(base + '/#workbench?algorithm=counting-sort');
 await page.click('#fillDemo');
 await page.click('#startBtn');
 await page.waitForFunction(() => window.__steps.at(-1)?.algorithm === 'counting-sort');
 const expanded = await page.locator('.workspace').evaluate(workspace => {
   const code = workspace.querySelector('#code-panel').getBoundingClientRect();
   const animation = workspace.querySelector('.vizwin').getBoundingClientRect();
   const list = workspace.querySelector('#code-lines');
   return {
     height: code.height,
     animationHeight: animation.height,
     sourceHeight: list.clientHeight,
     sourceScrollHeight: list.scrollHeight,
   };
 });
 assert.ok(Math.abs(expanded.height - expanded.animationHeight) < 1);
 assert.ok(expanded.height > code.height);
 assert.ok(expanded.sourceHeight > compactSourceHeight);
 assert.ok(expanded.sourceScrollHeight > expanded.sourceHeight);
 await page.goto(base + '/#workbench?algorithm=floyd');
 await page.locator('.vizwin[data-graph-view="split"]').waitFor();
 const [graphCode, graphCanvas] = await Promise.all([page.locator('#code-panel').boundingBox(), page.locator('.vizwin').boundingBox()]);
 assert.ok(graphCanvas.height > expanded.animationHeight);
 assert.ok(Math.abs(graphCode.height - graphCanvas.height) < 1);
 assert.deepEqual(errors,[]);assert.deepEqual(failures,[]);
 passed.push('100 elements and longer timeline fit tablet/390/320px layouts; sparse labels retain all keyboard steps; moved tutor stays inside resized viewport; no page/resource errors');
 passed.push('desktop code panels match array, sorting and split graph animation heights, with a larger scroll area for long source');

 await page.setViewportSize({width:1960,height:1080});
 await page.goto(base+'/#catalog');
 await page.locator('#catalog-heading').waitFor();
 const sidebar=page.locator('#sidebar');
 const sidebarPositions=()=>sidebar.evaluate(node=>
   [node,...node.querySelectorAll('.brand img,.nav-caption,.nav-item,.sidebar-toggle')]
     .map(element=>element.getBoundingClientRect().toJSON()));
 for(const width of [70,210]) {
   if(width===210) await page.click('#sidebar-toggle');
   await page.waitForFunction(width=>document.querySelector('#sidebar').getBoundingClientRect().width===width,width);
   await sidebar.evaluate(node=>Promise.allSettled(node.getAnimations({subtree:true}).map(animation=>animation.finished)));
   const initialPositions=await sidebarPositions();
   for(const destination of ['workbench','knowledge','practice','records','catalog']) {
     await sidebar.locator('.nav-item[data-page-link="'+destination+'"]').click();
     assert.equal(await page.locator('body').getAttribute('data-page'),destination);
     assert.deepEqual(await sidebarPositions(),initialPositions,destination+' at sidebar width '+width);
     if(destination==='workbench') {
       assert.equal((await page.locator('#code-panel').boundingBox()).width,width===70?370:330);
       const transitions=await page.evaluate(()=>
         [...document.querySelectorAll('.app-shell, #learning-main, #workbench .workspace')]
           .flatMap(node=>node.getAnimations().map(animation=>animation.transitionProperty)));
       assert.deepEqual(transitions,[]);
     }
   }
 }
 await sidebar.locator('[data-page-link="workbench"]').click();
 const collapseTransitions=await page.evaluate(()=>{
   document.querySelector('#sidebar-toggle').click();
   return [...document.querySelectorAll('#learning-main, #workbench .workspace')]
     .flatMap(node=>node.getAnimations().map(animation=>animation.transitionProperty));
 });
 assert.ok(collapseTransitions.includes('max-width'));
 assert.ok(collapseTransitions.includes('grid-template-columns'));
 await page.waitForFunction(()=>document.querySelector('#sidebar').getBoundingClientRect().width===70);
 await sidebar.locator('.nav-item[data-page-link="catalog"]').click();
 await page.click('#sidebar-toggle');
 await page.waitForFunction(()=>document.querySelector('#sidebar').getBoundingClientRect().width===210);
 const quickSwitch=await page.evaluate(()=>{
   const sidebar=document.querySelector('#sidebar');
   document.querySelector('#sidebar-toggle').click();
   const beganCollapse=sidebar.getAnimations().some(animation=>animation.transitionProperty==='width');
   sidebar.querySelector('[data-page-link="workbench"]').click();
   const layout=[...document.querySelectorAll('#sidebar, .app-shell, #learning-main, #workbench .workspace')];
   return {
     beganCollapse,
     animations:layout.flatMap(node=>node.getAnimations()).length,
     sidebarWidth:sidebar.getBoundingClientRect().width,
     codeWidth:document.querySelector('#code-panel').getBoundingClientRect().width,
   };
 });
 assert.deepEqual(quickSwitch,{beganCollapse:true,animations:0,sidebarWidth:70,codeWidth:370});
 passed.push('the logo, menu and toggle keep the same sidebar positions when navigating in either sidebar state');
 passed.push('entering the workbench applies its final layout immediately; collapsing the sidebar inside it animates the layout');
 await page.goto(base+'/#workbench?algorithm=binary-search');
 await page.waitForFunction(()=>document.querySelector('#algorithm-trigger').dataset.algorithm==='binary-search' &&
   document.querySelector('#code-panel').getBoundingClientRect().width===370);
 await page.goto(base+'/#workbench?algorithm=huffman-coding');
 const tutorButton=page.locator('#tutor-toggle');
 await tutorButton.waitFor();
 const startBall=await tutorButton.boundingBox();
 await page.mouse.move(startBall.x+startBall.width/2,startBall.y+startBall.height/2);
 await page.mouse.down();
 await page.mouse.move(830,260,{steps:6});
 await page.mouse.up();
 const draggedBall=await tutorButton.boundingBox();
 assert.ok(draggedBall.x<startBall.x-300 && draggedBall.y<startBall.y-300);
 assert.equal(await page.locator('#tutor-window').isVisible(),false);
 await page.click('#sidebar-toggle');
 await page.locator('.workspace').evaluate(async node=>{
   await Promise.all(node.getAnimations().map(animation=>animation.finished));
 });
 assert.deepEqual(await tutorButton.boundingBox(),draggedBall);
 await page.route('**/api/health',async route=>{
   const response=await route.fetch();
   await route.fulfill({response,json:{...await response.json(),modelCallsEnabled:true}});
 });
 await page.reload();
 await tutorButton.waitFor();
 assert.deepEqual(await tutorButton.boundingBox(),draggedBall);
 const tutorWindow=page.locator('#tutor-window');
 for(const width of [1960,1920]) {
   await page.setViewportSize({width,height:1080});
   await tutorButton.click();
   await tutorWindow.locator('#status-badge.live').waitFor();
   const anchor=await tutorButton.boundingBox();
   const initial=await tutorWindow.boundingBox();
   assert.ok(Math.abs(anchor.x-initial.x-initial.width-12)<1);
   const chatArea=await tutorWindow.evaluate(node=>{
     const rect=selector=>node.querySelector(selector).getBoundingClientRect();
     const step=rect('#current-step-label'), mode=rect('#status-badge');
     const messages=rect('#chat-messages');
     return {
       statusCenterGap: Math.abs(step.y + step.height / 2 - mode.y - mode.height / 2),
       introHeight: messages.top - node.getBoundingClientRect().top,
       messagesHeight: messages.height,
     };
   });
   assert.ok(chatArea.statusCenterGap<1,JSON.stringify(chatArea));
   assert.ok(chatArea.introHeight<=100&&chatArea.messagesHeight>=410,JSON.stringify(chatArea));
   await page.mouse.move(anchor.x+anchor.width/2,anchor.y+anchor.height/2);
   await page.mouse.down();
   await page.mouse.move(width-280,490,{steps:6});
   const middleBall=await tutorButton.boundingBox();
   const middlePanel=await tutorWindow.boundingBox();
   assert.ok(middlePanel.x>initial.x+40&&middlePanel.y>initial.y+40);
   assert.ok(Math.abs(middleBall.x-middlePanel.x-middlePanel.width-12)<1);
   await page.mouse.move(width-1,1079,{steps:6});
   const edgeBall=await tutorButton.boundingBox();
   const edgePanel=await tutorWindow.boundingBox();
   assert.ok(Math.abs(edgeBall.x+edgeBall.width-width)<1);
   assert.ok(Math.abs(edgeBall.x-edgePanel.x-edgePanel.width-12)<1);
   assert.ok(edgePanel.y>middlePanel.y+40&&edgePanel.y+edgePanel.height<=1068.5);
   await page.mouse.move(1,1,{steps:8});
   const leftBall=await tutorButton.boundingBox();
   const rightPanel=await tutorWindow.boundingBox();
   assert.ok(Math.abs(rightPanel.x-leftBall.x-leftBall.width-12)<1);
   assert.ok(Math.abs(rightPanel.y-12)<1);
   await page.mouse.move(830,260,{steps:6});
   await page.mouse.up();
   assert.equal(await tutorWindow.isVisible(),true);
   await page.click('#tutor-close');
 }
 await page.setViewportSize({width:700,height:550});
 await page.waitForFunction(()=>document.querySelector('#tutor-toggle').getBoundingClientRect().right<=innerWidth);
 await tutorButton.click();
 assert.equal(await page.locator('#tutor-window').isVisible(),true);
 await page.click('#tutor-close');
 assert.deepEqual(errors,[]);assert.deepEqual(failures,[]);
 passed.push('the tutor panel follows the button during horizontal and vertical dragging, stays on its left at the right edge, and fits on its right at the left edge; button placement survives sidebar changes and reload');
 passed.push('the tutor shows the current step and online mode in the title row and leaves at least 410px for messages at both desktop sizes');
 console.log(JSON.stringify({passed:passed.length,checks:passed},null,2));
} finally {await browser?.close();child.kill();if(child.exitCode===null)await once(child,'exit');}
