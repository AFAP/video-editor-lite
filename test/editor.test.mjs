import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { normalizeColorKey as nativeColorKey } from '../color-key.mjs';
import {normalizeDuckingConfig as nativeDucking,buildDuckingEnvelope as nativeEnvelope} from '../audio-ducking.mjs';

// Run the shipped inline script in an isolated lightweight DOM adapter.
// These tests cover editing state; visual layout is verified separately.
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);

class Element {
  constructor() {
    this.style = { setProperty() {} };
    this.classList = { add() {}, remove() {}, toggle() {} };
    this.listeners = {};
    this.dataset = {};
    this.attributes = {};
    this.children = [];
    this.value = '';
    this.innerHTML = '';
    this.textContent = '';
    this.width = 1280; this.height = 720;
    this.clientWidth = 900; this.clientHeight = 440;
  }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  setAttribute(key, value) { this.attributes[key] = String(value); }
  getAttribute(key) { return this.attributes[key] ?? null; }
  removeAttribute(key) { delete this.attributes[key]; }
  appendChild(node) { this.children.push(node); }
  querySelector() { return new Element(); }
  getContext() { return new Proxy({}, {get: (_, key) => key === 'measureText' ? text => ({width:String(text).length*8}) : key === 'createLinearGradient' || key === 'createRadialGradient' ? () => ({addColorStop() {}}) : () => {}}); }
  toDataURL() { return 'data:image/png;base64,test'; }
  getBoundingClientRect() { return {left:0,top:0,width:900,height:440}; }
  focus() {} select() {} contains() { return false; }
  remove() { this.removed=true; } load() {} pause() {}
  removeEventListener(type,fn) { this.listeners[type]=(this.listeners[type]||[]).filter(item=>item!==fn); }
  showModal() { this.open=true; } close() { this.open=false; }
  click() { this.clicks=(this.clicks||0)+1; }
}

function editor({storageBlocked = false, tracks = [], page = {}, browser = {}, overrides = {}} = {}) {
  const frames = [];
  const clock = {time:0};
  const requests=[];
  const blobs=new Map(),revoked=[];
  const elements = new Map(ids.map(id => [id, new Element()]));
  const generic = new Element();
  const document = {
    body:new Element(), activeElement:null, listeners:{},
    querySelector(selector) {
      if (selector.startsWith('#')) return elements.get(selector.slice(1)) ?? null;
      if (selector === 'dialog[open]') return null;
      return generic;
    },
    createElement(tag) {
      const el=new Element();
      if(tag==='video'||tag==='audio'){
        el.readyState=1;el.duration=10;el.videoWidth=1920;el.videoHeight=1080;
        Object.defineProperty(el,'src',{set(url){this.url=url;const file=blobs.get(url);this.duration=file?.duration??10;this.failure=file?.failure;this.readyState=file?.failure?0:1;},get(){return this.url;}});
        el.load=()=>{if(el.failure)queueMicrotask(()=>{for(const fn of el.listeners.error||[])fn();});};
      }
      return el;
    },
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
  };
  const context = vm.createContext({
    document, location:{protocol:'file:',hostname:'',port:'',...page}, console, structuredClone, performance:{now:()=>clock.time},
    localStorage:{getItem() { if (storageBlocked) throw Error('blocked'); return null; },setItem() {}},
    setTimeout:() => 1, clearTimeout() {}, setInterval() {},
    requestAnimationFrame:fn => { frames.push(fn); return frames.length; },
    AbortController, ResizeObserver:class {observe() {}},
    URL:{createObjectURL(file){const url='blob:test-'+blobs.size;blobs.set(url,file);return url;},revokeObjectURL(url){revoked.push(url);}},
    Image:class {constructor(){this.naturalWidth=256;this.naturalHeight=256;this.complete=true;}async decode(){}},
    fetch:async url => {requests.push(url);return {ok:true,json:async () => ({ok:true,version:'test'})};},
    MediaRecorder:{isTypeSupported:() => true},
    window:{addEventListener() {},removeEventListener() {},...browser},indexedDB:browser.indexedDB,...overrides,
  });
  let js = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  js = js.replace(/\}\)\(\);\s*$/, `globalThis.testApi = { S, settings, bridge, history,
    SPEECH_CONFIG_KEY,readLocalSpeechConfig,writeLocalSpeechConfig,saveSpeechConfig,clearLocalSpeechKey,syncLocalSpeechConfig,recognizeSpeech,fillSubtitleStyles,subtitleStyle,captionStyleOf,rememberCaptionSelection,syncCaptionStyles,setCaptionSync,centerSelectedText,
    normalizeDuckingConfig,normalizeDuckingPoints,duckingGain,buildDuckingEnvelope,clipDuckingEnvelope,duckingExpression,sourceUsageCounts,sourceReferences,openSourceUsage,locateSourceReference,voiceActivity,trackDuckingGain,exportDucking,planAudioDucking,applyAudioDucking,removeAudioDucking,invalidateDucking,pruneDuckingConfigs,clipBaseVolume,
    normalizeVisualTransform,visualGeometry,NUMERIC_FIELDS,setNumericValue,resetNumericValue,syncAllNumericInputs,setStaticVisual,copyClipProperties,planPropertyPaste,pasteClipProperties,propertyOptions,openPropertyPaste,planClipReplacement,applyClipReplacement,openReplacement,loadReplacementFile,replacementState,closeReplacement,applyImageMotion,remappedAnimation,
    planImageDurations,applyImageDurations,previewImageDurations,participatingSources,syncBridgeSources,watchBridgeJob,savedExportJob,saveExportJob,projectMissingSources,renderProjectLinks,
    appendClip, addSourceToTimeline, importPickedFiles, reorderTrack, normalizeTrackNames, setClipTransform, syncTransformInputs, refreshKeyframeInspector, copyTimelineSelection, pasteTimelineSelection, layout, outputSize, splitAtPlayhead, duplicateSelected,
    deleteSelected, commitHistory, undo, redo, readSettings, updateOutputNote, togglePlay,
    activeRows, visualRows, totalDuration, addTrack, moveClipTo, mediaForClip, preloadUpcomingMedia, snapStart, clipVolume, mediaKind,
    normalizeColorKey,keyPixels,setClipColorKey,syncColorKeyInspector,overlayAtPlayhead,startExport,
    parseSrt,serializeSrt,setSpeechDraft,speechState,validateSpeechDraft,applySpeechCaptions,
    buildProject,validateProject,prepareProject,applyProject,projectState,connectPreviousClip,transitionState,
    relinkProjectFiles,pickProjectMedia,closeProjectDialog,matchProjectFiles,chooseMediaFiles,rememberSourceFile,loadSourceFile,authorizeProjectSource,
    setSelection,selectionEntries,groupSelection,detachAudio,rippleDelete,closeTimelineGaps,isLocked,clipKind,snapStep,alignmentIssues,applyAlignmentFix,
    animationValue,setAnimationValue,validateAnimation,applyCaptionStyle,openCaptionEditor,detectBridge,openSpeech,
    transitionCuts,transitionItems,insertTransition,removeTransition,selectedTransition,reconcileLinkedTransitions,paintTransitionDemo,
    createFancyText,applyFancyToSelected,applyTextPreset,FANCY_TEXT_PRESETS,FANCY_CATEGORIES,TEXT_PRESETS,createSticker,STICKER_ASSETS,STICKER_CATEGORIES,STICKER_ATLAS_SIZE,drawTextLayer,filterLibraryItems,
    quiet() { renderSources = renderTimeline = renderPanels = drawAt = updateSummary = refreshHistoryUi = refreshThumb = () => {};
      seek = time => { S.time = clamp(time,0,totalDuration()); };
      stopPlayback = () => { S.playing = false; };
    }
  }; })();`);
  vm.runInContext(js, context, {timeout:2000});
  const api = context.testApi;
  api.quiet();
  for(const kind of tracks)api.addTrack(kind);
  api.S.activeTrack='v1';
  return {api, elements, document, frames, clock, requests,revoked};
}

function playbackMedia(initialTime) {
  let time = initialTime;
  const listeners = new Set();
  return {
    readyState:2, ended:false, playStarts:[], seekTargets:[],
    get currentTime() { return time; },
    set currentTime(value) {
      time = value; this.seekTargets.push(value);
      queueMicrotask(() => { for (const fn of [...listeners]) fn(); });
    },
    addEventListener(type, fn) { if (type === 'seeked') listeners.add(fn); },
    removeEventListener(type, fn) { if (type === 'seeked') listeners.delete(fn); },
    async play() { this.playStarts.push(time); },
    pause() {},
    advance(value) { time = value; },
  };
}

async function untilFrame(frames) {
  for (let n=0;n<20 && !frames.length;n++) await Promise.resolve();
  assert.ok(frames.length,'playback should reach its first animation frame');
}

async function pausePlayback(api, frames, playback) {
  await api.togglePlay();
  while (frames.length) frames.shift()();
  await playback;
}

