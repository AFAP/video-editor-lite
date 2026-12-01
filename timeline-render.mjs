import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as os from 'node:os';
import { keyframeExpression } from './animation.mjs';
import { colorKeyFilter } from './color-key.mjs';
import { normalizeVisualTransform } from './visual-transform.mjs';
import { duckingExpression } from './audio-ducking.mjs';

const bounded = (value,min,max,fallback=0) => Number.isFinite(Number(value)) ? Math.min(max,Math.max(min,Number(value))) : fallback;
const decimal = value => Number(value).toFixed(4);
const filterThreads=Math.min(4,Math.max(1,os.availableParallelism?.()||os.cpus().length||1));
const cacheStill=clip=>clip.kind==='image'&&!clip.keyframes?.scale?.length;
const transition=(value,length)=>({type:['fade','wipeleft','wiperight','slideleft','slideright'].includes(value?.type)?value.type:'none',duration:bounded(value?.duration??.5,.01,Math.max(.01,length/2),Math.min(.5,Math.max(.01,length/2)))});

/** Compose independent, timed layers over a black canvas and mix their audio. */
export async function renderTimeline(job,{ffmpeg,run,overlays,work}) {
  const total = Math.max(Number(job.duration)||0,...job.clips.map(c=>c.start+c.out-c.in),...job.texts.map(t=>t.end));
  if (!(total>0)) throw new Error('时间线是空的');
  job.duration=total;
  const args=['-hide_banner','-loglevel','error','-stats','-stats_period','0.3','-nostdin','-y'];
  for(const clip of job.clips){
    const duration=clip.out-clip.in;
    if(clip.kind==='image') {
      if(!cacheStill(clip))args.push('-loop','1','-t',decimal(duration));
      args.push('-framerate',String(job.fps),'-i',clip.path);
    }
    else args.push('-ss',decimal(clip.in),'-t',decimal(duration),'-i',clip.path);
  }
  for(const text of job.texts)args.push('-framerate',String(job.fps),'-i',overlays.get(text.id).path);
  const W=job.width,H=job.height;
  const filters=[`color=c=black:s=${W}x${H}:r=${job.fps}:d=${decimal(total)},setsar=1[base]`];
  let video='base';
  const visual=job.clips.map((clip,index)=>({clip,index})).filter(({clip})=>clip.kind!=='audio').sort((a,b)=>a.clip.layer-b.clip.layer||a.clip.start-b.clip.start);
  for(const {clip,index} of visual){
    const transform=normalizeVisualTransform(clip),angle=transform.rotation*Math.PI/180;
    const cosine=decimal(Math.abs(Math.cos(angle))),sine=decimal(Math.abs(Math.sin(angle)));
    const fit=transform.fit==='cover'?`max((${W}*${cosine}+${H}*${sine})/iw,(${W}*${sine}+${H}*${cosine})/ih)`:`min(${W}/(iw*${cosine}+ih*${sine}),${H}/(iw*${sine}+ih*${cosine}))`;
    const geometry=[transform.flipX?'hflip':'',transform.flipY?'vflip':'',transform.rotation?`rotate=${angle}:ow='ceil(rotw(${angle})/2)*2':oh='ceil(roth(${angle})/2)*2':c=none`:''].filter(Boolean);
    const round=transform.fit==='cover'?'ceil':'trunc';
    const duration=clip.out-clip.in,scale=bounded(clip.scale,.1,3,1),opacity=bounded(clip.opacity,0,1,1);
    const scaleExpr=keyframeExpression(clip,'scale','t',scale);
    const animateAfterRotation=Boolean(transform.rotation&&clip.keyframes?.scale?.length);
    const initialScale=animateAfterRotation?'1':scaleExpr;
    const opacityExpr=keyframeExpression(clip,'opacity','T',opacity);
    const x=`${W}*(${keyframeExpression(clip,'ox',`t-${decimal(clip.start)}`,bounded(clip.ox,-.5,.5))})`;
    const y=`${H}*(${keyframeExpression(clip,'oy',`t-${decimal(clip.start)}`,bounded(clip.oy,-.5,.5))})`;
    const enter=transition(clip.transitionIn,duration),leave=transition(clip.transitionOut,duration),effects=[];
    const keyFilter=colorKeyFilter(clip.colorKey);
    const p=`clip(T/${decimal(enter.duration)},0,1)`,q=`clip((T-${decimal(duration-leave.duration)})/${decimal(leave.duration)},0,1)`;
    if(enter.type==='fade')effects.push(`fade=t=in:st=0:d=${decimal(enter.duration)}:alpha=1`);
    if(leave.type==='fade')effects.push(`fade=t=out:st=${decimal(duration-leave.duration)}:d=${decimal(leave.duration)}:alpha=1`);
    const masks=[];
    if(enter.type==='wipeleft')masks.push(`lte(X/W,${p})`);if(enter.type==='wiperight')masks.push(`gte(X/W,1-${p})`);
    if(leave.type==='wipeleft')masks.push(`gte(X/W,${q})`);if(leave.type==='wiperight')masks.push(`lte(X/W,1-${q})`);
    if(masks.length||clip.keyframes?.opacity?.length){
      const windows=[];
      if(enter.type.startsWith('wipe'))windows.push(`lt(t,${decimal(enter.duration)})`);
      if(leave.type.startsWith('wipe'))windows.push(`gte(t,${decimal(duration-leave.duration)})`);
      const enable=clip.keyframes?.opacity?.length?'':`:enable='${windows.join('+')}'`;
      effects.push(`geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*(${clip.keyframes?.opacity?.length?opacityExpr:'1'})${masks.length?'*'+masks.join('*'):''}'${enable}`);
    }
    const progress=`clip((t-${decimal(clip.start)})/${decimal(enter.duration)},0,1)`,outProgress=`clip((t-${decimal(clip.start+duration-leave.duration)})/${decimal(leave.duration)},0,1)`;
    let move='';if(enter.type==='slideleft')move+=`+W*(1-${progress})`;if(enter.type==='slideright')move+=`-W*(1-${progress})`;
    if(leave.type==='slideleft')move+=`-W*${outProgress}`;if(leave.type==='slideright')move+=`+W*${outProgress}`;
    // Fit and zoom in one resample instead of first enlarging every layer to output resolution.
    // 模糊填充：把同一帧铺满画布并模糊当作底板，再把完整画面叠在中间。
    const backdrop=transform.fill==='blur'&&!keyFilter;
    if(backdrop)filters.push(`[${index}:v]split=2[fgSrc${index}][bgSrc${index}]`);
    filters.push(`[${backdrop?`fgSrc${index}`:`${index}:v`}]trim=duration=${decimal(duration)},setpts=PTS-STARTPTS,`+
      `scale=w='max(2,${round}(iw*(${fit})*(${initialScale})/2)*2)':h='max(2,${round}(ih*(${fit})*(${initialScale})/2)*2)':eval=${!animateAfterRotation&&clip.keyframes?.scale?.length?'frame':'init'},`+
      `setsar=1,fps=${job.fps},format=rgba${geometry.length?','+geometry.join(','):''}`+
      `${animateAfterRotation?`,scale=w='max(2,${round}(iw*(${scaleExpr})/2)*2)':h='max(2,${round}(ih*(${scaleExpr})/2)*2)':eval=frame`:''}[scaled${index}]`);
    let prepared=`scaled${index}`;
    if(keyFilter){
      prepared=`keyed${index}`;
      if(clip.hasAlpha===false&&clip.kind!=='image'&&!transform.rotation)filters.push(`[scaled${index}]${keyFilter}[${prepared}]`);
      else{
        // Native colorkey overwrites alpha. Multiply its mask by source alpha before reattaching it.
        filters.push(`[scaled${index}]split=3[keyRgb${index}][keySource${index}][keyMask${index}]`,
          `[keySource${index}]alphaextract[sourceAlpha${index}]`,
          `[keyMask${index}]${keyFilter},alphaextract[keyAlpha${index}]`,
          `[sourceAlpha${index}][keyAlpha${index}]blend=all_mode=multiply[alpha${index}]`,
          `[keyRgb${index}][alpha${index}]alphamerge[${prepared}]`);
      }
    }
    if(!clip.keyframes?.opacity?.length&&opacity!==1)effects.unshift(`colorchannelmixer=aa=${decimal(opacity)}`);
    if(backdrop){
      const sigma=Math.max(6,Math.round(Math.min(W,H)/26));
      // 单帧图片按 cacheStill 走循环，底板分支要和前景一样先铺满时长。
      filters.push(`[bgSrc${index}]${cacheStill(clip)?`loop=loop=-1:size=1:start=0,`:''}`+
        `trim=duration=${decimal(duration)},setpts=PTS-STARTPTS,`+
        `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},gblur=sigma=${sigma},setsar=1,fps=${job.fps},format=rgba`+
        `${effects.length?','+effects.join(','):''},setpts=PTS+${decimal(clip.start)}/TB,tpad=stop_mode=clone:stop_duration=${decimal(1/job.fps)}[backdrop${index}]`);
      filters.push(`[${video}][backdrop${index}]overlay=0:0:`+
        `enable='gte(t,${decimal(clip.start)})*lt(t,${decimal(clip.start+duration)})':eof_action=pass:repeatlast=0[backdropBase${index}]`);
      video=`backdropBase${index}`;
    }
    // Reuse the decoded, scaled still; fades and animated opacity remain downstream of the cache.
    // A source can end on its last frame while the overlay window still covers that timestamp,
    // which shows the black base for one frame. Hold one extra frame so cuts never blink.
    filters.push(`[${prepared}]${cacheStill(clip)?`loop=loop=-1:size=1:start=0,trim=duration=${decimal(duration)},`:''}${effects.length?effects.join(',')+',':''}setpts=PTS+${decimal(clip.start)}/TB,tpad=stop_mode=clone:stop_duration=${decimal(1/job.fps)}[layer${index}]`);
    const next='composite'+index;
    filters.push(`[${video}][layer${index}]overlay=x='(W-w)/2+${x}${move}':y='(H-h)/2+${y}':`+
      `enable='gte(t,${decimal(clip.start)})*lt(t,${decimal(clip.start+duration)})':eof_action=pass:repeatlast=0[${next}]`);
    video=next;
  }
  job.texts.forEach((text,index)=>{
    const next='text'+index;
    filters.push(`[${job.clips.length+index}:v]loop=loop=-1:size=1:start=0,trim=duration=${decimal(total)}[textStill${index}]`);
    filters.push(`[${video}][textStill${index}]overlay=0:0:`+
      `enable='gte(t,${decimal(text.start)})*lt(t,${decimal(text.end)})':eof_action=pass[${next}]`);
    video=next;
  });
  filters.push(`[${video}]format=yuv420p[vout]`);
  filters.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${decimal(total)}[silence]`);
  const audio=[];
  job.clips.forEach((clip,index)=>{
    const volume=bounded(clip.volume,0,2,1);
    if(!clip.hasAudio||clip.muted||!volume&&!clip.keyframes?.volume?.length)return;
    const duration=clip.out-clip.in,fi=bounded(clip.fadeIn,0,duration),fo=bounded(clip.fadeOut,0,duration);
    const parts=[`atrim=duration=${decimal(duration)}`,'asetpts=PTS-STARTPTS','aresample=48000',
      'aformat=sample_fmts=fltp:channel_layouts=stereo',`volume='(${keyframeExpression(clip,'volume','t',volume)})*(${duckingExpression(clip.ducking,'t',clip.animationOffset??clip.in)})':eval=frame`];
    if(fi)parts.push(`afade=t=in:st=0:d=${decimal(fi)}`);
    if(fo)parts.push(`afade=t=out:st=${decimal(duration-fo)}:d=${decimal(fo)}`);
    parts.push(`adelay=${Math.round(clip.start*1000)}:all=1`);
    filters.push(`[${index}:a]${parts.join(',')}[audio${index}]`);audio.push(`[audio${index}]`);
  });
  filters.push(audio.length
    ? `[silence]${audio.join('')}amix=inputs=${audio.length+1}:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95:level=0:latency=1[aout]`
    : '[silence]anull[aout]');
  const script=join(work,'timeline-filter.txt');
  await writeFile(script,filters.join(';\n'),'utf8');
  args.push('-filter_complex_threads',String(filterThreads),'-filter_complex_script',script,'-map','[vout]','-map','[aout]',
    '-t',decimal(total),'-c:v','libx264','-preset',job.preset,'-crf',String(job.crf),'-pix_fmt','yuv420p',
    '-c:a','aac','-b:a','192k','-ar','48000','-ac','2','-movflags','+faststart',job.outPath);
  await run(ffmpeg,args,{onStderr:chunk=>{
    const match=/time=(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(chunk);
    if(match)job.progress=Math.max(job.progress,Math.min(.99,(Number(match[1])*3600+Number(match[2])*60+Number(match[3]))/total));
    const speed=Number(/speed=\s*([0-9.eE+-]+)x/.exec(chunk)?.[1]);
    if(Number.isFinite(speed)&&speed>0)job.renderSpeed=speed;
  }});
}
