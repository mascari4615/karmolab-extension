const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const { createHash, generateKeyPairSync } = require('node:crypto');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const output = process.env.VERIFY_OUTPUT || path.join(root, 'dist/verify-utilities');
const fixture = `<!doctype html><html lang="ko" dark><meta charset="utf-8"><title>KarmoLab utility test</title><style>body{background:#111;color:#eee;font:16px system-ui;padding:24px}video{max-width:100%}button{padding:12px}ytd-comment-thread-renderer,ytd-comment-view-model{display:block;padding:12px;margin:8px;border:1px solid #555}</style><h1>KarmoLab utility test</h1><button id="tone">Start quiet test tone</button><video id="video"></video><ytd-comment-thread-renderer id="spoiler"><ytd-comment-view-model><span id="content-text">다음화 범인은 토끼</span></ytd-comment-view-model><div id="reply">답글도 함께 접기</div></ytd-comment-thread-renderer><ytd-comment-thread-renderer id="safe"><ytd-comment-view-model><span id="content-text">정말 재미있는 영상</span></ytd-comment-view-model></ytd-comment-thread-renderer><script>document.querySelector('#tone').onclick=()=>{const ctx=new AudioContext(),osc=ctx.createOscillator(),gain=ctx.createGain();osc.frequency.value=440;gain.gain.value=.01;osc.connect(gain).connect(ctx.destination);osc.start();ctx.resume();document.querySelector('#tone').textContent='Quiet tone playing'};</script></html>`;

// 팝업의 모든 탭과 끼운 설정 화면에서 버튼 크기 측정. 상태에 따라 숨는 버튼도 드러내서 포함
async function measureTouchButtons(popup) {
  const small = [];
  let count = 0;
  const measure = async (frame, place) => {
    const sizes = await frame.locator('button:visible').evaluateAll(nodes => nodes.map(node => {
      const { width, height } = node.getBoundingClientRect();
      return { name: node.id || node.getAttribute('aria-label') || node.textContent.trim(), width, height };
    }));
    assert.ok(sizes.length, `${place} must show buttons`);
    count += sizes.length;
    small.push(...sizes.filter(size => size.width < 43.99 || size.height < 43.99).map(size => `${place}: ${size.name} ${size.width}x${size.height}`));
  };
  await popup.evaluate(() => {
    for (const node of document.querySelectorAll('.kl-settings-pane button[hidden], #arcaSettingsFrame')) node.hidden = false;
  });
  for (const tab of await popup.locator('.kl-settings-nav [role=tab]').all()) {
    await tab.click();
    const place = await tab.innerText();
    await measure(popup.mainFrame(), place);
    const iframe = popup.locator('.kl-settings-pane:not([hidden]) iframe');
    if (!await iframe.count()) continue;
    const frame = await (await iframe.elementHandle()).contentFrame();
    for (const inner of await frame.getByRole('tab').all()) {
      await inner.click();
      await measure(frame, `${place} > ${await inner.innerText()}`);
    }
  }
  return { small, count };
}