test('single-page document has unique IDs and every literal ID reference exists', () => {
  assert.equal(new Set(ids).size, ids.length);
  for (const match of html.matchAll(/\$\(['"]#([\w-]+)['"]\)/g)) assert.ok(ids.includes(match[1]), match[1]);
  assert.equal((html.match(/<script\b/g) || []).length, 1);
  assert.ok(!/<(?:script|link)[^>]+(?:src|href)=["']https?:/i.test(html));
});

test('shipped script starts with available or blocked browser storage', () => {
  assert.ok(editor().api);
  assert.deepEqual(JSON.parse(JSON.stringify(editor({storageBlocked:true}).api.readSettings())), {});
});

test('public browser edition never probes local services and still imports SRT captions',async()=>{
  const {api,elements,requests}=editor({page:{protocol:'https:',hostname:'afap.github.io'}});
  assert.equal(await api.detectBridge(false),false);assert.equal(requests.length,0);assert.equal(api.bridge.base,'');
  assert.equal(elements.get('bridgeBadge').textContent,'浏览器版');assert.equal(elements.get('btnSpeech').textContent,'导入字幕');
  await api.openSpeech();assert.equal(requests.length,0);assert.equal(elements.get('btnRecognize').disabled,true);
  assert.equal(elements.get('btnTtsGenerate').disabled,true);assert.equal(elements.get('speechApiKey').value,'');
  api.setSpeechDraft(api.parseSrt('1\n00:00:00,000 --> 00:00:01,000\nHello'));api.applySpeechCaptions();
  assert.equal(api.S.texts[0].content,'Hello');assert.equal(requests.length,0);assert.equal(elements.get('btnProofreadCaptions').disabled,true);
});

test('local editor keeps bridge detection and AI speech available',async()=>{
  const {api,elements,requests}=editor({page:{protocol:'http:',hostname:'127.0.0.1',port:'60001'}});
  assert.equal(await api.detectBridge(false),true);assert.ok(requests.every(url=>url.startsWith('http://127.0.0.1:')));
  assert.ok(api.bridge.base);assert.notEqual(elements.get('btnSpeech').textContent,'导入字幕');
});

function seed(api) {
  const source = {id:'source',name:'sample.mp4',duration:10,width:1920,height:1080,size:1024,el:{pause() {}},url:'blob:test'};
  api.S.sources.push(source);
  const clip = api.appendClip(source,1,9);
  return {source,clip};
}

test('new projects start with one visual track and create audio/text tracks only when used',()=>{
  const {api}=editor();assert.equal(api.S.tracks.length,1);assert.equal(api.S.tracks[0].id,'v1');
  api.openCaptionEditor();assert.equal(api.S.tracks.length,1,'opening an empty caption panel must not add a track');
  seed(api);assert.equal(api.S.tracks.length,1,'importing video uses the existing visual track');
  const audio={id:'music',kind:'audio',duration:10};api.S.sources.push(audio);api.appendClip(audio,0,4);
  assert.equal(api.S.tracks.length,2);assert.equal(api.S.clips.at(-1).trackId,'a1');
  api.appendClip(audio,4,8);assert.equal(api.S.tracks.length,2,'reuse the audio track');
  api.createFancyText(api.FANCY_TEXT_PRESETS[0].id);
  assert.equal(api.S.tracks.length,3);assert.equal(api.S.texts[0].trackId,'t1');
});

test('minimal projects can save and restore while older multitrack projects retain their tracks',async()=>{
  const minimal=editor().api;const project=minimal.buildProject();assert.doesNotThrow(()=>minimal.validateProject(project));
  minimal.addTrack('visual');await minimal.prepareProject(project);await minimal.applyProject();assert.equal(minimal.S.tracks.length,1);
  const older=editor({tracks:['text','visual','audio']}).api;const oldProject=older.buildProject();
  await minimal.prepareProject(oldProject);await minimal.applyProject();assert.equal(minimal.S.tracks.length,4);
});

test('empty auxiliary tracks may be removed and the remaining visual track stays active',()=>{
  const {api,elements}=editor();
  function remove(id){elements.get('trackHeads').listeners.click[0]({target:{closest(selector){return selector==='[data-track]'?{dataset:{track:id}}:{dataset:{action:'remove'}};}}});}
  api.addTrack('audio');remove('a1');assert.equal(api.S.tracks.length,1);assert.equal(api.S.activeTrack,'v1');
  api.addTrack('text');remove('t1');assert.equal(api.S.tracks.length,1);assert.equal(api.S.activeTrack,'v1');
  remove('v1');assert.equal(api.S.tracks.length,1,'retain a visual canvas track');
});

test('multiselect duplication preserves offsets and grouping, and undoes as one edit',()=>{
  const {api}=editor({tracks:['visual']});const {source,clip}=seed(api);const second=api.appendClip(source,0,2,'v2');second.start=3;
  api.setSelection([{type:'clip',id:clip.id},{type:'clip',id:second.id}]);api.groupSelection();const group=clip.groupId;assert.ok(group);assert.equal(second.groupId,group);
  api.duplicateSelected();assert.equal(api.S.clips.length,4);const copies=api.S.clips.slice(2);
  assert.equal(copies[1].start-copies[0].start,3);assert.equal(copies[0].groupId,copies[1].groupId);assert.notEqual(copies[0].groupId,group);
  api.undo();assert.equal(api.S.clips.length,2);assert.equal(api.selectionEntries().length,2);
});

test('locked tracks protect clips from split, movement and multiselect deletion',()=>{
  const {api}=editor({tracks:['visual']});const {source,clip}=seed(api);const other=api.appendClip(source,0,2,'v2');api.S.tracks.find(t=>t.id==='v1').locked=true;
  api.setSelection([{type:'clip',id:clip.id}]);api.S.time=3;api.splitAtPlayhead();assert.equal(api.S.clips.length,2);
  assert.equal(api.moveClipTo(clip,4,'v2'),false);assert.equal(clip.start,0);
  api.setSelection([{type:'clip',id:clip.id},{type:'clip',id:other.id}]);api.deleteSelected();assert.equal(api.S.clips.length,1);assert.equal(api.S.clips[0].id,clip.id);
});

test('ripple deletion trims crossing audio and subtitles while preserving locked tracks',()=>{
  const {api}=editor({tracks:['visual', 'audio', 'text']});const {source,clip}=seed(api);Object.assign(source,{kind:'video',duration:30});Object.assign(clip,{start:5,in:0,out:3});
  const later=api.appendClip(source,0,2);later.start=10;
  const audio=api.appendClip(source,0,20,'a1');audio.audioOnly=true;audio.trackId='a1';audio.start=0;
  const locked=api.appendClip(source,0,2,'v2');locked.start=12;api.S.tracks.find(t=>t.id==='v2').locked=true;
  api.S.texts.push({id:'caption',trackId:'t1',start:6,end:12,content:'hello'});
  api.setSelection([{type:'clip',id:clip.id}]);api.commitHistory();api.rippleDelete();
  assert.equal(later.start,10,'removed objects are not mutated in place');assert.equal(api.S.clips.find(c=>c.id===later.id).start,7);
  const parts=api.S.clips.filter(c=>c.audioOnly);assert.equal(parts.length,2);assert.equal(parts[0].out,5);assert.equal(parts[1].in,8);assert.equal(parts[1].start,5);
  assert.equal(api.S.texts[0].start,5);assert.equal(api.S.texts[0].end,9);assert.equal(api.S.clips.find(c=>c.id===locked.id).start,12);
  api.undo();assert.equal(api.S.clips.length,4);assert.equal(api.S.texts[0].start,6);
});

test('close gaps removes only globally empty intervals',()=>{
  const {api}=editor();const {source,clip}=seed(api);Object.assign(clip,{start:2,in:0,out:2});const other=api.appendClip(source,0,2);other.start=7;
  api.closeTimelineGaps();assert.equal(api.S.clips[0].start,0);assert.equal(api.S.clips[1].start,2);assert.equal(api.totalDuration(),4);
});

test('separated audio retains timing, automation and a group, without duplicating video or audio output',()=>{
  const {api}=editor();const {source,clip}=seed(api);source.kind='video';clip.start=2;clip.volume=.4;clip.keyframes={volume:[{time:1,value:.4},{time:9,value:1}]};
  api.setSelection([{type:'clip',id:clip.id}]);api.detachAudio();const audio=api.S.clips.find(c=>c.audioOnly);
  assert.ok(audio);assert.equal(audio.in,clip.in);assert.equal(audio.start,clip.start);assert.equal(audio.groupId,clip.groupId);
  assert.equal(api.clipKind(audio),'audio');assert.equal(api.visualRows(3).length,1);assert.equal(api.clipVolume(clip,1,8),0);assert.ok(api.clipVolume(audio,1,8)>0);
  const project=api.buildProject();assert.doesNotThrow(()=>api.validateProject(project));assert.ok(project.clips.some(c=>c.audioOnly));
  api.undo();assert.equal(api.S.clips.length,1);assert.equal(api.S.clips[0].muted,false);
});

test('source-relative keyframes interpolate and retain their animation across split and trim',()=>{
  const {api}=editor();const {clip}=seed(api);clip.keyframes={scale:[{time:1,value:1},{time:9,value:2}]};
  assert.equal(api.animationValue(clip,'scale',5),1.5);api.S.time=4;api.splitAtPlayhead();const [left,right]=api.S.clips;
  assert.equal(api.animationValue(left,'scale',5),1.5);assert.equal(api.animationValue(right,'scale',5),1.5);
  assert.notEqual(left.keyframes,right.keyframes);right.in=6;assert.equal(api.animationValue(right,'scale',6),1.625);
});

test('keyframe editing clamps values, replaces a point and validates saved animation',()=>{
  const {api}=editor();const {clip,source}=seed(api);source.kind='video';api.S.time=2;api.setAnimationValue(clip,'opacity',.5,{force:true});api.setAnimationValue(clip,'opacity',2);
  assert.equal(clip.keyframes.opacity.length,1);assert.equal(clip.keyframes.opacity[0].value,1);
  const project=api.buildProject();assert.doesNotThrow(()=>api.validateProject(project));
  project.clips[0].keyframes.scale=[{time:3,value:1},{time:2,value:2}];assert.throws(()=>api.validateProject(project),/关键帧/);
  assert.throws(()=>api.validateAnimation({unknown:[]}),/关键帧/);
});

test('caption batch styling preserves text, timing and locked captions',()=>{
  const {api}=editor({tracks:['text']});seed(api);const a={id:'ta',trackId:'t1',start:0,end:2,content:'one',size:7,color:'#ff0000',caption:true},b={id:'tb',trackId:'t1',start:3,end:4,content:'two',size:4,caption:true};
  api.S.texts.push(a,b);api.setSelection([{type:'text',id:a.id}]);api.applyCaptionStyle();assert.equal(b.size,7);assert.equal(b.color,'#ff0000');assert.equal(b.content,'two');assert.equal(b.start,3);assert.equal(b.end,4);
  api.S.tracks.find(t=>t.id==='t1').locked=true;a.size=9;api.applyCaptionStyle();assert.equal(b.size,7);
});

test('locked tracks, groups, separated audio and animation restore from a saved project',async()=>{
  const {api}=editor();const {source,clip}=seed(api);source.kind='video';clip.keyframes={scale:[{time:1,value:1},{time:9,value:2}]};
  api.setSelection([{type:'clip',id:clip.id}]);api.detachAudio();api.S.tracks.find(t=>t.id==='v1').locked=true;
  const project=api.buildProject();assert.doesNotThrow(()=>api.validateProject(project));
  await api.prepareProject(project);await api.applyProject();
  assert.equal(api.S.tracks.find(t=>t.id==='v1').locked,true);const video=api.S.clips.find(c=>!c.audioOnly),audio=api.S.clips.find(c=>c.audioOnly);
  assert.equal(video.groupId,audio.groupId);assert.equal(api.animationValue(video,'scale',5),1.5);assert.equal(audio.trackId,'a1');
  const oldGroup=video.groupId;api.S.tracks.find(t=>t.id==='v1').locked=false;api.S.seq=Number(oldGroup.slice(1))-1;
  api.setSelection(api.S.clips.map(c=>({type:'clip',id:c.id})));api.groupSelection();
  assert.notEqual(video.groupId,oldGroup,'new groups must not reuse a restored group ID');assert.equal(video.groupId,audio.groupId);
});

test('detaching audio creates an unlocked audio track and rolls back the whole operation in one undo',()=>{
  const {api}=editor({tracks:['audio']});const {source,clip}=seed(api);source.kind='video';api.S.tracks.find(t=>t.id==='a1').locked=true;
  api.setSelection([{type:'clip',id:clip.id}]);api.commitHistory();const count=api.S.tracks.length;
  api.detachAudio();assert.equal(api.S.tracks.length,count+1);assert.equal(api.S.clips.length,2);
  api.undo();assert.equal(api.S.tracks.length,count);assert.equal(api.S.clips.length,1);assert.equal(api.S.clips[0].muted,false);
});

test('split preserves transform, volume, mute and fades on both halves', () => {
  const {api} = editor(); const {clip} = seed(api);
  Object.assign(clip,{scale:.65,ox:.12,oy:-.2,volume:.3,muted:true,fadeIn:.5,fadeOut:1});
  api.S.time = 3;
  api.splitAtPlayhead();
  assert.equal(api.S.clips.length,2);
  const [left,right] = api.S.clips;
  assert.equal(left.out,4); assert.equal(right.in,4); assert.equal(right.out,9);
  assert.notEqual(left.id,right.id);
  for (const prop of ['scale','ox','oy','volume','muted','fadeIn','fadeOut']) assert.equal(left[prop],right[prop],prop);
  assert.equal(api.layout().at(-1).end,8);
});

test('split at a boundary does not create zero-length clips', () => {
  const {api} = editor(); seed(api);
  api.S.time = 0; api.splitAtPlayhead(); assert.equal(api.S.clips.length,1);
  api.S.time = 8; api.splitAtPlayhead(); assert.equal(api.S.clips.length,1);
});

test('delete, undo and redo restore clips and their media references', () => {
  const {api} = editor(); const {source} = seed(api); api.commitHistory();
  api.deleteSelected(); api.commitHistory(); assert.equal(api.S.clips.length,0);
  api.undo(); assert.equal(api.S.clips.length,1); assert.equal(api.S.sources[0],source);
  api.redo(); assert.equal(api.S.clips.length,0);
});

test('removing a source can be undone without cloning its video element', () => {
  const {api} = editor(); const {source} = seed(api); api.commitHistory();
  api.S.sources = []; api.S.clips = []; api.S.selected = null; api.commitHistory();
  api.undo(); assert.equal(api.S.sources[0],source); assert.equal(api.S.sources[0].url,'blob:test');
});

test('new edit after undo discards redo and history has a bounded size', () => {
  const {api} = editor(); const {clip} = seed(api); api.commitHistory();
  clip.scale = 2; api.commitHistory(); api.undo();
  api.S.clips[0].volume = .5; api.commitHistory();
  const index = api.history.index; api.redo(); assert.equal(api.history.index,index);
  for (let n=0;n<80;n++) { api.S.clips[0].ox = n/100; api.commitHistory(); }
  assert.equal(api.history.entries.length,60);
});

test('duplicating a clip preserves its edits and gives it a unique ID', () => {
  const {api} = editor(); const {clip} = seed(api); clip.scale = .7;
  api.duplicateSelected(); assert.equal(api.S.clips.length,2);
  assert.equal(api.S.clips[1].scale,.7); assert.notEqual(api.S.clips[1].id,clip.id);
});

test('output uses the first source aspect ratio with even dimensions', () => {
  const {api} = editor(); const {source} = seed(api);
  source.width=1080; source.height=1920; api.settings.size='1280';
  const {w,h} = api.outputSize(); assert.equal(w%2,0); assert.equal(h%2,0);
  assert.ok(Math.abs(w/h - 9/16) < .003); assert.ok(h<=1280);
});

test('connected bridge exports MP4 and syncs media even when imported before connection', () => {
  const {api,elements} = editor(); const {source} = seed(api);
  api.bridge.base='http://127.0.0.1:60001'; api.settings.format='webm';
  api.updateOutputNote(); assert.equal(elements.get('setFormat').disabled,true);
  source.bridgeId='remote-id'; api.updateOutputNote();
  assert.equal(elements.get('setFormat').disabled,true); assert.equal(elements.get('setFormat').value,'mp4');
  assert.equal(api.settings.format,'webm');
  api.bridge.base='';api.updateOutputNote();assert.equal(elements.get('setFormat').disabled,false);
});

test('source canvas ignores detached video audio and scales without ratio rounding',()=>{
  const {api}=editor(),{source,clip}=seed(api);source.kind='video';clip.audioOnly=true;
  const image={id:'large',kind:'image',duration:86400,width:4000,height:2000};api.S.sources.push(image);api.appendClip(image,0,3);
  api.settings.size='source';assert.deepEqual({...api.outputSize()},{w:4000,h:2000});
  image.width=3840;image.height=2160;api.settings.size='1280';assert.deepEqual({...api.outputSize()},{w:1280,h:720});
});

test('preview dragging respects locks on both media and text, including locks acquired during drag',()=>{
  const moves=[];const {api,elements}=editor({browser:{addEventListener(type,fn){if(type==='pointermove')moves.push(fn);}}}),{clip}=seed(api);
  const pointer=(x,y)=>({button:0,clientX:x,clientY:y,preventDefault(){}}),stage=elements.get('stage');
  api.setSelection([{type:'clip',id:clip.id}]);api.S.tracks[0].locked=true;
  stage.listeners.pointerdown[0](pointer(0,0));assert.equal(moves.length,0);assert.equal(clip.ox,0);
  api.S.tracks[0].locked=false;stage.listeners.pointerdown[0](pointer(0,0));api.S.tracks[0].locked=true;
  moves.at(-1)(pointer(90,44));assert.equal(clip.ox,0);assert.equal(clip.oy,0);
  api.addTrack('text');const track=api.S.tracks.at(-1),text={id:'locked-text',trackId:track.id,x:.5,y:.5};api.S.texts.push(text);api.setSelection([{type:'text',id:text.id}]);track.locked=true;
  stage.listeners.pointerdown[0](pointer(0,0));assert.equal(text.x,.5);assert.equal(text.y,.5);
  track.locked=false;api.S.busy=true;const count=moves.length;stage.listeners.pointerdown[0](pointer(90,44));assert.equal(moves.length,count);
});

function imageSequence(api){
  const image={id:'pictures',name:'pictures.png',size:4096,kind:'image',duration:86400,width:4000,height:2000};api.S.sources.push(image);
  const clips=[];
  for(const length of [3,5,6,3]){const clip=api.appendClip(image,0,length,'v1');if(clips.length)api.insertTransition('fade',clips.at(-1),clip,.5);clips.push(clip);}
  return clips;
}

function duckingProject(api){
  const voice={id:'voice-source',kind:'audio',name:'voice.wav',size:100,duration:10,hasAudio:true,waveform:{duration:10,peaks:[0,0,1,1,0,0,0,1,1,0]}};
  const music={id:'music-source',kind:'audio',name:'music.wav',size:200,duration:20,hasAudio:true};api.S.sources.push(voice,music);api.addTrack('audio');const speech=api.appendClip(voice,0,10,'a1');api.addTrack('audio');const bgm=api.appendClip(music,0,10,'a2');
  return {voice,music,speech,bgm,options:{voiceTrackIds:['a1'],level:.2,attack:.1,release:.4,hold:.2,threshold:.02,useWaveform:true}};
}
test('browser and native ducking configuration and envelopes use the same rules',()=>{
  const {api}=editor();
  for(const value of [{voiceTrackIds:['v1']},{voiceTrackIds:['a1','a2'],level:0,hold:0,attack:3,release:5,useWaveform:false}]){
    const config=api.normalizeDuckingConfig(value);assert.deepEqual(JSON.parse(JSON.stringify(config)),nativeDucking(value));const intervals=[[0,.2],[.5,1],[3,4],[3.5,4.5]];
    assert.deepEqual(JSON.parse(JSON.stringify(api.buildDuckingEnvelope(intervals,config))),nativeEnvelope(intervals,nativeDucking(value)));
  }
});
test('ducking follows real waveform pauses and composes with original gain, fades and automation',()=>{
  const {api}=editor(),{bgm,options}=duckingProject(api);bgm.volume=.5;bgm.fadeIn=1;bgm.keyframes={volume:[{time:0,value:.5},{time:10,value:1}]};const original=JSON.stringify(bgm);
  const plan=api.applyAudioDucking('a2',options);assert.equal(plan.intervals.length,2);assert.equal(api.trackDuckingGain('a2',1),1);assert.equal(api.trackDuckingGain('a2',3),.2);assert.equal(api.trackDuckingGain('a2',6),1);
  assert.ok(Math.abs(api.clipVolume(bgm,3,10)-.65*.2)<1e-9);assert.equal(JSON.stringify(bgm),original);
  assert.equal(api.clipVolume(bgm,.5,10),api.clipBaseVolume(bgm,.5,10));api.removeAudioDucking('a2');assert.equal(api.clipVolume(bgm,3,10),.65);
});
test('ducking updates after moving, trimming, muting, disabling and deleting voice tracks',()=>{
  const {api}=editor(),{speech,options}=duckingProject(api);api.applyAudioDucking('a2',options);assert.equal(api.trackDuckingGain('a2',3),.2);
  speech.start=10;api.commitHistory();assert.equal(api.trackDuckingGain('a2',3),1);assert.equal(api.trackDuckingGain('a2',13),.2);
  speech.in=4;speech.out=10;api.invalidateDucking();assert.equal(api.trackDuckingGain('a2',10.5),1);assert.equal(api.trackDuckingGain('a2',13.5),.2);
  for(const [object,key]of [[speech,'muted'],[api.S.tracks.find(t=>t.id==='a1'),'hidden'],[api.S.tracks.find(t=>t.id==='a1'),'muted']]){object[key]=true;api.invalidateDucking();assert.equal(api.trackDuckingGain('a2',13.5),1);object[key]=false;}
  api.S.tracks=api.S.tracks.filter(t=>t.id!=='a1');api.S.clips=api.S.clips.filter(c=>c.trackId!=='a1');api.pruneDuckingConfigs();assert.equal(api.S.tracks.find(t=>t.id==='a2').ducking,undefined);
});
test('ducking fallback is explicit, threshold detects silence, and locked music cannot be changed',()=>{
  const {api}=editor(),{voice,options}=duckingProject(api);voice.waveform.peaks.fill(0);assert.equal(api.planAudioDucking('a2',options).intervals.length,0);
  delete voice.waveform;const plan=api.planAudioDucking('a2',options);assert.equal(plan.fallback,1);assert.equal(plan.intervals.length,1);
  const track=api.S.tracks.find(t=>t.id==='a2');track.locked=true;assert.throws(()=>api.applyAudioDucking('a2',options),/解锁/);assert.equal(track.ducking,undefined);track.locked=false;
  assert.throws(()=>api.applyAudioDucking('a2',{...options,voiceTrackIds:['a2']}),/不能与配乐轨道相同/);assert.throws(()=>api.normalizeDuckingConfig({...options,level:2}),/参数无效/);
});
test('ducking is undoable, round-trips through projects, and export envelopes retain source-relative trim offsets',async()=>{
  const {api}=editor(),{bgm,options}=duckingProject(api);api.commitHistory();api.applyAudioDucking('a2',options);const saved=api.buildProject();assert.equal(saved.tracks.find(t=>t.id==='a2').ducking.level,.2);
  api.undo();assert.equal(api.S.tracks.find(t=>t.id==='a2').ducking,undefined);api.redo();assert.equal(api.S.tracks.find(t=>t.id==='a2').ducking.level,.2);
  const current=api.S.clips.find(c=>c.id===bgm.id);current.start=1;current.in=5;current.out=12;api.invalidateDucking();const points=api.exportDucking(current);assert.equal(points[0].time,5);assert.equal(points.at(-1).time,12);assert.equal(api.duckingGain(points,7),.2);
  api.validateProject(saved);await api.prepareProject(saved);await api.applyProject();assert.equal(api.S.tracks.find(t=>t.id==='a2').ducking.voiceTrackIds[0],'a1');assert.equal(api.trackDuckingGain('a2',3),.2);
  saved.tracks.find(t=>t.id==='a2').ducking.voiceTrackIds=['a99'];assert.throws(()=>api.validateProject(saved),/轨道引用无效/);
});
test('material counts include duplicates, hidden tracks and separated audio, and location is read-only',()=>{
  const {api}=editor(),{source,clip}=seed(api);source.kind='video';const copy=api.appendClip(source,2,5);copy.start=20;api.addTrack('audio');const audio={...structuredClone(clip),id:'detached',trackId:'a1',audioOnly:true,start:10};api.S.clips.push(audio);api.S.tracks.find(t=>t.id==='a1').hidden=true;api.S.tracks.find(t=>t.id==='a1').locked=true;
  const unused={id:'unused-count',name:'unused.png',kind:'image',size:10,duration:86400};api.S.sources.push(unused);
  assert.equal(api.sourceUsageCounts().get(source.id),3);assert.equal(api.sourceUsageCounts().get(unused.id),undefined);assert.deepEqual(Array.from(api.sourceReferences(source.id),c=>c.start),[0,10,20]);
  const before=JSON.stringify(api.S.clips);api.locateSourceReference(audio.id);assert.equal(api.S.activeTrack,'a1');assert.equal(api.S.selected.id,audio.id);assert.equal(api.S.time,10);assert.equal(api.S.tracks.find(t=>t.id==='a1').hidden,true);assert.equal(JSON.stringify(api.S.clips),before);
  api.setSelection([{type:'clip',id:copy.id}]);api.commitHistory();api.deleteSelected();assert.equal(api.sourceUsageCounts().get(source.id),2);api.undo();assert.equal(api.sourceUsageCounts().get(source.id),3);
});

test('property snapshots paste selected groups to multiple compatible clips without sharing objects or timing',()=>{
  const {api}=editor(),{source,clip}=seed(api);source.kind='video';Object.assign(clip,{scale:1.4,ox:.2,opacity:.6,fit:'cover',rotation:90,flipX:true,colorKey:{mode:'green',color:'#00ff00',similarity:.33,blend:.1}});
  clip.keyframes={scale:[{time:1,value:1},{time:9,value:2}]};api.setSelection([{type:'clip',id:clip.id}]);api.copyClipProperties();clip.colorKey.similarity=.8;
  const target=api.appendClip(source,3,7);target.keyframes={volume:[{time:3,value:.2},{time:7,value:1}]};
  api.addTrack('audio');const audio={id:'audio',kind:'audio',duration:20};api.S.sources.push(audio);const sound=api.appendClip(audio,0,3,'a1');
  api.addTrack('visual');const locked=api.appendClip(source,0,2,'v2');api.S.tracks.at(-1).locked=true;
  api.setSelection([{type:'clip',id:target.id},{type:'clip',id:sound.id},{type:'clip',id:locked.id}]);api.commitHistory();const at=target.start;
  const plan=api.pasteClipProperties({transform:true,opacity:true,colorkey:true,animation:true});assert.equal(plan.count,1);assert.equal(plan.skipped,2);
  const changed=api.S.clips.find(c=>c.id===target.id);assert.equal(changed.start,at);assert.equal(changed.in,3);assert.equal(changed.out,7);assert.equal(changed.fit,'cover');assert.equal(changed.rotation,90);assert.equal(changed.flipX,true);assert.equal(changed.colorKey.similarity,.33);
  assert.equal(api.animationValue(changed,'scale',3),1);assert.equal(api.animationValue(changed,'scale',7),1.5);assert.equal(changed.keyframes.volume[0].value,.2);assert.notEqual(changed.colorKey,clip.colorKey);
  api.undo();assert.equal(api.S.clips.find(c=>c.id===target.id).rotation,undefined);api.redo();assert.equal(api.S.clips.find(c=>c.id===target.id).rotation,90);
});
test('static property paste clears only selected automation and retains linked transition timing',()=>{
  const {api}=editor(),clips=imageSequence(api),original=JSON.stringify(clips[1].transitionIn);
  clips[0].scale=1.7;clips[0].opacity=.3;api.setSelection([{type:'clip',id:clips[0].id}]);api.copyClipProperties();
  clips[1].keyframes={scale:[{time:0,value:2}],opacity:[{time:0,value:.8}]};api.setSelection([{type:'clip',id:clips[1].id}]);
  api.pasteClipProperties({transform:true,audio:true});const next=api.S.clips[1];assert.equal(next.scale,1.7);assert.equal(next.keyframes.scale,undefined);assert.ok(next.keyframes.opacity);assert.equal(JSON.stringify(next.transitionIn),original);assert.equal(next.start,2.5);
});
test('audio property paste clamps fades on short clips and skips locked targets',()=>{
  const {api}=editor(),{source,clip}=seed(api);source.kind='video';Object.assign(clip,{volume:.42,muted:true,fadeIn:2,fadeOut:3});api.setSelection([{type:'clip',id:clip.id}]);api.copyClipProperties();
  const next=api.appendClip(source,0,.5);api.setSelection([{type:'clip',id:next.id}]);api.pasteClipProperties({audio:true});const changed=api.S.clips.at(-1);
  assert.equal(changed.volume,.42);assert.equal(changed.muted,true);assert.equal(changed.fadeIn,.5);assert.equal(changed.fadeOut,.5);
  api.S.tracks[0].locked=true;assert.throws(()=>api.planPropertyPaste({audio:true}),/没有可粘贴/);
});
test('all inspector ranges have numeric fields and resets, preserve unfinished input and clamp edits',()=>{
  const {api,elements}=editor(),{clip}=seed(api);api.setSelection([{type:'clip',id:clip.id}]);
  for(const [id]of api.NUMERIC_FIELDS){assert.ok(ids.includes(id+'Number'),id);assert.ok(ids.includes(id+'Reset'),id);}
  api.setNumericValue('cpVol',63.5);assert.equal(clip.volume,.635);assert.equal(elements.get('cpVolNumber').value,63.5);
  api.setNumericValue('cpFadeIn',2.3);assert.equal(clip.fadeIn,2.3);assert.equal(api.setNumericValue('cpVol',''),false);assert.equal(clip.volume,.635);
  api.setNumericValue('cpRotation',500);assert.equal(clip.rotation,180);
  api.setClipColorKey('black');api.setNumericValue('cpKeySimilarity',33.3);assert.ok(Math.abs(clip.colorKey.similarity-.333)<1e-9);api.resetNumericValue('cpKeySimilarity');assert.equal(clip.colorKey.similarity,.1);
  clip.keyframes={volume:[{time:1,value:.2},{time:9,value:.8}]};api.S.time=4;api.resetNumericValue('cpVol');assert.equal(clip.volume,1);assert.equal(clip.keyframes.volume,undefined);
  api.S.tracks[0].locked=true;assert.equal(api.setNumericValue('cpRotation',0),false);assert.equal(clip.rotation,180);
  api.addTrack('text');const text={id:'number-text',trackId:api.S.activeTrack,start:0,end:3,size:6,bg:false,bgAlpha:0,stroke:false,strokeWidth:0};api.S.texts.push(text);api.setSelection([{type:'text',id:text.id}]);
  api.setNumericValue('txSize',9.5);api.setNumericValue('txSpacing',-1.5);api.setNumericValue('txStrokeWidth',4.5);api.setNumericValue('txBgAlpha',75);assert.equal(text.size,9.5);assert.equal(text.spacing,-1.5);assert.equal(text.stroke,true);assert.equal(text.bg,true);
});
test('in-place replacement preserves the clip identity, position, transforms and transitions as one undo step',()=>{
  const {api}=editor(),clips=imageSequence(api),clip=clips[1];Object.assign(clip,{fit:'cover',rotation:90,flipY:true,scale:1.2});
  const source={id:'replacement',kind:'image',name:'new.png',size:100,duration:86400,width:800,height:600};const before=JSON.stringify(api.S.clips);api.commitHistory();
  const next=api.applyClipReplacement(clip.id,source);assert.equal(next.id,clip.id);assert.equal(next.start,clip.start);assert.equal(next.trackId,clip.trackId);assert.equal(next.out-next.in,5);assert.equal(next.rotation,90);assert.equal(next.scale,1.2);assert.equal(next.transitionIn.fromId,clip.transitionIn.fromId);assert.equal(api.S.sources.length,2);
  api.undo();assert.equal(JSON.stringify(api.S.clips),before);assert.equal(api.S.sources.length,1);api.redo();assert.equal(api.S.clips[1].sourceId,source.id);
});
test('short replacement requires an explicit timing choice, remaps automation, and leaves successors in place',()=>{
  const {api}=editor(),{clip,source}=seed(api);source.kind='video';clip.in=4;clip.out=9;clip.keyframes={scale:[{time:3,value:1},{time:5,value:2},{time:10,value:1}]};
  const next=api.appendClip(source,0,1),replacement={id:'short',kind:'video',name:'short.mp4',duration:6,size:100,el:{pause(){}}};
  assert.throws(()=>api.planClipReplacement(clip,replacement,'preserve'),/时长不足/);const original=JSON.stringify(api.S.clips);
  assert.throws(()=>api.applyClipReplacement(clip.id,{...replacement,duration:2},'fromStart'),/时长不足/);assert.equal(JSON.stringify(api.S.clips),original);
  const changed=api.applyClipReplacement(clip.id,replacement,'fromStart');assert.equal(changed.in,0);assert.equal(changed.out,5);assert.equal(api.animationValue(changed,'scale',0),1.5);assert.equal(api.animationValue(changed,'scale',1),2);
  const shortened=api.applyClipReplacement(clip.id,{...replacement,id:'shortest',duration:2},'shorten');assert.equal(shortened.out,2);assert.equal(api.S.clips.at(-1).start,next.start);assert.equal(shortened.start,clip.start);
  assert.throws(()=>api.planClipReplacement(shortened,{kind:'audio',duration:20}),/不兼容/);api.S.tracks[0].locked=true;assert.throws(()=>api.planClipReplacement(shortened,replacement),/解锁/);
});
test('loading or cancelling a replacement never changes the project or leaks an unused file',async()=>{
  const {api,revoked}=editor(),{source,clip}=seed(api);source.kind='video';api.setSelection([{type:'clip',id:clip.id}]);api.openReplacement();const before=JSON.stringify(api.S.clips),count=api.S.sources.length;
  await api.loadReplacementFile(mediaFile({name:'new.mp4'}));const replacement=api.replacementState.pending.source;assert.ok(replacement);assert.equal(JSON.stringify(api.S.clips),before);assert.equal(api.S.sources.length,count);
  api.closeReplacement();assert.ok(revoked.includes(replacement.url));assert.equal(api.replacementState.pending,null);
});
test('image motion presets use local clip times, support multiselect, and preserve unrelated automation',async()=>{
  const {api}=editor(),clips=imageSequence(api);clips[0].in=2;clips[0].out=5;clips[0].rotation=90;clips[0].keyframes={opacity:[{time:2,value:.5}]};
  api.setSelection(clips.map(c=>({type:'clip',id:c.id})));api.commitHistory();api.applyImageMotion('zoomIn');assert.equal(clips[0].fit,'cover');assert.equal(clips[0].keyframes.scale[0].time,2);assert.equal(clips[0].keyframes.scale.at(-1).time,5);assert.equal(clips[0].rotation,90);assert.ok(clips[0].keyframes.opacity);
  api.undo();assert.equal(api.S.clips[0].keyframes.scale,undefined);api.redo();api.applyImageMotion('panRight');assert.ok(api.S.clips.every(c=>c.keyframes.ox[0].value<0&&c.keyframes.ox.at(-1).value>0));
  const project=api.buildProject();api.validateProject(project);await api.prepareProject(project);await api.applyProject();assert.equal(api.S.clips[0].rotation,90);assert.equal(api.S.clips[0].fit,'cover');assert.ok(api.S.clips[0].keyframes.ox);
  api.setSelection([{type:'clip',id:api.S.clips[0].id}]);api.applyImageMotion('none');assert.equal(api.S.clips[0].keyframes.scale,undefined);assert.ok(api.S.clips[0].keyframes.opacity);
  const bad=api.buildProject();bad.clips[0].rotation='90;movie=private';assert.throws(()=>api.validateProject(bad),/旋转/);
});
test('batch image durations filter old lengths, ripple successors, retain transitions and undo as one edit',()=>{
  const {api}=editor(),clips=imageSequence(api),original=JSON.stringify(api.S.clips);api.commitHistory();
  const plan=api.applyImageDurations({scope:'all',from:3,to:4});assert.equal(plan.count,2);assert.equal(plan.delta,2);
  const [a,b,c,d]=api.S.clips;assert.equal(a.out,4);assert.equal(b.start,3.5);assert.equal(c.start,8);assert.equal(d.start,13.5);
  assert.equal(d.transitionIn.fromId,c.id);assert.equal(d.transitionIn.duration,.5);
  api.reconcileLinkedTransitions();assert.ok(api.S.clips.slice(1).every(c=>c.transitionIn));
  api.undo();assert.equal(JSON.stringify(api.S.clips),original);api.redo();assert.equal(api.S.clips[0].out,4);
  api.applyImageDurations({scope:'all',from:5,to:9});api.applyImageDurations({scope:'all',from:6,to:9});
  assert.deepEqual(Array.from(api.S.clips,c=>c.out-c.in),[4,9,9,4]);assert.equal(api.S.clips.at(-1).start,20.5);
  assert.equal(api.validateProject(api.buildProject()).clips.length,4);
});
test('batch shrinking clamps linked transitions and keeps their visual and audio edges joined',()=>{
  const {api}=editor();imageSequence(api);
  api.applyImageDurations({scope:'all',to:.4});api.reconcileLinkedTransitions();
  for(let n=1;n<api.S.clips.length;n++){
    const previous=api.S.clips[n-1],clip=api.S.clips[n];assert.ok(clip.transitionIn);assert.equal(clip.transitionIn.duration,.2);
    assert.ok(Math.abs(previous.start+previous.out-previous.in-clip.start-.2)<1e-9);assert.equal(previous.fadeOut,.2);assert.equal(clip.fadeIn,.2);
  }
  assert.ok(Math.abs(api.S.clips.at(-1).start-.6)<1e-9);
});
test('batch selected images ripple only their own track and preserve intentional gaps and videos',()=>{
  const {api}=editor(),clips=imageSequence(api);api.addTrack('visual');const upper=api.appendClip(api.S.sources[0],0,3,'v2');
  const video={id:'v',kind:'video',duration:20};api.S.sources.push(video);const tail=api.appendClip(video,0,2,'v1');tail.start+=2;
  api.setSelection([{type:'clip',id:clips[1].id}]);api.applyImageDurations({scope:'selected',to:9});
  assert.equal(api.S.clips.find(c=>c.id===upper.id).out,3);assert.equal(api.S.clips.find(c=>c.id===tail.id).start,tail.start+4);
  assert.equal(api.S.clips.find(c=>c.id===clips[0].id).out,3);assert.equal(api.S.clips.find(c=>c.id===clips[1].id).out,9);
});
test('batch music extension validates source length, locks and groups before any mutation',()=>{
  const {api}=editor(),clips=imageSequence(api);api.addTrack('audio');const source={id:'bgm',kind:'audio',duration:100};api.S.sources.push(source);
  const end=api.totalDuration(),music=api.appendClip(source,2,2+end,'a1');api.S.activeTrack='v1';
  const before=JSON.stringify(api.S.clips);source.duration=music.out;
  assert.throws(()=>api.applyImageDurations({scope:'all',from:3,to:4,extendMusic:true}),/长度不足/);assert.equal(JSON.stringify(api.S.clips),before);
  source.duration=100;api.S.tracks.find(t=>t.id==='a1').locked=true;
  assert.throws(()=>api.applyImageDurations({scope:'all',from:3,to:4,extendMusic:true}),/配乐已锁定/);assert.equal(JSON.stringify(api.S.clips),before);
  api.S.tracks.find(t=>t.id==='a1').locked=false;const plan=api.applyImageDurations({scope:'all',from:3,to:4,extendMusic:true});assert.equal(plan.musicCount,1);assert.equal(api.S.clips.find(c=>c.id===music.id).out,music.out+2);
  api.S.clips[0].groupId='cross';api.S.texts.push({id:'caption',trackId:'t1',start:0,end:3,groupId:'cross'});
  const grouped=JSON.stringify(api.S.clips);assert.throws(()=>api.applyImageDurations({scope:'all',from:4,to:5}),/跨轨分组/);assert.equal(JSON.stringify(api.S.clips),grouped);
  api.S.tracks[0].locked=true;assert.throws(()=>api.applyImageDurations({scope:'all',from:4,to:5}),/解锁/);
});

test('bridge source sync excludes disabled tracks and refreshes IDs after a process restart',async()=>{
  const uploads=[];
  class Upload {constructor(){this.upload={};}open(method,url){uploads.push(url);}send(){this.status=200;this.response={ok:true,id:'new-'+uploads.length};queueMicrotask(()=>this.onload());}}
  const {api}=editor({overrides:{XMLHttpRequest:Upload}}),{source}=seed(api);source.file={name:'video.mp4'};
  api.bridge.base='http://127.0.0.1:60001';api.bridge.info={sessionId:'one'};
  api.addTrack('visual');const hidden={id:'hidden',kind:'video',duration:10};api.S.sources.push(hidden);api.appendClip(hidden,0,2,'v2');api.S.tracks.at(-1).hidden=true;
  await api.syncBridgeSources();assert.equal(uploads.length,1);assert.equal(source.bridgeSession,'one');assert.equal(hidden.bridgeId,undefined);
  await api.syncBridgeSources();assert.equal(uploads.length,1);
  api.bridge.info={sessionId:'two'};await api.syncBridgeSources();assert.equal(uploads.length,2);assert.equal(source.bridgeId,'new-2');
  source.file=null;api.bridge.info={sessionId:'three'};await assert.rejects(api.syncBridgeSources(),/重新关联原文件/);
});

test('healthy export jobs keep polling beyond 3000 responses and retry transient network failures',async()=>{
  let calls=0;const storage=new Map();
  const {api}=editor({overrides:{setTimeout(fn){queueMicrotask(fn);return 1;},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},fetch:async url=>{
    if(!url.includes('/job/'))return {ok:true,json:async()=>({ok:true})};calls++;
    if(calls===2)throw Error('transient');
    return {json:async()=>({ok:true,job:{id:'abcd',status:calls>3002?'done':'running',progress:.5}})};
  }}});
  const reference={id:'abcd',base:'http://127.0.0.1:60001'};api.saveExportJob(reference);
  const job=await api.watchBridgeJob(reference);assert.equal(job.status,'done');assert.equal(calls,3003);assert.equal(api.savedExportJob().id,'abcd');
});
test('export connection loss retains the task for recovery, while cancellation clears it',async()=>{
  let cancel=false;const storage=new Map();const {api}=editor({overrides:{setTimeout(fn){queueMicrotask(fn);return 1;},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},fetch:async url=>{
    if(!url.includes('/job/'))return {ok:true,json:async()=>({ok:true})};
    if(!cancel)throw Error('offline');return {json:async()=>({ok:true,job:{id:'abcd',status:'cancelled',error:'已取消导出'}})};
  }}}),reference={id:'abcd',base:'http://127.0.0.1:60001'};
  api.saveExportJob(reference);await assert.rejects(api.watchBridgeJob(reference),/恢复上次导出/);assert.ok(api.savedExportJob());
  cancel=true;api.S.cancel=true;await assert.rejects(api.watchBridgeJob(reference),/已取消/);assert.equal(api.savedExportJob(),null);
});

for (const nextIn of [90,10]) test(`play from the current cursor when adjacent clips share media (next in ${nextIn}s)`, async () => {
  const {api,frames,clock} = editor();
  const media = playbackMedia(81);
  const source = {id:'shared',duration:200,el:media};
  api.S.sources.push(source);
  api.appendClip(source,10,90);
  api.appendClip(source,nextIn,nextIn+40);
  api.S.time=71;
  const playback=api.togglePlay();
  try {
    await untilFrame(frames);
    assert.equal(api.S.time,71,'the timeline cursor must not jump when Play is pressed');
    assert.equal(media.currentTime,81,'preparing the next clip must not seek the active video');
    assert.deepEqual(media.playStarts,[81]);
  } finally { await pausePlayback(api,frames,playback); }
});

test('pause and resume keep the current position inside a split clip', async () => {
  const {api,frames,clock} = editor();
  const media=playbackMedia(81),source={id:'shared',duration:200,el:media};
  api.S.sources.push(source); api.appendClip(source,10,90); api.appendClip(source,90,200);
  api.S.time=71;
  let playback=api.togglePlay();
  await untilFrame(frames);
  media.advance(82); clock.time+=1000; frames.shift()();
  assert.equal(api.S.time,72);
  await pausePlayback(api,frames,playback);
  playback=api.togglePlay();
  try {
    await untilFrame(frames);
    assert.equal(api.S.time,72);
    assert.equal(media.currentTime,82);
  } finally { await pausePlayback(api,frames,playback); }
});

test('image/audio/video detection accepts common extensions without MIME hints', () => {
  const {api}=editor();
  for(const name of ['logo.PNG','photo.jpg','photo.webp'])assert.equal(api.mediaKind({name}),'image');
  for(const name of ['voice.wav','music.mp3','music.flac','voice.m4a'])assert.equal(api.mediaKind({name}),'audio');
  assert.equal(api.mediaKind({name:'movie.MKV'}),'video');assert.equal(api.mediaKind({name:'notes.txt'}),'');
});

test('parallel tracks use independent start times and total duration is their maximum', () => {
  const {api}=editor({tracks:['visual']});const {source,clip}=seed(api);
  const audio={id:'audio',kind:'audio',duration:20};api.S.sources.push(audio);
  const music=api.appendClip(audio,0,20);assert.equal(music.trackId,'a1');assert.equal(music.start,0);
  api.moveClipTo(clip,5,'v2');assert.equal(api.totalDuration(),20);
  assert.equal(api.activeRows(6).length,2);assert.equal(api.activeRows(19).length,1);
  assert.equal(api.moveClipTo(music,0,'v1'),false);
});

test('image duration can be extended, split, and placed over the primary video', () => {
  const {api}=editor({tracks:['visual']});seed(api);const image={id:'image',kind:'image',duration:86400,width:500,height:500};api.S.sources.push(image);
  const overlay=api.appendClip(image,0,5,'v2');overlay.out=12;api.moveClipTo(overlay,2,'v2');
  api.reorderTrack('v2','v1');
  assert.equal(api.totalDuration(),14);assert.equal(api.visualRows(3).at(-1).clip,overlay);
  api.S.time=6;api.splitAtPlayhead();
  const right=api.S.clips.find(c=>c.id===api.S.selected.id);
  assert.equal(right.start,6);assert.equal(right.trackId,'v2');assert.equal(right.in,4);assert.equal(api.totalDuration(),14);
});

test('deleting a clip preserves the timing of clips on other tracks', () => {
  const {api}=editor();const {clip}=seed(api);const source={id:'audio',kind:'audio',duration:20};api.S.sources.push(source);
  const audio=api.appendClip(source,0,5);api.moveClipTo(audio,10,'a1');api.S.selected={type:'clip',id:clip.id};
  api.deleteSelected();assert.equal(audio.start,10);assert.equal(api.totalDuration(),15);
});

test('track creation, mute and layer movement are undoable', () => {
  const {api}=editor({tracks:['visual', 'audio']});const {clip}=seed(api);api.commitHistory();
  api.addTrack('audio');assert.equal(api.S.tracks.filter(t=>t.kind==='audio').length,2);
  api.undo();assert.equal(api.S.tracks.filter(t=>t.kind==='audio').length,1);api.redo();
  api.moveClipTo(api.S.clips[0],4,'v2');api.S.tracks.find(t=>t.id==='v2').muted=true;api.commitHistory();
  api.undo();assert.equal(api.S.clips[0].start,0);assert.equal(api.S.clips[0].trackId,'v1');
});

test('tracks can grow dynamically from one visual track without reusing IDs', () => {
  const {api}=editor();
  for(let n=0;n<8;n++)api.addTrack('visual');
  for(let n=0;n<5;n++)api.addTrack('audio');
  for(let n=0;n<3;n++)api.addTrack('text');
  assert.equal(api.S.tracks.length,17);
  assert.equal(new Set(api.S.tracks.map(t=>t.id)).size,17);
  api.undo();assert.equal(api.S.tracks.length,16);api.redo();assert.equal(api.S.tracks.length,17);
});

test('overlapping copies of a file receive independent media decoders', () => {
  const {api}=editor({tracks:['visual']});
  const original={cloneNode(){return {...playbackMedia(0),load(){},remove(){}};}};
  const source={id:'shared',kind:'video',duration:20,el:original};api.S.sources.push(source);
  const first=api.appendClip(source,0,5,'v1'),second=api.appendClip(source,10,15,'v2');
  const a=api.mediaForClip(first),b=api.mediaForClip(second);
  assert.notEqual(a.el,b.el);a.el.currentTime=2;b.el.currentTime=12;assert.equal(a.el.currentTime,2);
});

test('track visibility and audio fade envelopes affect the timed composition', () => {
  const {api}=editor();const {clip}=seed(api);clip.volume=.8;clip.fadeIn=2;clip.fadeOut=2;
  assert.equal(api.clipVolume(clip,1,8),.4);assert.equal(api.clipVolume(clip,7,8),.4);
  api.S.tracks.find(t=>t.id==='v1').muted=true;assert.equal(api.clipVolume(clip,4,8),0);
  api.S.tracks.find(t=>t.id==='v1').hidden=true;assert.equal(api.activeRows(1).length,0);
});

test('SRT supports BOM, CRLF, multiline captions and millisecond round trips',()=>{
  const {api}=editor();const source='\uFEFF1\r\n00:00:01,125 --> 00:00:03,750\r\n第一行\r\n第二行\r\n\r\n2\r\n00:01:00,000 --> 00:01:02,100\r\nHello world';
  const cues=api.parseSrt(source);assert.equal(cues.length,2);assert.equal(cues[0].start,1.125);assert.equal(cues[0].text,'第一行\n第二行');
  assert.equal(JSON.stringify(api.parseSrt(api.serializeSrt(cues))),JSON.stringify(cues));
  assert.throws(()=>api.parseSrt('1\n00:00:04,000 --> 00:00:03,000\nbad'),/无效区间/);
});

test('AI subtitle drafts do not alter the timeline until applied, and apply is undoable',()=>{
  const {api,elements}=editor();api.setSpeechDraft([{start:.1,end:1.2,text:'测试字幕'}],{offset:5});
  assert.equal(api.S.texts.length,0);assert.equal(api.S.tracks.length,1);
  api.applySpeechCaptions();assert.equal(api.S.texts.length,1);assert.equal(api.S.texts[0].start,5.1);assert.equal(api.S.texts[0].end,6.2);assert.equal(api.S.tracks.length,2);
  api.undo();assert.equal(api.S.texts.length,0);assert.equal(api.S.tracks.length,1);api.redo();assert.equal(api.S.texts.length,1);
});

test('ASR captions map to a moved clip while preserving the analyzed trim range',()=>{
  const {api}=editor();const {clip}=seed(api);
  api.setSpeechDraft([{start:1,end:2,text:'片段内字幕'}],{offset:clip.start,context:{clipId:clip.id,sourceId:clip.sourceId,in:clip.in,out:clip.out,start:clip.start}});
  clip.start=12;assert.equal(api.validateSpeechDraft()[0].start,13);
  clip.in+=1;api.applySpeechCaptions();assert.equal(api.S.texts.length,0,'stale ASR trims must not create misaligned captions');
});

test('fancy ASR captions share style and position while each cue keeps its own text and timestamp',()=>{
  const {api,elements}=editor();seed(api);elements.get('speechSubtitleStyle').value='neon-blue';api.setSpeechDraft([{start:0,end:1,text:'第一句话'},{start:1.5,end:2.5,text:'第二句话'}]);api.applySpeechCaptions();
  const [first,second]=api.S.texts,track=api.S.tracks.find(t=>t.id===first.trackId);assert.equal(track.captionSync,true);assert.equal(first.presetId,'neon-blue');assert.equal(first.x,.5);assert.equal(first.size,4.3);
  api.setSelection([{type:'text',id:first.id}]);api.rememberCaptionSelection();const texts=api.S.texts.map(t=>[t.content,t.start,t.end]);api.commitHistory();first.y=.7;first.size=5.5;first.color='#ff9900';api.syncCaptionStyles();api.commitHistory();
  assert.equal(second.y,.7);assert.equal(second.size,5.5);assert.equal(second.color,'#ff9900');assert.deepEqual(api.S.texts.map(t=>[t.content,t.start,t.end]),texts);
  api.undo();assert.equal(api.S.texts[1].y,.86);api.redo();assert.equal(api.S.texts[1].y,.7);
  api.setSelection([{type:'text',id:api.S.texts[0].id}]);api.rememberCaptionSelection();api.setCaptionSync(false);api.S.texts[0].size=8;api.syncCaptionStyles();assert.equal(api.S.texts[1].size,5.5);api.setCaptionSync(true);assert.equal(api.S.texts[1].size,8);
});
test('caption centering preserves custom height, skips ordinary titles and survives save/load',async()=>{
  const {api}=editor();seed(api);api.setSpeechDraft([{start:0,end:1,text:'一句'},{start:2,end:3,text:'另一句'}]);api.applySpeechCaptions();
  const track=api.S.texts[0].trackId;api.S.texts.push({id:'manual-title',trackId:track,content:'标题',start:0,end:3,x:.2,y:.3,size:10});api.setSelection([{type:'text',id:api.S.texts[0].id}]);api.rememberCaptionSelection();api.S.texts[0].x=.2;api.S.texts[0].y=.64;api.centerSelectedText();assert.equal(api.S.texts[1].x,.5);assert.equal(api.S.texts[1].y,.64);assert.equal(api.S.texts[2].x,.2);
  const project=api.buildProject();await api.prepareProject(project);await api.applyProject();assert.equal(api.S.tracks.find(t=>t.id===track).captionSync,true);assert.equal(api.S.texts[1].y,.64);
  api.setSelection([{type:'text',id:api.S.texts[0].id}]);api.rememberCaptionSelection();api.S.tracks.find(t=>t.id===track).locked=true;api.S.texts[0].color='#000000';api.syncCaptionStyles();assert.notEqual(api.S.texts[1].color,'#000000');
});
test('AI settings including the key persist only in browser storage and restore into a fresh bridge',async()=>{
  const storage=new Map(),calls=[];let remote={hasKey:false};
  const override={localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},fetch:async(url,options)=>{
    if(!String(url).includes('/speech/'))return {ok:true,json:async()=>({ok:true})};
    if(options?.body){const body=JSON.parse(options.body);calls.push(body);remote={...remote,...body,hasKey:body.clearKey?false:Boolean(body.apiKey||remote.hasKey)};delete remote.apiKey;}
    return {ok:true,json:async()=>({ok:true,config:remote})};
  }};
  const {api,elements}=editor({overrides:override});api.bridge.base='http://127.0.0.1:60001';
  for(const field of ['ttsUrl','asrUrl','chatUrl'])elements.get('speech-'+field).value='https://speech.example/'+field;
  for(const field of ['ttsModel','asrModel','chatModel'])elements.get('speech-'+field).value='example-'+field;
  elements.get('speechApiKey').value='browser-fixture-key';await api.saveSpeechConfig();assert.equal(api.readLocalSpeechConfig().apiKey,'browser-fixture-key');assert.equal(elements.get('speechApiKey').value,'');
  assert.ok(!JSON.stringify(api.buildProject()).includes('browser-fixture-key'));remote={hasKey:false};const fresh=editor({overrides:override});fresh.api.bridge.base=api.bridge.base;await fresh.api.openSpeech();assert.equal(remote.hasKey,true);assert.equal(calls.at(-1).apiKey,'browser-fixture-key');
  await fresh.api.clearLocalSpeechKey();assert.equal(fresh.api.readLocalSpeechConfig().apiKey,'');assert.equal(remote.hasKey,false);assert.equal(fresh.api.readLocalSpeechConfig().asrModel,'example-asrModel');
});
test('browser AI storage failure leaves a usable page-scoped configuration',async()=>{
  let requests=0;const {api,elements}=editor({overrides:{localStorage:{getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}},fetch:async(url,options)=>{
    if(!String(url).includes('/speech/'))return {ok:true,json:async()=>({ok:true})};requests++;const body=JSON.parse(options.body);return {ok:true,json:async()=>({ok:true,config:{...body,hasKey:true,apiKey:undefined}})};
  }}});api.bridge.base='http://127.0.0.1:60001';for(const field of ['ttsUrl','asrUrl','chatUrl'])elements.get('speech-'+field).value='https://speech.example/'+field;for(const field of ['ttsModel','asrModel','chatModel'])elements.get('speech-'+field).value='model';elements.get('speechApiKey').value='temporary-fixture-key';await api.saveSpeechConfig();assert.equal(api.speechState.localConfig.apiKey,'temporary-fixture-key');assert.match(elements.get('speechFeedback').textContent,/存储不可用/);await api.syncLocalSpeechConfig();assert.equal(requests,2);
});

test('cross-clip transitions overlap only the selected clip and preserve other track timing',()=>{
  const {api}=editor(),{source,clip}=seed(api);source.kind='video';
  const next=api.appendClip(source,1,9,'v1');const audio={id:'audio',kind:'audio',duration:20};api.S.sources.push(audio);const music=api.appendClip(audio,0,10,'a1');music.start=5;
  const overlap=api.connectPreviousClip(next,'fade',.5);assert.equal(overlap,.5);assert.equal(next.start,7.5);assert.equal(clip.start,0);assert.equal(music.start,5);
  assert.equal(api.transitionState(next,.25,1280,720).alpha,.5);assert.equal(next.fadeIn,.5);assert.equal(clip.fadeOut,.5);
});

test('project JSON excludes keys and runtime media and restores edits as an undoable operation',async()=>{
  const {api}=editor(),{source,clip}=seed(api);source.kind='video';source.apiKey='secret-media';api.settings.apiKey='secret-setting';
  clip.transitionIn={type:'wipeleft',duration:.4};api.settings.aspect='portrait';api.commitHistory();
  const project=api.buildProject();assert.ok(!JSON.stringify(project).includes('secret'));assert.equal(project.sources[0].el,undefined);assert.equal(api.validateProject(project),project);
  clip.scale=2;api.settings.aspect='source';api.commitHistory();await api.prepareProject(project);await api.applyProject();
  assert.equal(api.S.clips[0].scale,1);assert.equal(api.S.clips[0].transitionIn.type,'wipeleft');assert.equal(api.settings.aspect,'portrait');api.undo();assert.equal(api.S.clips[0].scale,2);assert.equal(api.settings.aspect,'source');
});

function mediaFile(overrides={}){return {name:'original.mp4',size:4096,type:'video/mp4',lastModified:123,duration:12,...overrides};}
function sourceAction(elements,id,act){
  return elements.get('sources').listeners.click[0]({target:{closest(selector){return selector==='[data-act]'?{dataset:{act}}:selector==='.src'?{dataset:{id}}:null;}}});
}
test('importing video, images and audio only populates the library without changing timeline or selection',async()=>{
  const {api,elements}=editor(),{clip}=seed(api);api.S.time=3;api.setSelection([{type:'clip',id:clip.id}]);api.commitHistory();
  const before=JSON.stringify({tracks:api.S.tracks,clips:api.S.clips,selection:api.selectionEntries(),time:api.S.time});
  await api.importPickedFiles([mediaFile(),mediaFile({name:'music.mp3',type:'audio/mpeg'}),mediaFile({name:'cover.png',type:'image/png'})]);
  assert.equal(api.S.sources.length,4);assert.equal(api.S.busy,false);
  assert.equal(JSON.stringify({tracks:api.S.tracks,clips:api.S.clips,selection:api.selectionEntries(),time:api.S.time}),before);
  api.undo();assert.equal(api.S.sources.length,1);api.redo();assert.equal(api.S.sources.length,4);
  const video=api.S.sources[1],image=api.S.sources[3],audio=api.S.sources[2];
  sourceAction(elements,video.id,'add');assert.equal(api.S.clips.at(-1).start,8);assert.equal(api.S.selected.id,api.S.clips.at(-1).id);
  sourceAction(elements,video.id,'add');assert.equal(api.S.clips.at(-1).start,20);assert.equal(api.S.clips.filter(c=>c.sourceId===video.id).length,2);
  sourceAction(elements,image.id,'add');assert.equal(api.S.clips.at(-1).out,5);assert.equal(api.S.clips.at(-1).trackId,'v1');
  sourceAction(elements,audio.id,'add');assert.equal(api.S.clips.at(-1).trackId,'a1');assert.equal(api.S.tracks.at(-1).kind,'audio');
  api.undo();assert.equal(api.S.clips.length,4);assert.equal(api.S.sources.length,4);assert.equal(api.S.tracks.length,1);
});

test('library actions work after import, protect referenced sources and respect busy state',async()=>{
  const {api,elements}=editor();await api.importPickedFiles([mediaFile()]);const source=api.S.sources[0];
  api.S.busy=true;sourceAction(elements,source.id,'add');assert.equal(api.S.clips.length,0);api.S.busy=false;
  sourceAction(elements,source.id,'add');assert.equal(api.S.clips.length,1);sourceAction(elements,source.id,'remove');assert.equal(api.S.sources.length,1);
  assert.match(elements.get('toast').textContent,/仍在时间线/);api.deleteSelected();sourceAction(elements,source.id,'remove');assert.equal(api.S.sources.length,0);
  api.undo();assert.equal(api.S.sources[0],source);sourceAction(elements,source.id,'add');assert.equal(api.S.clips.length,1);
});

test('new tracks append below with unified names, while reordering changes compositing and persists as one undo step',async()=>{
  const {api}=editor();const {source,clip}=seed(api);source.kind='video';api.addTrack('audio');api.addTrack('visual');
  assert.equal(api.S.tracks.map(t=>t.name).join(','),'轨道1,轨道2,轨道3');assert.equal(api.S.tracks.map(t=>t.id).join(','),'v1,a1,v2');
  const lower=api.appendClip(source,0,8,'v2');api.commitHistory();assert.equal(api.visualRows(1).at(-1).clip.id,clip.id);
  const count=api.history.entries.length;assert.equal(api.reorderTrack('v2','v1'),true);assert.equal(api.visualRows(1).at(-1).clip.id,lower.id);assert.equal(api.history.entries.length,count+1);
  assert.equal(api.S.tracks[0].name,'轨道3');assert.equal(api.S.clips[0].start,0);
  api.undo();assert.equal(api.S.tracks[0].id,'v1');api.redo();assert.equal(api.S.tracks[0].id,'v2');
  const project=api.buildProject();await api.prepareProject(project);await api.applyProject();assert.equal(api.S.tracks.map(t=>t.id).join(','),'v2,v1,a1');
  api.S.tracks[0].locked=true;assert.equal(api.reorderTrack('v2','a1',true),false);assert.equal(api.S.tracks[0].id,'v2');
  api.S.tracks[0].name='画面2';api.S.tracks[1].name='画面1';api.S.tracks[2].name='音频1';api.normalizeTrackNames();assert.equal(api.S.tracks.map(t=>t.name).join(','),'轨道1,轨道2,轨道3');
});

test('scale can be typed with decimals, stays in sync with the slider, supports keyframes and undo, and rejects locked edits',()=>{
  const {api,elements}=editor();const {clip,source}=seed(api);source.kind='video';api.commitHistory();
  const field=elements.get('cpScaleNumber');field.value='145.5';field.listeners.input[0]();field.listeners.change[0]();assert.equal(clip.scale,1.455);assert.equal(elements.get('cpScale').value,145.5);
  api.undo();assert.equal(api.S.clips[0].scale,1);api.redo();assert.equal(api.S.clips[0].scale,1.455);
  const current=api.S.clips[0];api.S.time=2;api.setAnimationValue(current,'scale',1,{force:true});assert.equal(api.setClipTransform('scale','175.2'),true);assert.ok(Math.abs(current.keyframes.scale[0].value-1.752)<1e-9);
  const before=JSON.stringify(current);assert.equal(api.setClipTransform('scale',''),false);assert.equal(api.setClipTransform('scale','invalid'),false);assert.equal(JSON.stringify(current),before);
  api.S.tracks[0].locked=true;assert.equal(api.setClipTransform('scale','200'),false);assert.equal(JSON.stringify(current),before);
});

test('opacity and both position controls accept decimals and negatives, synchronize both directions, and survive save and undo',async()=>{
  const {api,elements}=editor();const {clip,source}=seed(api);source.kind='video';api.commitHistory();
  for(const [key,prefix,value]of [['opacity','cpOpacity',63.4],['ox','cpOx',-30.5],['oy','cpOy',28.8]]){
    const field=elements.get(prefix+'Number');field.value=String(value);field.listeners.input[0]();field.listeners.change[0]();
    assert.ok(Math.abs(clip[key]-value/100)<1e-9);assert.equal(Number(elements.get(prefix).value),value);
    const slider=elements.get(prefix);slider.value=String(value+1);slider.listeners.input[0]();assert.equal(Number(field.value),value+1);
    slider.value=String(value);slider.listeners.input[0]();slider.listeners.change[0]();
  }
  api.undo();assert.equal(api.S.clips[0].oy,0);api.redo();assert.ok(Math.abs(api.S.clips[0].oy-.288)<1e-9);
  const project=api.buildProject();await api.prepareProject(project);await api.applyProject();
  assert.equal(api.S.clips[0].opacity,.634);assert.equal(api.S.clips[0].ox,-.305);assert.ok(Math.abs(api.S.clips[0].oy-.288)<1e-9);
});

test('numeric transform edits follow keyframes, clamp bounds, protect locked tracks, and do not overwrite unfinished input',()=>{
  const {api,elements,document}=editor();const {clip,source}=seed(api);source.kind='video';
  clip.keyframes={opacity:[{time:1,value:1},{time:9,value:0}],ox:[{time:1,value:-.4},{time:9,value:.4}]};api.S.time=4;
  const field=elements.get('cpOxNumber');document.activeElement=field;field.value='';api.syncTransformInputs(clip);assert.equal(field.value,'');assert.equal(elements.get('cpOpacityNumber').value,50);
  field.value='-12.3';field.listeners.input[0]();assert.equal(field.value,'-12.3');assert.ok(Math.abs(api.animationValue(clip,'ox',5)+.123)<1e-9);
  assert.equal(api.setClipTransform('opacity','0'),true);assert.equal(api.animationValue(clip,'opacity',5),0);
  document.activeElement=null;api.S.time=0;api.refreshKeyframeInspector();assert.equal(elements.get('cpOpacityNumber').value,100);assert.equal(elements.get('cpOxNumber').value,-40);
  assert.equal(api.setClipTransform('oy','999'),true);assert.equal(clip.oy,.5);assert.equal(api.setClipTransform('oy','-999'),true);assert.equal(clip.oy,-.5);
  const before=JSON.stringify(clip);for(const value of ['',' ','invalid',NaN,Infinity])assert.equal(api.setClipTransform('ox',value),false);assert.equal(JSON.stringify(clip),before);
  api.S.tracks[0].locked=true;for(const key of ['scale','opacity','ox','oy'])assert.equal(api.setClipTransform(key,'20'),false);assert.equal(JSON.stringify(clip),before);
});

test('copy and paste retain a snapshot of image/video settings and paste onto the active compatible track at the cursor',()=>{
  const {api}=editor();const {clip,source}=seed(api);source.kind='video';clip.colorKey=api.normalizeColorKey({mode:'green'});clip.scale=1.25;clip.keyframes={ox:[{time:1,value:.1}]};
  api.setSelection([{type:'clip',id:clip.id}]);assert.equal(api.copyTimelineSelection(),true);clip.scale=2;api.addTrack('visual');api.S.time=12;api.commitHistory();
  assert.equal(api.pasteTimelineSelection(),true);const pasted=api.S.clips.at(-1);assert.equal(pasted.trackId,'v2');assert.equal(pasted.start,12);assert.equal(pasted.scale,1.25);assert.equal(pasted.colorKey.mode,'green');assert.equal(pasted.sourceId,clip.sourceId);assert.deepEqual(pasted.keyframes,clip.keyframes);
  api.undo();assert.equal(api.S.clips.length,1);api.redo();assert.equal(api.S.clips.length,2);
});

test('multitrack clipboard keeps group offsets and captions, remaps IDs, and rejects locked or missing-source targets atomically',()=>{
  const {api}=editor();const {clip,source}=seed(api);source.kind='video';api.setSelection([{type:'clip',id:clip.id}]);api.detachAudio();
  const audio=api.S.clips.find(c=>c.audioOnly);audio.start=1;api.createFancyText(api.FANCY_TEXT_PRESETS[0].id);const text=api.S.texts[0];text.start=2;text.end=4;
  api.setSelection([...api.S.clips.map(c=>({type:'clip',id:c.id})),{type:'text',id:text.id}]);api.copyTimelineSelection();api.S.time=20;
  api.S.tracks.find(t=>t.id===audio.trackId).locked=true;api.pasteTimelineSelection();assert.equal(api.S.clips.length,2);assert.equal(api.S.texts.length,1);
  api.S.tracks.find(t=>t.id===audio.trackId).locked=false;assert.equal(api.pasteTimelineSelection(),true);
  const pasted=api.S.clips.slice(2);assert.equal(pasted[0].start,20);assert.equal(pasted[1].start,21);assert.equal(pasted[0].groupId,pasted[1].groupId);assert.notEqual(pasted[0].groupId,clip.groupId);assert.equal(api.S.texts.at(-1).start,22);assert.equal(api.S.texts.at(-1).end,24);
  api.S.sources=[];const count=api.S.clips.length;api.pasteTimelineSelection();assert.equal(api.S.clips.length,count);
});

test('copying adjacent transition clips remaps the link without altering original transition audio',()=>{
  const {api}=editor();const {clip,source}=seed(api);source.kind='video';const next=api.appendClip(source,0,8,'v1');api.insertTransition('fade',clip,next,.5);
  api.setSelection([{type:'clip',id:clip.id},{type:'clip',id:next.id}]);api.copyTimelineSelection();api.S.time=30;api.pasteTimelineSelection();
  const [a,b]=api.S.clips.slice(2);assert.equal(b.transitionIn.fromId,a.id);assert.equal(b.start,37.5);assert.equal(next.transitionIn.fromId,clip.id);
  api.setSelection([{type:'clip',id:next.id}]);api.copyTimelineSelection();api.S.time=50;api.pasteTimelineSelection();assert.equal(api.S.clips.at(-1).transitionIn,undefined);assert.equal(clip.fadeOut,.5);
});

test('green, black and custom color keys match bridge validation and preserve transparent alpha',()=>{
  const {api}=editor();
  for(const value of [undefined,{mode:'green'},{mode:'black'},{color:'#3344AA',similarity:.12,blend:0}])assert.deepEqual(JSON.parse(JSON.stringify(api.normalizeColorKey(value)??null)),nativeColorKey(value)??null);
  for(const value of [{color:"#ff00ff';movie=secret"},{mode:'other'},{mode:'green',similarity:NaN},{mode:'black',blend:2},{mode:'green',similarity:'0.1'}]){
    assert.throws(()=>api.normalizeColorKey(value),/去背景/);assert.throws(()=>nativeColorKey(value),/去背景/);
  }
  const green=api.normalizeColorKey({mode:'green',similarity:.1,blend:.2});
  const pixels=new Uint8ClampedArray([0,255,0,255,255,0,0,128,0,0,255,0,0,180,0,255]);api.keyPixels(pixels,green);
  assert.equal(pixels[3],0);assert.equal(pixels[7],128);assert.equal(pixels[11],0);assert.ok(pixels[15]>0&&pixels[15]<255,'soft edges have partial alpha');
  const black=new Uint8ClampedArray([0,0,0,255,20,20,20,255,255,255,255,255]);api.keyPixels(black,api.normalizeColorKey({mode:'black',blend:0}));
  assert.equal(black[3],0);assert.equal(black[7],0);assert.equal(black[11],255);
});

test('color keys are per clip, undoable, and survive splitting, copying and project restoration',async()=>{
  const {api,elements}=editor(),{source,clip}=seed(api);source.kind='video';api.setSelection([{type:'clip',id:clip.id}]);api.commitHistory();
  api.setClipColorKey('green');assert.equal(clip.colorKey.color,'#00ff00');assert.equal(elements.get('colorKeyOptions').hidden,false);
  api.undo();assert.equal(api.S.clips[0].colorKey,undefined);api.redo();assert.equal(api.S.clips[0].colorKey.mode,'green');
  api.S.time=4;api.splitAtPlayhead();assert.equal(api.S.clips.length,2);assert.ok(api.S.clips.every(c=>c.colorKey.mode==='green'));
  api.setSelection([{type:'clip',id:api.S.clips[1].id}]);api.setClipColorKey('black');assert.equal(api.S.clips[0].colorKey.mode,'green');
  api.duplicateSelected();assert.ok(api.S.clips.some(c=>c.colorKey.mode==='black'));
  const project=api.buildProject();api.validateProject(project);await api.prepareProject(project);await api.applyProject();
  assert.equal(api.S.clips[0].colorKey.mode,'green');assert.equal(api.S.clips[1].colorKey.mode,'black');
  project.clips[0].colorKey.color='bad';assert.throws(()=>api.validateProject(project),/去背景颜色/);
});

test('overlay at playhead creates an upper visual track and moves grouped audio together as one undo step',()=>{
  const {api}=editor(),{source,clip:base}=seed(api);source.kind='video';
  const overlay=api.appendClip(source,0,4);api.setSelection([{type:'clip',id:overlay.id}]);api.setClipColorKey('green');api.detachAudio();
  const audio=api.S.clips.find(c=>c.audioOnly);assert.equal(audio.colorKey,undefined);
  api.setSelection([{type:'clip',id:overlay.id}]);api.S.time=2;api.commitHistory();const original=overlay.start,tracks=api.S.tracks.length;
  api.overlayAtPlayhead();assert.equal(overlay.start,2);assert.equal(audio.start,2);assert.notEqual(overlay.trackId,base.trackId);assert.equal(base.start,0);assert.equal(api.S.tracks.length,tracks+1);
  api.undo();assert.equal(api.S.clips.find(c=>c.id===overlay.id).start,original);assert.equal(api.S.tracks.length,tracks);
  api.setSelection([{type:'clip',id:overlay.id}]);api.S.tracks.find(t=>t.id===api.S.clips.find(c=>c.id===overlay.id).trackId).locked=true;
  api.setClipColorKey('black');assert.equal(api.S.clips.find(c=>c.id===overlay.id).colorKey.mode,'green');
  api.overlayAtPlayhead();assert.equal(api.S.tracks.length,tracks);
});

test('old bridges cannot silently export a keyed clip without its background removal',async()=>{
  const {api,elements}=editor(),{source,clip}=seed(api);source.kind='video';source.bridgeId='uploaded';api.bridge.base='http://127.0.0.1:60001';api.bridge.info={};
  clip.colorKey=api.normalizeColorKey({mode:'green'});await api.startExport();
  assert.match(elements.get('toast').textContent,/重启.*去背景/);assert.equal(api.S.rendering,false);
});

function savedFileProject(file=mediaFile()){
  const {api}=editor(),source={id:'saved',kind:api.mediaKind(file),name:file.name,fileName:file.name,size:file.size,duration:file.duration,width:1920,height:1080,lastModified:file.lastModified};
  api.S.sources.push(source);api.appendClip(source,2,8);
  return JSON.parse(JSON.stringify(api.buildProject()));
}
test('missing unused library media can be skipped, while required and hidden-track media still block recovery',async()=>{
  const project=savedFileProject();project.sources.push({...project.sources[0],id:'unused',name:'unused.mp4',fileName:'unused.mp4'});
  const {api,elements}=editor();const before=JSON.stringify(api.S.clips);await api.prepareProject(project);
  assert.equal(elements.get('btnApplyProject').disabled,true);await api.relinkProjectFiles([mediaFile()],'saved');
  assert.equal(elements.get('btnApplyProject').disabled,false);assert.match(elements.get('projectLinks').innerHTML,/未使用，将跳过/);
  elements.get('projectSkipUnused').checked=false;api.renderProjectLinks();assert.equal(elements.get('btnApplyProject').disabled,true);
  elements.get('projectSkipUnused').checked=true;await api.applyProject();assert.equal(api.S.clips.length,1);assert.equal(api.S.sources.length,1);api.undo();assert.equal(JSON.stringify(api.S.clips),before);
  api.closeProjectDialog();project.clips.push({...project.clips[0],id:'required-hidden',sourceId:'unused'});project.tracks[0].hidden=true;
  await api.prepareProject(project);await api.relinkProjectFiles([mediaFile()],'saved');assert.equal(elements.get('btnApplyProject').disabled,true);assert.equal(api.projectMissingSources(api.projectState.pending).length,1);
});
function referenceDatabase(records=[]){
  const saved=new Map(records.map(record=>[record.id,record]));
  return {saved,open(){
    const request={};queueMicrotask(()=>{
      request.result={close(){},transaction(){
        const tx={objectStore(){return {
          getAll(){return {result:[...saved.values()]};},
          put(value){saved.set(value.id,value);return {result:value.id};},
        };}};
        queueMicrotask(()=>tx.oncomplete?.());return tx;
      }};request.onsuccess?.();
    });return request;
  }};
}

test('relinking the original file leaves current tracks and history intact until apply, and can be undone',async()=>{
  const project=savedFileProject(),{api,elements}=editor(),{source}=seed(api);source.kind='video';api.commitHistory();
  const before={sources:api.S.sources,clips:api.S.clips,tracks:api.S.tracks,selected:api.S.selected,history:api.history.entries.length};
  await api.prepareProject(project);assert.equal(elements.get('btnApplyProject').disabled,true);
  await api.relinkProjectFiles([mediaFile()]);assert.equal(elements.get('btnApplyProject').disabled,false);
  assert.equal(api.S.sources,before.sources);assert.equal(api.S.clips,before.clips);assert.equal(api.S.tracks,before.tracks);assert.equal(api.S.selected,before.selected);assert.equal(api.history.entries.length,before.history);
  assert.equal(api.projectState.pending.loaded.size,1);await api.applyProject();
  assert.equal(api.S.sources[0].name,'original.mp4');assert.equal(api.S.clips[0].in,2);assert.equal(api.S.clips[0].out,8);
  api.undo();assert.equal(api.S.sources[0],source);
});

test('file matching accepts Unicode-normalized names and unique renamed or resized replacements without guessing ambiguous pairs',()=>{
  const {api}=editor(),descriptors=[{id:'one',name:'Café.mp4',kind:'video',size:4}];
  const normalized=mediaFile({name:'CAFE\u0301.MP4',size:4});assert.equal(api.matchProjectFiles(descriptors,[normalized]).get('one'),normalized);
  const resized=mediaFile({name:'Café.mp4',size:8});assert.equal(api.matchProjectFiles(descriptors,[resized]).get('one'),resized);
  const renamed=mediaFile({name:'replacement.mp4',size:8});assert.equal(api.matchProjectFiles(descriptors,[renamed]).get('one'),renamed);
  const other={id:'two',name:'different.mp4',kind:'video',size:6};
  assert.equal(api.matchProjectFiles([...descriptors,other],[renamed,mediaFile({name:'other.mp4'})]).size,0);
  assert.equal(api.matchProjectFiles([...descriptors,{...descriptors[0],id:'two',size:6}],[resized]).size,0);
});

test('project matching accepts legacy filename aliases without guessing between ambiguous references',()=>{
  const {api}=editor(),files=[mediaFile({name:'雪景.mp4'}),mediaFile({name:'绿幕.mp4'})];
  const descriptors=[{id:'snow',name:'雪景.mp4',fileName:'old-snow.mp4',kind:'video',size:8},{id:'green',name:'old-green.mp4',relativePath:'素材/绿幕.mp4',kind:'video',size:9}];
  assert.equal(api.matchProjectFiles(descriptors,files).get('snow'),files[0]);
  assert.equal(api.matchProjectFiles(descriptors,files).get('green'),files[1]);
  assert.equal(api.matchProjectFiles([...descriptors,{...descriptors[0],id:'other'}],files).has('snow'),false);
});

test('the unified project picker selects files without handle permissions and resets the input for repeated choices',async()=>{
  let pickerCalls=0;const {api,elements}=editor({browser:{showOpenFilePicker:async()=>{pickerCalls++;throw Error('unavailable');}}});
  await api.prepareProject(savedFileProject());const input=elements.get('projectMediaFiles');input.value='previous';
  elements.get('btnProjectRelink').listeners.click[0]();assert.equal(elements.get('projectMediaMenu').hidden,false);assert.equal(input.clicks,undefined);
  elements.get('btnProjectFiles').listeners.click[0]();assert.equal(input.clicks,1);assert.equal(input.multiple,true);assert.equal(input.value,'');assert.equal(pickerCalls,0);assert.equal(elements.get('projectMediaMenu').hidden,true);
  input.files=[mediaFile()];await input.listeners.change[0]({target:input});assert.equal(elements.get('btnApplyProject').disabled,false);
  await api.applyProject();assert.equal(api.S.clips.length,1);
});

test('per-row project replacements use ordinary selection and preserve their target through a cancelled or repeated choice',async()=>{
  let pickerCalls=0;const {api,elements}=editor({browser:{showOpenFilePicker:async()=>{pickerCalls++;throw Error('unavailable');}}});
  await api.prepareProject(savedFileProject());const input=elements.get('projectMediaFiles');api.pickProjectMedia('saved');
  assert.equal(input.multiple,false);assert.equal(api.projectState.pickerTarget,'saved');input.files=[];await input.listeners.change[0]({target:input});
  api.pickProjectMedia('saved');input.files=[mediaFile({name:'renamed.mp4'})];await input.listeners.change[0]({target:input});
  assert.equal(api.projectState.pending.loaded.get('saved').fileName,'renamed.mp4');assert.equal(pickerCalls,0);assert.equal(elements.get('btnApplyProject').disabled,false);
});

test('aborted handle reads report failure while cancelling a chooser returns an empty selection',async()=>{
  const failure=Object.assign(Error('read aborted'),{name:'AbortError'}),{api}=editor({browser:{showOpenFilePicker:async()=>[{getFile:async()=>{throw failure;}}]}});
  let reported;assert.equal(await api.chooseMediaFiles(true,{onError:error=>{reported=error;}}),null);assert.equal(reported,failure);
  const cancelled=editor({browser:{showOpenFilePicker:async()=>{throw Object.assign(Error('cancelled'),{name:'AbortError'});}}});
  assert.equal((await cancelled.api.chooseMediaFiles()).length,0);
});

test('project folder selection matches originals, ignores finished exports and resets for repeated choices',async()=>{
  const {api,elements}=editor();await api.prepareProject(savedFileProject());const input=elements.get('projectMediaFolder');input.value='previous';
  elements.get('btnProjectFolder').listeners.click[0]();assert.equal(input.clicks,1);assert.equal(input.value,'');
  input.files=[mediaFile({webkitRelativePath:'作品/original.mp4'}),mediaFile({name:'finished.mp4'}),{name:'作品.lightcut.json',type:'application/json',size:200}];
  await input.listeners.change[0]({target:input});assert.equal(input.value,'');assert.equal(api.projectState.pending.loaded.size,1);assert.equal(elements.get('btnApplyProject').disabled,false);
  assert.doesNotMatch(elements.get('projectLoadNote').textContent,/未匹配|finished/);await api.applyProject();
  assert.equal(api.S.clips.length,1);assert.equal(api.S.sources.length,1);assert.equal(api.buildProject().sources[0].relativePath,'作品/original.mp4');
});

test('folder matching never guesses a differently named replacement and explains non-media folders',async()=>{
  const {api,elements}=editor();await api.prepareProject(savedFileProject());const input=elements.get('projectMediaFolder');
  input.files=[mediaFile({name:'finished.mp4'})];await input.listeners.change[0]({target:input});assert.equal(api.projectState.pending.loaded.size,0);assert.equal(elements.get('btnApplyProject').disabled,true);assert.match(elements.get('projectLoadNote').textContent,/所选文件夹未找到/);
  input.files=[{name:'project.json',type:'application/json',size:20}];await input.listeners.change[0]({target:input});assert.match(elements.get('projectLoadNote').textContent,/没有支持的视频/);
  input.files=[mediaFile()];await input.listeners.change[0]({target:input});assert.equal(elements.get('btnApplyProject').disabled,false);
});

test('unmatched batch selections name the selected files in the dialog instead of silently leaving rows missing',async()=>{
  const project=savedFileProject();project.sources.push({...project.sources[0],id:'other',name:'other.mp4',fileName:'other.mp4'});
  const {api,elements}=editor();await api.prepareProject(project);await api.relinkProjectFiles([mediaFile({name:'different.mp4'})]);
  assert.equal(api.projectState.pending.loaded.size,0);assert.match(elements.get('projectLoadNote').textContent,/已选择 1 个文件.*different\.mp4.*选择替代/);
  assert.equal(elements.get('btnApplyProject').disabled,true);assert.equal(api.S.busy,false);
});

test('extra selected exports do not request replacement once all required project media are linked',async()=>{
  const {api,elements}=editor();await api.prepareProject(savedFileProject());await api.relinkProjectFiles([mediaFile(),mediaFile({name:'finished.mp4'})]);
  assert.equal(elements.get('btnApplyProject').disabled,false);assert.match(elements.get('projectLoadNote').textContent,/素材已全部关联/);assert.doesNotMatch(elements.get('projectLoadNote').textContent,/finished|未匹配|选择替代/);
});

test('a queued close event from an earlier dialog cannot discard a newly opened project',async()=>{
  const {api,elements}=editor();await api.prepareProject(savedFileProject());
  elements.get('btnCloseProject').listeners.click[0]();assert.equal(api.projectState.pending,null);
  await api.prepareProject(savedFileProject());const pending=api.projectState.pending;
  elements.get('projectDialog').listeners.close[0]();assert.equal(api.projectState.pending,pending);
  await api.relinkProjectFiles([mediaFile()]);assert.equal(elements.get('btnApplyProject').disabled,false);await api.applyProject();assert.equal(api.S.clips.length,1);
  elements.get('projectDialog').listeners.close[0]();assert.equal(api.projectState.pending,null);
});

test('a row can explicitly replace a renamed file; wrong types and short files show actionable errors',async()=>{
  const {api,elements}=editor();await api.prepareProject(savedFileProject());
  await api.relinkProjectFiles([mediaFile({name:'new.wav',type:'audio/wav'})],'saved');
  assert.match(api.projectState.pending.errors.get('saved'),/类型不符/);assert.equal(elements.get('btnApplyProject').disabled,true);
  await api.relinkProjectFiles([mediaFile({name:'short.mp4',duration:4})],'saved');
  assert.match(api.projectState.pending.errors.get('saved'),/时长不足/);assert.equal(elements.get('btnApplyProject').disabled,true);
  await api.relinkProjectFiles([mediaFile({name:'renamed.mp4',size:9000})],'saved');
  assert.equal(api.projectState.pending.errors.size,0);assert.equal(elements.get('btnApplyProject').disabled,false);
  await api.applyProject();assert.equal(api.S.sources[0].fileName,'renamed.mp4');
  assert.equal(api.buildProject().sources[0].fileName,'renamed.mp4');
});

test('failed decoding and cancelling relink release new media without changing or releasing the active project',async()=>{
  const {api,revoked,elements}=editor(),{source}=seed(api);source.kind='video';
  await api.prepareProject(savedFileProject());await api.relinkProjectFiles([mediaFile({failure:true})]);
  assert.match(api.projectState.pending.errors.get('saved'),/打不开/);assert.equal(api.S.sources[0],source);
  assert.equal(elements.get('btnApplyProject').disabled,true);assert.equal(api.S.busy,false);
  await api.relinkProjectFiles([mediaFile()]);const linked=api.projectState.pending.loaded.get('saved');
  api.closeProjectDialog();assert.equal(linked.el.removed,true);assert.ok(revoked.includes(linked.url));assert.ok(!revoked.includes(source.url));
  assert.equal(api.S.sources[0],source);assert.equal(api.projectState.pending,null);
});

test('batch relink restores mixed media without adding default tracks or skipping unmatched rows',async()=>{
  const project=savedFileProject(),audio=mediaFile({name:'music.wav',type:'audio/wav',size:800});
  const image=mediaFile({name:'cover.png',type:'image/png',size:500});
  project.sources.push({id:'music',name:audio.name,kind:'audio',size:audio.size,duration:12});
  project.sources.push({id:'cover',name:image.name,kind:'image',size:image.size,duration:86400});project.clips.push({id:'image',sourceId:'cover',trackId:'v1',start:6,in:0,out:5});
  project.tracks.push({id:'a1',name:'音频1',kind:'audio'});project.clips.push({id:'audio',sourceId:'music',trackId:'a1',start:0,in:0,out:6});
  const {api,elements}=editor();await api.prepareProject(project);
  await api.relinkProjectFiles([mediaFile()]);assert.equal(api.projectState.pending.loaded.size,1);assert.equal(elements.get('btnApplyProject').disabled,true);
  await api.relinkProjectFiles([audio,image]);assert.equal(api.S.tracks.length,1);assert.equal(api.S.clips.length,0);
  await api.applyProject();assert.equal(api.S.tracks.length,2);assert.equal(api.S.clips.length,3);assert.equal(api.S.clips[2].trackId,'a1');assert.equal(api.S.sources.find(s=>s.kind==='image').fileName,'cover.png');
});

test('authorized file references survive a browser session and restore a saved project automatically',async()=>{
  const file=mediaFile(),db=referenceDatabase(),handle={async getFile(){return file;},async queryPermission(){return 'granted';}};
  const first=editor({browser:{indexedDB:db,showOpenFilePicker:async()=>[handle]}}),files=await first.api.chooseMediaFiles();
  const source=await first.api.loadSourceFile(files[0]);first.api.S.sources.push(source);first.api.appendClip(source,2,8);
  const project=JSON.parse(JSON.stringify(first.api.buildProject()));assert.ok(project.sources[0].fileHandleId);assert.equal(project.sources[0].lastModified,file.lastModified);
  assert.ok(!JSON.stringify(project).includes('handle"'));assert.equal(db.saved.size,1);
  const next=editor({browser:{indexedDB:db}});await next.api.prepareProject(project);
  assert.equal(next.api.projectState.pending.loaded.size,1);assert.equal(next.elements.get('btnApplyProject').disabled,false);
  await next.api.applyProject();assert.equal(next.api.S.sources[0].fileName,file.name);
});

test('permission prompts wait for an explicit click; denied or missing files allow manual replacement',async()=>{
  const file=mediaFile(),project=savedFileProject(),record={id:'remembered',name:file.name,size:file.size,kind:'video',lastModified:file.lastModified};
  project.sources[0].fileHandleId=record.id;
  let requested=0,permission='prompt';record.handle={async getFile(){return file;},async queryPermission(){return permission;},async requestPermission(){requested++;return 'granted';}};
  const {api,elements}=editor({browser:{indexedDB:referenceDatabase([record])}});
  await api.prepareProject(project);assert.equal(requested,0);assert.equal(api.projectState.pending.handles.size,1);assert.equal(elements.get('btnApplyProject').disabled,true);
  await api.authorizeProjectSource('saved');assert.equal(requested,1);assert.equal(api.projectState.pending.loaded.size,1);
  api.closeProjectDialog();permission='denied';await api.prepareProject(project);assert.equal(requested,1);assert.match(api.projectState.pending.errors.get('saved'),/授权已失效/);
  await api.relinkProjectFiles([mediaFile({name:'moved.mp4'})],'saved');assert.equal(elements.get('btnApplyProject').disabled,false);
  api.closeProjectDialog();permission='granted';record.handle.getFile=async()=>{throw Object.assign(Error('not found'),{name:'NotFoundError'});};
  await api.prepareProject(project);assert.match(api.projectState.pending.errors.get('saved'),/已移动或删除/);assert.equal(elements.get('btnApplyProject').disabled,true);
});

test('changed files require manual confirmation and blocked handle storage never blocks ordinary relinking',async()=>{
  const file=mediaFile(),project=savedFileProject(),record={id:'changed',name:file.name,size:file.size,kind:'video',handle:{async queryPermission(){return 'granted';},async getFile(){return {...file,lastModified:456};}}};
  project.sources[0].fileHandleId=record.id;
  const {api}=editor({browser:{indexedDB:referenceDatabase([record])}});await api.prepareProject(project);
  assert.equal(api.projectState.pending.loaded.size,0);assert.match(api.projectState.pending.errors.get('saved'),/已修改/);
  const blocked=editor({browser:{indexedDB:{open(){throw Error('blocked');}}}});await blocked.api.prepareProject(project);
  await blocked.api.relinkProjectFiles([file]);assert.equal(blocked.api.projectState.pending.loaded.size,1);
});

test('old projects can reuse a unique authorized reference, but duplicate remembered names require a choice',async()=>{
  const file=mediaFile(),project=savedFileProject(),record={id:'legacy',name:file.name,size:file.size,kind:'video',lastModified:file.lastModified,handle:{async queryPermission(){return 'granted';},async getFile(){return file;}}};
  const {api}=editor({browser:{indexedDB:referenceDatabase([record])}});await api.prepareProject(project);assert.equal(api.projectState.pending.loaded.size,1);
  const ambiguous=editor({browser:{indexedDB:referenceDatabase([record,{...record,id:'duplicate'}])}});await ambiguous.api.prepareProject(project);assert.equal(ambiguous.api.projectState.pending.loaded.size,0);
  assert.equal(await editor().api.chooseMediaFiles(),null);
  const cancelled=editor({browser:{showOpenFilePicker:async()=>{throw Object.assign(Error('cancelled'),{name:'AbortError'});}}});
  assert.equal((await cancelled.api.chooseMediaFiles()).length,0);assert.equal(cancelled.api.S.sources.length,0);
});

test('transition assets become selectable boundary items and replacement/removal are undoable',()=>{
  const {api}=editor(),{source,clip}=seed(api);source.kind='video';clip.fadeOut=.2;
  const next=api.appendClip(source,0,8,'v1');next.fadeIn=.1;api.commitHistory();
  assert.equal(api.transitionCuts().length,1);api.insertTransition('wipeleft',clip,next,.8);api.S.selected={type:'transition',id:next.id+':in'};api.commitHistory();
  const item=api.selectedTransition();assert.equal(item.from,clip);assert.equal(item.type,'wipeleft');assert.equal(item.start,7.2);assert.equal(item.end,8);
  api.insertTransition('slideleft',clip,next,1.2);assert.equal(next.start,6.8);assert.equal(api.transitionItems().length,1);
  api.removeTransition(api.selectedTransition());api.commitHistory();assert.equal(next.start,8);assert.equal(next.transitionIn,undefined);assert.equal(clip.fadeOut,.2);assert.equal(next.fadeIn,.1);
  api.undo();assert.equal(api.transitionItems()[0].type,'wipeleft');api.redo();assert.equal(api.transitionItems().length,0);
});

test('transition links survive project restore with remapped clip IDs',async()=>{
  const {api}=editor(),{source,clip}=seed(api);source.kind='video';const next=api.appendClip(source,0,8,'v1');api.insertTransition('fade',clip,next,.6);
  const project=api.buildProject();api.validateProject(project);await api.prepareProject(project);await api.applyProject();api.reconcileLinkedTransitions();
  assert.equal(api.transitionItems().length,1);assert.equal(api.transitionItems()[0].from.id,api.S.clips[0].id);assert.notEqual(api.S.clips[0].id,clip.id);assert.equal(api.S.clips[1].start,7.4);
});

test('deleting a linked clip clears its transition and restores the other audio envelope',()=>{
  const {api}=editor(),{source,clip}=seed(api);source.kind='video';clip.fadeOut=.2;const next=api.appendClip(source,0,8,'v1');api.insertTransition('fade',clip,next,.5);
  api.S.selected={type:'clip',id:next.id};api.deleteSelected();api.reconcileLinkedTransitions();assert.equal(api.S.clips.length,1);assert.equal(api.transitionItems().length,0);assert.equal(clip.fadeOut,.2);
});

test('transition preview playback stops at its range instead of playing the whole timeline',async()=>{
  const {api,frames,clock}=editor();seed(api);api.S.time=2;const playback=api.togglePlay({end:3});await untilFrame(frames);clock.time=1500;frames.shift()();await playback;assert.equal(api.S.time,3);assert.equal(api.S.playing,false);
});

test('moving clips apart detaches a transition without moving unrelated media',()=>{
  const {api}=editor(),{source,clip}=seed(api);source.kind='video';const next=api.appendClip(source,0,8,'v1');api.insertTransition('fade',clip,next,.5);next.start=20;api.reconcileLinkedTransitions();assert.equal(next.start,20);assert.equal(next.transitionIn,undefined);assert.equal(clip.fadeOut,0);
});

test('older overlapping clip effects migrate to visible linked transition items',()=>{
  const {api}=editor(),{source,clip}=seed(api);source.kind='video';const next=api.appendClip(source,0,8,'v1');next.start=7.5;next.transitionIn={type:'fade',duration:.5};next.fadeIn=.5;clip.fadeOut=.5;
  api.reconcileLinkedTransitions();assert.equal(next.transitionIn.fromId,clip.id);api.removeTransition(api.transitionItems()[0]);assert.equal(next.start,8);assert.equal(clip.fadeOut,0);assert.equal(next.fadeIn,0);
});

test('fancy type is editable timed text, supports standalone projects and undo',()=>{
  const {api,elements}=editor();const text=api.createFancyText('neon-purple');assert.equal(api.S.clips.length,0);assert.equal(api.totalDuration(),4);assert.equal(text.effect,'neon');
  elements.get('txContent').value='换成我的标题';for(const handler of elements.get('txContent').listeners.input)handler();assert.equal(text.content,'换成我的标题');assert.equal(text.glow,28);
  elements.get('txEnd').value='10';for(const handler of elements.get('txEnd').listeners.input)handler();assert.equal(text.end,10);api.commitHistory();api.undo();assert.equal(api.S.texts[0].end,4);api.undo();assert.equal(api.S.texts.length,0);
});

test('applying fancy styles preserves content and timing and basic presets clear advanced effects',()=>{
  const {api}=editor();const text=api.createFancyText('ice');text.content='自定义标题';text.start=1;text.end=7;api.applyFancyToSelected('neon-blue');assert.equal(text.content,'自定义标题');assert.equal(text.start,1);assert.equal(text.end,7);assert.equal(text.effect,'neon');
  api.applyTextPreset(text,api.TEXT_PRESETS[0]);for(const key of ['effect','glow','glowColor','depth','gradientColor','outlineWidth'])assert.equal(text[key],undefined,key);
});

test('fancy text styling round-trips through project save/load',async()=>{
  const {api}=editor();api.createFancyText('gold');const project=api.buildProject();api.validateProject(project);await api.prepareProject(project);await api.applyProject();assert.equal(api.S.texts[0].effect,'gold');assert.equal(api.S.texts[0].gradientColor,'#dc8c22');assert.equal(api.S.texts[0].depth,4);
});

test('thirty distinct fancy presets serialize and restore their editable typography',async()=>{
  const {api}=editor();assert.equal(api.FANCY_TEXT_PRESETS.length,30);assert.equal(new Set(api.FANCY_TEXT_PRESETS.map(p=>p.id)).size,30);
  for(const preset of api.FANCY_TEXT_PRESETS)api.createFancyText(preset.id);
  const project=api.buildProject();api.validateProject(project);await api.prepareProject(project);await api.applyProject();
  assert.equal(api.S.texts.length,30);assert.equal(api.S.texts.find(t=>t.presetId==='hollow').effect,'outline');assert.equal(api.S.texts.find(t=>t.presetId==='duotone').accentColor,'#ff588f');assert.equal(api.S.texts.find(t=>t.presetId==='sport').italic,true);assert.equal(api.S.texts.find(t=>t.presetId==='bookish').fontFace,'serif');assert.equal(api.S.texts.find(t=>t.presetId==='highlight').underline,true);
});

test('material search combines category, Chinese names and English IDs',()=>{
  const {api}=editor();assert.equal(api.filterLibraryItems(api.FANCY_TEXT_PRESETS,'neon','',api.FANCY_CATEGORIES).length,4);
  assert.equal(api.filterLibraryItems(api.FANCY_TEXT_PRESETS,'','宋体',api.FANCY_CATEGORIES)[0].id,'bookish');assert.equal(api.filterLibraryItems(api.FANCY_TEXT_PRESETS,'','DUOTONE',api.FANCY_CATEGORIES)[0].id,'duotone');assert.equal(api.filterLibraryItems(api.FANCY_TEXT_PRESETS,'neon','宋体',api.FANCY_CATEGORIES).length,0);
});

test('112 unique sticker PNGs match the embedded atlas and preserve old project IDs',()=>{
  const {api}=editor(),manifest=JSON.parse(readFileSync(new URL('../assets/stickers/sticker-atlas-112.json',import.meta.url),'utf8'));
  assert.equal(api.STICKER_ASSETS.length,112);assert.equal(manifest.frames.length,112);assert.equal(new Set(manifest.frames.map(f=>f.id)).size,112);
  assert.deepEqual(JSON.parse(JSON.stringify(api.STICKER_ATLAS_SIZE)),manifest.size);const cells=new Set(),hashes=new Set();
  for(const frame of manifest.frames){assert.ok(frame.x>=0&&frame.y>=0&&frame.x+frame.w<=manifest.size.w&&frame.y+frame.h<=manifest.size.h);cells.add(frame.x+':'+frame.y);const png=readFileSync(new URL('../assets/stickers/'+frame.file,import.meta.url));assert.equal(png.readUInt32BE(16),256);assert.equal(png.readUInt32BE(20),256);assert.equal(png[25],6,'RGBA: '+frame.id);hashes.add(createHash('sha256').update(png).digest('hex'));}
  assert.equal(cells.size,112);assert.equal(hashes.size,112);
  for(const category of Object.keys(manifest.categories))assert.equal(api.filterLibraryItems(api.STICKER_ASSETS,category,'',api.STICKER_CATEGORIES).length,16,category);
  for(const id of ['heart','like','stars','rocket'])assert.ok(api.STICKER_ASSETS.some(item=>item.id===id));
});

test('stickers use upper visual tracks and restore from atlas IDs without embedding image bytes',async()=>{
  const {api}=editor();const clip=await api.createSticker('heart',{at:2});assert.ok(clip);assert.equal(clip.trackId,'v1');assert.equal(clip.start,2);assert.equal(clip.scale,.28);
  const project=api.buildProject({draft:true});assert.equal(project.sources[0].stickerId,'heart');assert.equal(project.sources[0].inlineImage,undefined);api.validateProject(project);
  api.S.sources=[];api.S.clips=[];await api.prepareProject(project);await api.applyProject();assert.equal(api.S.sources[0].stickerId,'heart');assert.equal(api.S.clips[0].start,2);assert.equal(api.S.sources[0].kind,'image');
});

test('stickers create an upper track when existing footage occupies the highest visual track',async()=>{
  const {api}=editor();const {clip}=seed(api);const sticker=await api.createSticker('stars');assert.equal(sticker.trackId,'v2');assert.equal(api.S.tracks.filter(t=>t.kind==='visual')[0].id,'v2');
});

test('invalid project references and settings cannot replace the current timeline',()=>{
  const {api}=editor(),{source}=seed(api);source.kind='video';const project=api.buildProject();
  project.clips[0].trackId='missing';assert.throws(()=>api.validateProject(project),/引用/);project.clips[0].trackId='v1';
  project.settings.aspect='javascript:bad';assert.throws(()=>api.validateProject(project),/设置/);assert.equal(api.S.clips.length,1);
});

test('canvas presets determine output size and preserve portrait and square ratios',()=>{
  const {api}=editor();api.settings.aspect='portrait';api.settings.size='1280';assert.equal(api.outputSize().h,1280);assert.equal(api.outputSize().w,720);
  api.settings.aspect='square';assert.equal(api.outputSize().w,api.outputSize().h);
});

test('playback crosses a split boundary once without seeking back', async () => {
  const {api,frames,clock} = editor();
  const media=playbackMedia(81),source={id:'shared',duration:200,el:media};
  api.S.sources.push(source); api.appendClip(source,10,90); api.appendClip(source,90,200);
  api.S.time=71;
  const playback=api.togglePlay();
  try {
    await untilFrame(frames);
    media.advance(90); clock.time+=9000; frames.shift()();
    await untilFrame(frames);
    assert.equal(api.S.time,80);
    for(let n=0;n<20 && media.playStarts.length<2;n++)await Promise.resolve();
    assert.deepEqual(media.playStarts,[81,90]);
    media.advance(91); clock.time+=1000; frames.shift()();
    assert.equal(api.S.time,81);
  } finally { await pausePlayback(api,frames,playback); }
});

test('inactive media does not change current playback or start early', async () => {
  const {api,frames} = editor();
  const first=playbackMedia(60),next=playbackMedia(0);
  const sourceA={id:'a',duration:100,el:first},sourceB={id:'b',duration:100,el:next};
  api.S.sources.push(sourceA,sourceB); api.appendClip(sourceA,0,100); api.appendClip(sourceB,20,80);
  api.S.time=60;
  const playback=api.togglePlay();
  try {
    await untilFrame(frames);
    assert.equal(api.S.time,60); assert.equal(first.currentTime,60); assert.equal(next.currentTime,0);assert.deepEqual(next.playStarts,[]);
  } finally { await pausePlayback(api,frames,playback); }
});

test('playback primes the next independent decoder without early playback or discarding its first frame at the cut',async()=>{
  const {api,frames,clock}=editor(),original=Object.assign(playbackMedia(0),{cloneNode(){return Object.assign(playbackMedia(0),{load(){},remove(){}});}});
  const source={id:'primed',kind:'video',duration:40,el:original};api.S.sources.push(source);
  const first=api.appendClip(source,0,1),next=api.appendClip(source,20,21);api.S.time=.2;
  const playback=api.togglePlay();
  try{
    await untilFrame(frames);await api.preloadUpcomingMedia(api.S.time);
    const active=api.mediaForClip(first),upcoming=api.mediaForClip(next);
    assert.equal(active.el.currentTime,.2);assert.equal(upcoming.el.currentTime,20);assert.deepEqual(upcoming.el.playStarts,[]);
    assert.equal(upcoming.prepared,true);assert.equal(original.currentTime,0,'source decoder is untouched');
    clock.time+=810;frames.shift()();for(let n=0;n<20&&!upcoming.active;n++)await Promise.resolve();
    assert.ok(Math.abs(api.S.time-1.01)<1e-9);assert.deepEqual(upcoming.el.seekTargets,[20],'no second seek discards the primed frame at the boundary');assert.deepEqual(upcoming.el.playStarts,[20]);
  }finally{await pausePlayback(api,frames,playback);}
});

test('snapping uses the nearest edge and retains fractional cut times without rounding gaps',()=>{
  const {api}=editor(),{source,clip}=seed(api);clip.in=0;clip.out=.737777;api.S.pps=100;api.S.time=.7;
  const next=api.appendClip(source,0,2);assert.equal(next.start,.737777,'append preserves the exact preceding end');
  next.start=3;const snapped=api.snapStart(.738,next.id);assert.equal(snapped,.737777,'nearest edge wins over a nearby playhead');
  assert.equal(api.moveClipTo(next,snapped,'v1'),true);assert.equal(next.start,.737777);
  assert.equal(api.activeRows(.73776)[0].clip.id,clip.id);assert.equal(api.activeRows(.737777)[0].clip.id,next.id);assert.equal(api.activeRows(.73779)[0].clip.id,next.id);
});

test('manual lengths snap to the 0.1s grid while Alt keeps free values',()=>{
  const {api}=editor();
  assert.ok(Math.abs(api.snapStep(3.38)-3.4)<1e-9,'3.38 rounds up to 3.4');
  assert.ok(Math.abs(api.snapStep(3.31)-3.3)<1e-9,'3.31 rounds down to 3.3');
  assert.ok(Math.abs(api.snapStep(3.34)-3.3)<1e-9);
  assert.equal(api.snapStep(-2),0,'never returns negative time');
  assert.ok(Math.abs(api.snapStep(3.38,0)-3.38)<1e-12,'Alt bypasses the grid');
});

test('lengths inside half a hundredth of the 0.1s grid are not reported',()=>{
  const {api}=editor(),{clip}=seed(api);
  clip.in=0;clip.out=4.2995;
  assert.equal(api.alignmentIssues().filter(issue=>issue.type==='length').length,0,'4.2995 displays as 4.30 and counts as aligned');
  clip.out=4.306;
  assert.equal(api.alignmentIssues().filter(issue=>issue.type==='length').length,1,'4.306 displays as 4.31 and is reported');
});

test('blur background fill round-trips through project save and load',()=>{
  const {api}=editor(),{source,clip}=seed(api);
  source.kind='video';
  clip.fill='blur';
  const project=api.buildProject();
  assert.equal(project.clips[0].fill,'blur','saved with the clip');
  assert.equal(api.validateProject(project).clips[0].fill,'blur','loaded back');
  assert.throws(()=>api.validateProject({...project,clips:[{...project.clips[0],fill:'gradient'}]}),/背景填充/);
});

test('alignment check looks at clip lengths and sub-frame seams, and leaves clip positions alone',()=>{
  const {api}=editor(),{source,clip}=seed(api);
  clip.in=0;clip.out=3.38;clip.start=0.38;
  const next=api.appendClip(source,0,3.38);next.start=clip.start+clip.out-clip.in+0.01;
  const issues=api.alignmentIssues();
  const lengths=issues.filter(issue=>issue.type==='length').map(issue=>issue.clip.id);
  assert.equal(lengths.join(','),[clip.id,next.id].join(','),'two-decimal lengths are flagged, off-grid starts are not');
  assert.ok(issues.some(issue=>issue.type==='gap'&&issue.clip.id===next.id),'sub-frame gap is flagged');
  api.applyAlignmentFix();
  for(const item of api.S.clips)assert.ok(Math.abs((item.out-item.in)*10-Math.round((item.out-item.in)*10))<1e-6,'length sits on the 0.1s grid');
  assert.equal(api.S.clips[0].start,0.38,'positions are left untouched');
  assert.equal(api.alignmentIssues().filter(issue=>issue.type!=='length').length,0,'seams are closed');
  assert.ok(Math.abs(api.S.clips[1].start-(api.S.clips[0].start+api.S.clips[0].out-api.S.clips[0].in))<1e-6,'clips stay contiguous');
});
