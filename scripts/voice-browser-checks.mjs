import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import path from 'node:path'

// Native WebRTC in both modes. Offline substitutes only the remote provider and
// microphone; live keeps the actual provider and uses known prerecorded speech.
export async function voiceChecks({evaluate,pageCdp,clickButton,fill,waitFor,waitText,runPython,database,evidenceRoot,log,liveVoice=false,speech=[]}) {
  const directory=path.join(evidenceRoot,`voice-${liveVoice?'live':'offline'}-${Date.now()}`)
  await fs.mkdir(directory,{recursive:true})
  const inventory=()=>runPython(['-c',`import sqlite3,json,sys;c=sqlite3.connect(sys.argv[1]);print(json.dumps({t:c.execute('SELECT COUNT(*) FROM '+t).fetchone()[0] for t in ('strategy_accounts','strategy_positions','strategy_bot_cycles','decision_records','paper_orders','paper_fills')}))`,database])
  const before=await inventory()
  await clickButton('Chat')
  await evaluate(`window.__voiceTest={peers:[],contexts:[],events:[],peak:0,chunks:[],streams:[],mode:'normal',remotePeers:[]};
    window.__voiceNativeRTC=window.RTCPeerConnection;
    window.__voiceNativeFetch=window.fetch;
    window.__voiceNativeMedia=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    window.RTCPeerConnection=class extends window.__voiceNativeRTC {
      constructor(...a){super(...a);window.__voiceTest.peers.push(this);this.addEventListener('track',event=>{
        const t=window.__voiceTest,stream=new MediaStream([event.track]);t.remoteStream=stream;
        const ctx=new AudioContext();t.contexts.push(ctx);ctx.resume();const source=ctx.createMediaStreamSource(stream),analyser=ctx.createAnalyser();source.connect(analyser);
        clearInterval(t.sampleTimer);t.sampleTimer=setInterval(()=>{const b=new Float32Array(analyser.fftSize);analyser.getFloatTimeDomainData(b);t.peak=Math.max(t.peak,...b.map(Math.abs));if(t.peak>.001&&!t.firstAudioAt)t.firstAudioAt=performance.now()},50);
        if(!t.recorder){t.recorder=new MediaRecorder(stream);t.recorder.addEventListener('dataavailable',e=>{if(e.data.size)t.chunks.push(e.data)});t.recorder.start(250)}
      })}
      createDataChannel(...a){const channel=super.createDataChannel(...a);channel.addEventListener('message',e=>{try{const m=JSON.parse(e.data);window.__voiceTest.events.push({type:m.type,delta:m.delta,start_ms:m.start_ms,end_ms:m.end_ms,code:m.error?.code,at:performance.now()})}catch{}});return channel}
    };
    navigator.mediaDevices.getUserMedia=async()=>{
      const t=window.__voiceTest;
      if(t.mode==='denied')throw new DOMException('Test microphone permission denied','NotAllowedError');
      const ctx=new AudioContext();t.inputContext=ctx;t.contexts.push(ctx);await ctx.resume();const destination=ctx.createMediaStreamDestination();t.destination=destination;t.streams.push(destination.stream);
      if(!${JSON.stringify(liveVoice)}){const oscillator=ctx.createOscillator(),gain=ctx.createGain();gain.gain.value=.04;oscillator.connect(gain).connect(destination);oscillator.start()}
      return destination.stream;
    };
    window.__voicePlaySpeech=async base64=>{const t=window.__voiceTest;const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));const buffer=await t.inputContext.decodeAudioData(bytes.buffer);const s=t.inputContext.createBufferSource();s.buffer=buffer;s.connect(t.destination);s.start();return buffer.duration};
    window.__voiceStats=async()=>{const t=window.__voiceTest,p=t.peers.at(-1),reports=p?await p.getStats():new Map();let sent=0,received=0;for(const r of reports.values()){if(r.type==='outbound-rtp'&&r.kind==='audio')sent+=r.bytesSent||0;if(r.type==='inbound-rtp'&&r.kind==='audio')received+=r.bytesReceived||0}return {sent,received,peak:t.peak,audioTime:document.querySelector('[aria-label="Voice answer"]').currentTime,time_to_first_audio_ms:t.firstAudioAt?t.firstAudioAt-t.startedAt:null,events:t.events,liveTracks:t.streams.flatMap(s=>s.getTracks()).filter(t=>t.readyState==='live').length}};`)
  if(!liveVoice) await evaluate(`window.fetch=async(...args)=>{
    if(!String(args[0]).includes('/api/voice-sessions'))return window.__voiceNativeFetch(...args);
    const t=window.__voiceTest;
    if(t.mode==='pending')return new Promise((resolve,reject)=>args[1].signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError'))));
    if(t.mode==='invalid')return new Response(JSON.stringify({answer_sdp:'invalid SDP'}),{status:201});
    const offer=JSON.parse(args[1].body),peer=new window.__voiceNativeRTC();t.remotePeers.push(peer);const ctx=new AudioContext();t.contexts.push(ctx);await ctx.resume();const destination=ctx.createMediaStreamDestination(),oscillator=ctx.createOscillator(),gain=ctx.createGain();gain.gain.value=.06;oscillator.frequency.value=440;oscillator.connect(gain).connect(destination);oscillator.start();destination.stream.getTracks().forEach(track=>peer.addTrack(track,destination.stream));
    peer.addEventListener('datachannel',({channel})=>{t.remoteChannel=channel;channel.addEventListener('open',()=>{
      if(t.mode==='no-start')return;
      channel.send(JSON.stringify({type:'session.started'}));
      channel.send(JSON.stringify({type:'session.input_transcript.delta',delta:'What is the Strategy cash?',start_ms:0,end_ms:1000}));
      channel.send(JSON.stringify({type:'session.output_transcript.delta',delta:'The Strategy account has 99520 dollars.',start_ms:1000,end_ms:3000}));
    });channel.addEventListener('message',({data})=>{if(JSON.parse(data).type==='session.close')channel.send(JSON.stringify({type:'session.closed'}))})});
    await peer.setRemoteDescription({type:'offer',sdp:offer.offer_sdp});await peer.setLocalDescription(await peer.createAnswer());
    if(peer.iceGatheringState!=='complete')await new Promise(resolve=>peer.addEventListener('icegatheringstatechange',()=>{if(peer.iceGatheringState==='complete')resolve()}));
    return new Response(JSON.stringify({session_id:'local-webrtc-fixture',answer_sdp:peer.localDescription.sdp,context_as_of:'2026-11-09T14:33:00Z'}),{status:201,headers:{'Content-Type':'application/json'}})
  }`)
  const status=()=>evaluate(`document.querySelector('[data-testid="voice-status"]').textContent`)
  const ended=async(fromComposer=false)=>{
    if (fromComposer) {
      const point=await evaluate(`(async()=>{const b=document.querySelector('[data-testid="chat-voice-toggle"]');b.scrollIntoView({block:'center'});await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return b.contains(document.elementFromPoint(x,y))?{x,y}:null})()`)
      assert.ok(point,'composer End receives actual pointer input')
      await pageCdp.send('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',clickCount:1})
      await pageCdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',clickCount:1})
    } else await clickButton('End voice')
    await waitFor(async()=>{const current=await status();return !['Connecting','Connected','Ending','Requesting'].some(x=>current.includes(x))},'voice finalized',18000)
    assert.equal(await evaluate(`window.__voiceTest.streams.every(s=>s.getTracks().every(t=>t.readyState==='ended'))`),true,'all microphone tracks stopped')
    assert.equal(await evaluate(`window.__voiceTest.peers.every(p=>p.connectionState==='closed')`),true,'all app peers closed')
  }
  let passed=false,stats,error
  try {
    await evaluate('window.__voiceTest.startedAt=performance.now()')
    if(liveVoice)await evaluate(`window.__voiceLiveLimit=setTimeout(()=>document.querySelector('[data-testid="end-voice"]').click(),90000)`)
    await clickButton('Start voice')
    await waitFor(async()=>/Connected|Failed/.test(await status()),'voice startup result',35000)
    assert.match(await status(),/Connected/,await evaluate(`document.querySelector('.voice-panel [role="alert"]')?.textContent||'Live startup failed'`))
    assert.equal(await evaluate(`!document.querySelector('.voice-panel').hidden && document.querySelector('[data-testid="chat-voice-toggle"]').getAttribute('aria-label')==='End live voice'`),true,'active voice drawer and composer End control stay available')
    await waitFor(()=>evaluate(`(()=>{const r=document.querySelector('.chat-form').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight})()`),'composer remains visible during active voice')
    if(liveVoice) {
      await evaluate(`window.__voicePlaySpeech(${JSON.stringify(speech[0])})`)
      await waitFor(()=>evaluate(`document.querySelector('[data-testid="voice-question"]')?.textContent.toLowerCase().includes('cash')`),'real recognized first spoken question',25000)
      await waitFor(()=>evaluate(`Boolean(document.querySelector('[data-testid="voice-answer"]')?.textContent.match(/99[,. ]?520|ninety.nine thousand five hundred (and )?twenty/i))`),'real grounded spoken balance',30000)
      const previous=await evaluate(`document.querySelector('[data-testid="voice-answer"]').textContent.length`)
      await evaluate(`window.__voicePlaySpeech(${JSON.stringify(speech[1])})`)
      await waitFor(()=>evaluate(`document.querySelector('[data-testid="voice-question"]')?.textContent.toLowerCase().includes('skip')`),'real recognized follow-up',20000)
      await waitFor(()=>evaluate(`document.querySelector('[data-testid="voice-answer"]').textContent.slice(${previous}).toLowerCase().includes('stale')`),'real grounded spoken skip explanation',25000)
    } else {
      await waitText('[data-testid="voice-question"]','Strategy cash')
      await waitText('[data-testid="voice-answer"]','99520')
    }
    await waitFor(async()=>{const s=await evaluate('window.__voiceStats()');return s.sent>0&&s.received>0&&s.peak>.001&&s.audioTime>.1},'non-silent bidirectional audio and advancing playback',12000)
    stats=await evaluate('window.__voiceStats()')
    assert.ok(stats.events.some(e=>e.type==='session.started'))
    await fs.writeFile(path.join(directory,'connected.png'),Buffer.from((await pageCdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'))
    await ended(true)
    assert.equal(await evaluate(`window.__voiceTest.events.some(e=>e.type==='session.closed')`),true,'provider finalization acknowledged')
    if(!liveVoice) {
      await evaluate(`window.__voiceTest.mode='denied'`)
      await clickButton('Start voice');await waitText('[data-testid="voice-status"]','Failed')
      await waitFor(()=>evaluate(`document.querySelector('.voice-panel [role="alert"]').textContent.includes('permission was denied')`),'visible permission error')
      await evaluate(`window.__voiceTest.mode='pending'`)
      await clickButton('Start voice');await waitText('[data-testid="voice-status"]','Connecting')
      await ended()
      await evaluate(`window.__voiceTest.mode='invalid'`)
      await clickButton('Start voice');await waitText('[data-testid="voice-status"]','Failed')
      assert.equal(await evaluate(`window.__voiceTest.streams.every(s=>s.getTracks().every(t=>t.readyState==='ended'))`),true)
      await evaluate(`window.__voiceTest.mode='normal'`)
      await clickButton('Start voice');await waitText('[data-testid="voice-status"]','Connected')
      await evaluate(`window.__voiceTest.remoteChannel.send(JSON.stringify({type:'error',error:{code:'fixture_error'}}))`)
      await waitText('[data-testid="voice-status"]','Ended')
      await evaluate(`document.querySelector('[aria-label="Voice answer"]').autoplay=false;window.__voiceTest.originalPlay=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=()=>Promise.reject(new DOMException('Test autoplay blocked','NotAllowedError'))`)
      await clickButton('Start voice');await waitText('[data-testid="voice-status"]','Connected')
      await waitText('[data-testid="voice-playback"]','Press play')
      await ended()
      await evaluate(`HTMLMediaElement.prototype.play=window.__voiceTest.originalPlay;document.querySelector('[aria-label="Voice answer"]').autoplay=true`)
      await clickButton('Start voice');await waitText('[data-testid="voice-status"]','Connected')
      await evaluate('window.__voiceTest.remoteChannel.close()')
      await waitText('[data-testid="voice-status"]','Disconnected')
      assert.equal(await evaluate(`window.__voiceTest.streams.every(s=>s.getTracks().every(t=>t.readyState==='ended'))`),true)
      await evaluate(`window.__voiceTest.mode='no-start'`)
      await clickButton('Start voice');await waitText('[data-testid="voice-status"]','Failed',30000)
      await evaluate(`window.__voiceTest.mode='normal'`)
      await clickButton('Start voice');await waitText('[data-testid="voice-status"]','Connected')
      await fill('[aria-label="Select chart timeframe"]','5m')
      await waitText('[data-testid="voice-status"]','Ended')
      await pageCdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true})
      assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'),true)
      await pageCdp.send('Emulation.setDeviceMetricsOverride',{width:1400,height:1000,deviceScaleFactor:1,mobile:false})
      await fill('[aria-label="Select chart timeframe"]','1m')
    }
    assert.equal(await inventory(),before,'voice never modifies account, cycle, decision or legacy orders')
    passed=true
  } catch(failure) {error=failure.message;throw failure}
  finally {
    try {if((await status()).includes('Connected'))await ended()}catch{}
    try {
      const recorded=await evaluate(`(async()=>{const t=window.__voiceTest;if(t.recorder?.state==='recording'){await new Promise(resolve=>{t.recorder.addEventListener('stop',resolve,{once:true});t.recorder.stop()})}const blob=new Blob(t.chunks,{type:'audio/webm'});if(!blob.size)return null;return await new Promise(resolve=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.readAsDataURL(blob)})})()`)
      if(recorded)await fs.writeFile(path.join(directory,'received-audio.webm'),Buffer.from(recorded,'base64'))
      if(!stats)stats=await evaluate('window.__voiceStats()')
      await evaluate(`clearTimeout(window.__voiceLiveLimit);window.fetch=window.__voiceNativeFetch;navigator.mediaDevices.getUserMedia=window.__voiceNativeMedia;window.RTCPeerConnection=window.__voiceNativeRTC;clearInterval(window.__voiceTest.sampleTimer);window.__voiceTest.remotePeers.forEach(p=>p.close());window.__voiceTest.contexts.forEach(c=>c.close());`)
    }catch{}
    await fs.writeFile(path.join(directory,'observed.json'),JSON.stringify({provenance:liveVoice?'Real Live API, synthetic prerecorded microphone, isolated constructed Strategy activity; physical devices untested':'Offline native WebRTC peers and generated audio, provider/captions controlled; not real provider evidence',passed,error,stats},null,2))
    log(`${passed?'PASS':'FAIL'} ${liveVoice?'real':'offline'} voice audio check. Evidence ${directory}`)
  }
}