// 마우스 화면의 아카라이브 색 팔레트. 색 칸 네 귀퉁이가 눌리는지, 빼기 글자가 바탕과 구분되는지, 색 바꾸기와 빼기가 저장되는지 확인
async function checkPalette(popup) {
  // 아카라이브 기능이 꺼져 있으면 설정 저장이 거절되므로 켜고 시작
  const toggle = popup.locator('#arcaToggle');
  await popup.locator('#kl-popup-tab-arca').click();
  await toggle.click();
  await popup.locator('#arcaToggle[aria-pressed=true]').waitFor();
  const frame = popup.frameLocator('#arcaSettingsFrame');
  await frame.getByRole('tab', { name: '화면 표시' }).click();
  const cells = frame.locator('#palette input[type=color]'), removes = frame.locator('#palette button');
  await cells.first().waitFor();
  const before = await cells.evaluateAll(nodes => nodes.map(node => node.value));
  assert.equal(await removes.count(), before.length, 'Every palette color needs a remove button');
  const { width, height } = await cells.first().boundingBox();
  for (const x of [3, width - 3]) for (const y of [3, height - 3]) await cells.first().click({ position: { x, y }, trial: true, timeout: 3000 });
  const contrast = await removes.first().evaluate(node => {
    const rgba = value => { const [r, g, b, a = 1] = value.match(/[\d.]+/g).map(Number); return { rgb: [r, g, b], a }; };
    const luminance = rgb => rgb.map(value => value / 255).map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4).reduce((sum, value, i) => sum + value * [.2126, .7152, .0722][i], 0);
    let ground = node;
    while (ground.parentElement && !rgba(getComputedStyle(ground).backgroundColor).a) ground = ground.parentElement;
    const [light, dark] = [getComputedStyle(node).color, getComputedStyle(ground).backgroundColor].map(value => luminance(rgba(value).rgb)).sort((a, b) => b - a);
    return (light + .05) / (dark + .05);
  });
  assert.ok(contrast >= 4.5, `Palette remove label contrast ${contrast.toFixed(2)}`);
  // 색을 고르면 화면이 먼저 바뀌고 저장은 뒤에 끝나므로 둘 다 대기
  const saved = async expected => {
    await popup.waitForFunction(async value => (await chrome.storage.local.get('karmoSettings')).karmoSettings?.arca?.palette?.join() === value, expected.join(), { timeout: 5000 });
    await popup.waitForFunction(value => [...document.querySelector('#arcaSettingsFrame').contentDocument.querySelectorAll('#palette input')].map(input => input.value).join() === value, expected.join(), { timeout: 5000 });
  };
  await cells.first().fill('#123456');
  await saved(['#123456', ...before.slice(1)]);
  await removes.first().click();
  await saved(before.slice(1));
  await toggle.click();
  await popup.locator('#arcaToggle[aria-pressed=false]').waitFor();
  return contrast;
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kl-utilities-')), extension = path.join(tmp, 'extension');
  fs.mkdirSync(extension);
  for (const file of ['features','dev','background.mjs','_locales','icons','popup.html','popup.js','manifest.json']) fs.cpSync(path.join(root,file),path.join(extension,file),{recursive:true});
  fs.appendFileSync(path.join(extension,'features/volume-offscreen.mjs'),'\nglobalThis.__volumeTest = sessions;\n');
  if (process.env.VERIFY_MUTATION === '1') {
    const file = path.join(extension, 'features/volume-offscreen.mjs');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replaceAll('percent / 100', '1'));
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(extension,'manifest.json'),'utf8'));
  const key = generateKeyPairSync('rsa',{modulusLength:2048}).publicKey.export({format:'der',type:'spki'});
  manifest.key = key.toString('base64');
  manifest.permissions.push('tabCapture'); manifest.optional_permissions=[]; manifest.host_permissions.push('https://arca.live/*');
  const extensionId = createHash('sha256').update(key).digest('hex').slice(0,32).replace(/[0-9a-f]/g,c=>String.fromCharCode(97+parseInt(c,16)));
  fs.writeFileSync(path.join(extension,'manifest.json'),JSON.stringify(manifest));
  const server=http.createServer((request,response)=>{response.setHeader('Content-Type','text/html; charset=utf-8');response.end(fixture);});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin=`http://127.0.0.1:${server.address().port}`;
  let context;
  try {
    context=await chromium.launchPersistentContext(path.join(tmp,'profile'),{channel:'msedge',headless:false,ignoreDefaultArgs:['--disable-extensions'],args:['--enable-unsafe-extension-debugging',`--disable-extensions-except=${extension}`,`--load-extension=${extension}`],viewport:{width:1440,height:900},locale:'ko-KR'});
    await context.addInitScript(({origin})=>{
      if(location.protocol!=='chrome-extension:')return;
      const query=chrome.tabs.query.bind(chrome.tabs);
      // 유튜브 설정 화면은 유튜브 탭을, 나머지 팝업은 소리 시험 탭을 현재 탭으로 인식
      const active=location.pathname.endsWith('/youtube-settings.html')?'https://www.youtube.com/*':origin+'/*';
      chrome.tabs.query=(options,...rest)=>options.active?query({url:active},...rest):query(options,...rest);
    },{origin});
    const page=context.pages()[0];await page.goto(origin);await page.locator('#tone').click();
    const browserSession=await context.browser().newBrowserCDPSession();
    const tabTargets=await browserSession.send('Target.getTargets',{filter:[{type:'tab'},{exclude:true}]});
    const targetInfo=tabTargets.targetInfos.find(item=>item.url.startsWith(origin));
    assert.ok(targetInfo,JSON.stringify(tabTargets));
    await browserSession.send('Extensions.triggerAction',{id:extensionId,targetId:targetInfo.targetId});
    const popup=await context.newPage();popup.on('console',message=>{if(message.type()==='warning'||message.type()==='error')console.log('popup:',message.text());});await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    const openTab = id => popup.locator('#kl-popup-tab-' + id).click();
    const openSiteTools = async () => { await openTab('sites'); await popup.locator('#volumeApply:not([disabled])').waitFor(); };
    await openSiteTools();
    const comments = await context.newPage();
    await comments.route('https://www.youtube.com/**', route => route.fulfill({contentType:'text/html; charset=utf-8',body:fixture}));
    await comments.goto('https://www.youtube.com/fixture-keywords');
    await openTab('keywords');
    const keywordInput = popup.locator('#keywordEditor input[type=text]');
    await keywordInput.fill('다음화');
    await keywordInput.press('Enter');
    await popup.locator('#keywordSave').click();
    const spoiler = comments.locator('#spoiler'), spoilerText = comments.locator('#spoiler #content-text');
    const folded = () => comments.locator('#spoiler.kl-keyword-folded').waitFor({ state: 'attached' });
    await folded();
    assert.equal(await spoiler.isVisible(), false, 'A matching comment and its replies must disappear without a notice');
    assert.equal(await comments.locator('#safe #content-text').isVisible(), true);
    // 숨긴 댓글 복구와 키워드 켜고 끄기는 유튜브 탭에 끼운 설정 화면에 있음
    await openTab('youtube');
    const youtubeSettings = popup.frameLocator('#kl-popup-pane-youtube iframe');
    await youtubeSettings.getByRole('tab', { name: '숨긴 항목' }).click();
    const showOnce = youtubeSettings.getByRole('button', { name: '한 번 보기' });
    await showOnce.waitFor();
    assert.equal(await showOnce.count(), 1, 'Only the matching comment is listed as hidden');
    await showOnce.press('Space');
    await comments.locator('#reply').waitFor();
    await spoilerText.evaluate(node => { node.textContent = '다음화 이야기'; });
    await folded();
    await spoilerText.evaluate(node => { node.textContent = '안전한 댓글'; });
    await spoiler.waitFor();
    await spoilerText.evaluate(node => { node.textContent = '다음화 이야기'; });
    await folded();
    await youtubeSettings.getByRole('tab', { name: '필터와 차단' }).click();
    const keywordToggle = youtubeSettings.locator('#keywords');
    await keywordToggle.uncheck();
    await spoiler.waitFor();
    await keywordToggle.check();
    await folded();
    await comments.screenshot({path:path.join(output,'keyword-comments.png'),fullPage:true});
    await page.bringToFront();
    await browserSession.send('Extensions.triggerAction',{id:extensionId,targetId:targetInfo.targetId});
    await openSiteTools();
    await popup.locator('#siteVolumeNumber').fill('200');await popup.locator('#volumeApply').click();
    await popup.waitForFunction(()=>!document.querySelector('#volumeApply').disabled);
    const status=await popup.locator('#volumeStatus').innerText();console.log({status});
    assert.ok(status.includes('200%')&&status.includes('조절 중'),status);
    const targets=await browserSession.send('Target.getTargets');
    const target=targets.targetInfos.find(item=>item.url===`chrome-extension://${extensionId}/features/volume-offscreen.html`);
    assert.ok(target,'actual offscreen audio document must exist');
    const {sessionId}=await browserSession.send('Target.attachToTarget',{targetId:target.targetId,flatten:false});
    let requestId=0;const requests=new Map();
    browserSession.on('Target.receivedMessageFromTarget',event=>{if(event.sessionId!==sessionId)return;const message=JSON.parse(event.message);if(message.id&&requests.has(message.id)){const handlers=requests.get(message.id);requests.delete(message.id);message.error?handlers.reject(message.error):handlers.resolve(message.result);}});
    const evaluate=expression=>new Promise((resolve,reject)=>{const id=++requestId;requests.set(id,{resolve,reject});browserSession.send('Target.sendMessageToTarget',{sessionId,message:JSON.stringify({id,method:'Runtime.evaluate',params:{expression,awaitPromise:true,returnByValue:true}})}).catch(reject);});
    const rms=async()=>{const result=await evaluate(`(async()=>{const session=[...globalThis.__volumeTest.values()][0];const analyser=session.context.createAnalyser();analyser.fftSize=2048;session.gain.connect(analyser);await new Promise(r=>setTimeout(r,200));const data=new Float32Array(2048);analyser.getFloatTimeDomainData(data);session.gain.disconnect(analyser);return Math.sqrt(data.reduce((sum,value)=>sum+value*value,0)/data.length)})()`);if(result.exceptionDetails)throw Error(result.exceptionDetails.text);return result.result.value;};
    const boosted=await rms();
    await popup.locator('#siteVolumeNumber').fill('100');await popup.locator('#volumeApply').click();await popup.waitForFunction(()=>!document.querySelector('#volumeApply').disabled);
    const normal=await rms(),ratio=boosted/normal;
    assert.ok(normal>0.001&&ratio>1.8&&ratio<2.2,JSON.stringify({normal,boosted,ratio}));
    await popup.locator('#siteVolumeNumber').fill('50');await popup.locator('#volumeApply').click();
    await popup.waitForFunction(()=>!document.querySelector('#volumeApply').disabled);
    await popup.locator('#volumeStop').click();
    await page.waitForFunction(()=>document.querySelector('#video').volume===.5);
    const stopped = await evaluate('globalThis.__volumeTest.size');
    assert.equal(stopped.result.value,0,'Stop must release every audio session');
    await page.reload();
    await page.waitForFunction(()=>document.querySelector('#video').volume===.5);
    await page.locator('#video').evaluate(node => { const audio=document.createElement('audio');audio.id='lateAudio';document.body.append(audio); });
    await page.waitForFunction(()=>document.querySelector('#lateAudio').volume===.5);
    await popup.reload();await openSiteTools();
    assert.equal(await popup.locator('#siteVolumeNumber').inputValue(),'50');
    await popup.locator('#siteVolumeNumber').fill('301');await popup.locator('#volumeApply').click();
    assert.ok((await popup.locator('#volumeStatus').innerText()).includes('300'));
    const saved = await popup.evaluate(async origin => (await chrome.storage.local.get('volumeSites')).volumeSites[origin],origin);
    assert.equal(saved,50,'Invalid input must not overwrite remembered volume');
    await popup.locator('#base64Site').click();
    await popup.waitForFunction(()=>!document.querySelector('#base64Site').disabled);
    await popup.locator('#base64Site').click();
    await popup.waitForFunction(()=>!document.querySelector('#base64Site').disabled);
    assert.equal(await popup.evaluate(origin=>chrome.permissions.contains({origins:[origin.replace(/:\d+$/, '')+'/*']}),origin),true,'Turning Base64 off must retain volume permission');
    await popup.reload();
    const paletteContrast=await checkPalette(popup);
    await openSiteTools();
    await popup.setViewportSize({width:320,height:720});
    assert.equal(await popup.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Popup must fit 320px');
    await popup.locator('#siteVolumeNumber').focus();await popup.keyboard.press('Tab');
    assert.equal(await popup.evaluate(()=>document.activeElement.id),'volumeApply');
    await popup.screenshot({path:path.join(output,'volume-popup.png'),fullPage:true});
    const touchSession=await context.newCDPSession(popup);
    await touchSession.send('Emulation.setTouchEmulationEnabled',{enabled:true});
    assert.equal(await popup.evaluate(()=>matchMedia('(pointer: coarse)').matches),true);
    for (const id of ['siteVolumeRange','siteVolumeNumber']) {
      assert.ok(await popup.locator('#'+id).evaluate(node=>node.getBoundingClientRect().height)>=44,`${id} touch target must be 44px`);
    }
    const touchButtons=await measureTouchButtons(popup);
    assert.deepEqual(touchButtons.small,[],'Every popup button must be a 44px touch target');
    const result={browser:'Edge',normalRms:normal,boostedRms:boosted,ratio,actualTabCapture:true,keywordHideShowOnceReuseToggle:true,volumeRememberReloadDynamicMedia:true,stopReleasedAudio:true,invalidInputPreservesValue:true,sharedBase64VolumePermission:true,popup320Keyboard:true,paletteMouse:{contrast:paletteContrast},touchButtons:touchButtons.count,permissionDialog:'pregranted in isolated fixture',action:'Extensions.triggerAction in disposable Edge profile only',popup:'full-page popup view, fixture active tab query'};
    fs.writeFileSync(path.join(output,'result.json'),JSON.stringify(result,null,2));console.log(result);
  } catch(error) {
    fs.writeFileSync(path.join(output,'failure.json'),JSON.stringify({message:error.message,stack:error.stack},null,2));
    throw error;
  } finally {await context?.close();await new Promise(resolve=>server.close(resolve));fs.rmSync(tmp,{recursive:true,force:true,maxRetries:6,retryDelay:200});}
})().catch(error=>{console.error(error);process.exitCode=1;});
