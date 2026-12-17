import * as T from './vendor/three.module.min.js';
import {OrbitControls} from './vendor/OrbitControls.js?v=10';
import {build} from './scene.js?v=10';
const startup=window.viewerStartup;
const {signal,fallback}=startup;
const $=q=>document.querySelector(q);
const canvas=$('canvas'), poster=$('#poster'), nav=$('nav');
const icon=(button,id)=>$(button+' use').setAttribute('href','#'+id);
const motion=()=>!matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp=T.MathUtils.clamp;
const tau=Math.PI*2;
const shortest=a=>Math.atan2(Math.sin(a),Math.cos(a));
const vec=([x,y,z])=>new T.Vector3(x,z,-y);
// Camera position, target and lens angle in the order of the photo buttons.
const views=[
  [[-115,34,8],[-44,16,11.9],44],
  [[-147,-112,82],[0,9,10],37],
  [[-51.1,40.5,2.1],[-36.4,18,12.5],71],
  [[96,-9,50],[30,6,20],40],
  [[168,22,32],[30,8,9],39],
  [[87,-96,8],[32,-22,11],40]
];
let active=0,viewer,viewSelected=false;
for(const [i,button] of [...nav.children].entries()){
  if(!signal.aborted)button.onclick=()=>choose(i);
}
function choose(i){
  viewSelected=true;
  active=i;
  [...nav.children].forEach((el,j)=>el.setAttribute('aria-pressed',String(i===j)));
  const el=nav.children[i];
  nav.scrollTo({left:el.offsetLeft-(nav.clientWidth-el.offsetWidth)/2,behavior:motion()?'smooth':'instant'});
  if(viewer)viewer.go(i);
  else {
    poster.src='./assets/'+el.dataset.view+'-still.webp';
    poster.alt=el.textContent+' view of One Microsoft Place';
  }
}
$('#about').onclick=()=>{viewer?.pause();$('#guide').showModal();};
$('#dismiss').onclick=()=>$('#guide').close();
$('#guide').onclick=e=>{if(e.target===$('#guide') && !e.target.matches(':hover'))e.target.close();};
if(!document.fullscreenEnabled)$('#full').hidden=true;
$('#full').onclick=async()=>{
  if(document.fullscreenElement)await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
};
document.addEventListener('fullscreenchange',()=>{
  icon('#full',document.fullscreenElement?'shrink':'expand');
  $('#full').setAttribute('aria-label',document.fullscreenElement?'Exit fullscreen':'Enter fullscreen');
});
function menu(show){
  $('#options').hidden=!show;
  $('#mode').setAttribute('aria-expanded',String(show));
}

// Automatic hiding is temporary. The eye button locks the two-button layout
// until it is pressed again, even if the pointer returns to the bottom edge.
const panel=$('#viewer'), overlays=$('#overlays');
const actions=$('.actions'), tools=$('.tools'), options=$('#options'), playback=$('.playback'), media=$('.media');
function showUI(state){
  if(signal.aborted || panel.dataset.ui===state)return;
  if(state!=='actions' && state!=='all')menu(false);
  panel.dataset.ui=state;
}
function autoUI(state){
  if(panel.dataset.ui!=='minimal' && !$('#guide').open)showUI(state);
}
overlays.onclick=()=>{
  const minimal=panel.dataset.ui!=='minimal';
  showUI(minimal?'minimal':'all');
  icon('#overlays',minimal?'eye-off':'eye');
  overlays.setAttribute('aria-pressed',String(minimal));
  overlays.title=minimal?'Show overlays':'Hide overlays';
  overlays.setAttribute('aria-label',overlays.title);
};
function over(element,e){
  const r=element.getBoundingClientRect();
  return r.width>0 && e.clientX>=r.left && e.clientX<=r.right &&
    e.clientY>=r.top-5 && e.clientY<=r.bottom+5;
}
function followPointer(e){
  if(panel.dataset.ui==='minimal' || $('#guide').open)return;
  if(e.clientY>=innerHeight*.75)return showUI('all');
  // Allow direct access to the controls above the reveal zone. Never
  // intercept a camera drag or reveal the whole interface on hover.
  if(!e.buttons){
    if(over(playback,e)||over(media,e))return showUI('all');
    if(over(actions,e)||(!options.hidden&&over(options,e)))return showUI('actions');
    if(over(tools,e))return showUI('tools');
  }
  showUI('quiet');
}
document.addEventListener('pointermove',e=>{
  if(e.pointerType==='mouse')followPointer(e);
});
document.documentElement.addEventListener('pointerleave',e=>{
  if(e.pointerType==='mouse')autoUI('quiet');
});
panel.addEventListener('pointerdown',e=>{
  if(e.target!==canvas || panel.dataset.ui==='minimal')return;
  const reveal=e.clientY>=innerHeight*.75;
  // A tap to recover the pause button should not itself interrupt the orbit.
  if(reveal && panel.dataset.ui && panel.dataset.ui!=='all')e.stopPropagation();
  showUI(reveal?'all':'quiet');
},true);
document.addEventListener('keydown',e=>{
  if(e.key==='Tab')autoUI('all');
});
$('#mode').onclick=()=>menu($('#options').hidden);
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#lighting')) menu(false);});
document.addEventListener('keydown',e=>{
  if(signal.aborted)return;
  if(e.key==='Escape')menu(false);
  if(e.altKey||e.metaKey||e.ctrlKey||$('#guide').open)return;
  if(/^[1-6]$/.test(e.key))choose(Number(e.key)-1);
  else viewer?.keys(e);
});
if(navigator.maxTouchPoints)$('#zoomTip').textContent='Pinch to zoom';

// Blender camera samples in Three.js axes, in metres and quaternion XYZW order.
// Each shot owns its last sample so the edit always cuts rather than interpolating
// across a camera change, including the wrap back to the first shot.
const filmAspect=16/9;
const nextPosition=new T.Vector3(), nextRotation=new T.Quaternion();
function filmCamera(track,seconds,camera,target){
  const frame=(seconds*track.fps)%track.length;
  const shot=track.shots.find(s=>frame<s.start+s.frames.length);
  const local=frame-shot.start, index=Math.floor(local), blend=local-index;
  const a=shot.frames[index], b=shot.frames[index+1]??a;
  camera.position.fromArray(a).lerp(nextPosition.fromArray(b),blend);
  camera.quaternion.fromArray(a,3).normalize().slerp(nextRotation.fromArray(b,3).normalize(),blend);
  target.set(0,0,-shot.focus).applyQuaternion(camera.quaternion).add(camera.position);
  camera.aspect=filmAspect;
  camera.fov=shot.fov;
  camera.updateProjectionMatrix();
  camera.projectionMatrix.elements[8]=shot.shift[0];
  camera.projectionMatrix.elements[9]=shot.shift[1];
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  // Match the opening and closing fades of the original edit.
  return T.MathUtils.smoothstep(frame,0,12)*(1-T.MathUtils.smoothstep(frame,1037,1078));
}

async function start(){
  startup.stage='initialising WebGL';
  canvas.addEventListener('webglcontextlost',()=>fallback('Graphics context lost'));
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  const gl=renderer.getContext();
  const dbg=gl.getExtension('WEBGL_debug_renderer_info');
  const software=!!dbg&&/swiftshader|llvmpipe|software/i.test(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL));
  const limited=software||innerWidth<800||navigator.deviceMemory<4;
  renderer.lowPower=software;
  const camera=new T.PerspectiveCamera(45,innerWidth/innerHeight,.48,1800);
  camera.position.copy(vec(views[active][0]));
  const controls=new OrbitControls(camera,canvas);
  signal.addEventListener('abort',()=>{
    controls.dispose();
    renderer.dispose();
  });
  controls.minPolarAngle=.045;controls.maxPolarAngle=1.99;
  controls.minDistance=7;controls.maxDistance=275;controls.rotateSpeed=.55;
  controls.panSpeed=.7;controls.zoomSpeed=1.12;
  controls.enabled=false;
  let flight=null, orbit=false, raf=0, previous=0, busy=false, idleTimer, resized=true;
  let lastQuality=null, fov=44, firstFrame=true;
  const cinema=$('#cinematic');
  let film=null, rain=null;
  startup.stage='loading camera and scene assets';
  let rainfall, music;
  const rainButton=$('[data-light=rain]');
  rainButton.hidden=true;
  import('./rain.js?v=10').then(module=>{
    rainfall=module.rainfall;
    rainButton.hidden=false;
  }).catch(error=>console.warn('Rain unavailable',error));
  const cameraData=fetch('./assets/cameras.json',{signal}).then(response=>{
    if(!response.ok)throw new Error('Camera data unavailable');
    return response.json();
  }).catch(error=>{
    console.warn(error);
    cinema.hidden=true;
    return null;
  });
  const [site,track]=await Promise.all([build(renderer,signal),cameraData]);
  if(signal.aborted)return;
  startup.stage='drawing the first frame';
  cinema.disabled=!track;
  if(track)import('./soundtrack.js?v=10').then(({soundtrack})=>{
    if(signal.aborted)return;
    music=soundtrack($('#sound'),()=>film,track.length/track.fps);
    music?.sync();
  }).catch(error=>console.warn('Music unavailable',error));
  const target=controls.target, position=camera.position;
  const temp=new T.Vector3(), polar=new T.Spherical();
  const polarNow=()=>new T.Spherical().setFromVector3(position.clone().sub(target));
  const preset=i=>({target:vec(views[i][1]),polar:new T.Spherical().setFromVector3(vec(views[i][0]).sub(vec(views[i][1]))),fov:views[i][2]});
  const footprint=[[-63.67,6.2],[-56.09,-17.21],[-33.22,-9.81],[55.49,-46.45],[65.04,-23.43],[54.12,-18.91],[69.72,19.31],[84.28,19.31],[84.28,43.9],[9.65,43.9],[-27.43,59.23],[-36.73,36.36],[-25.83,31.92],[-32.35,16.34]];
  // Sweep from the current camera away from the focus point until it clears the shell.
  function inside(x,y){
    let odd=false;
    for(let i=0,j=footprint.length-1;i<footprint.length;j=i++){
      const [a,b]=footprint[i],[c,d]=footprint[j];
      if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)odd=!odd;
    }
    return odd;
  }
  function constrain(){
    target.x=clamp(target.x,-78,93);target.z=clamp(target.z,-76,66);target.y=clamp(target.y,1,39);
    position.y=Math.max(2.4,position.y);
    temp.subVectors(position,target).normalize();
    for(let step=0;step<180 && position.y<28 && inside(position.x-temp.x*3,-position.z+temp.z*3);step++){
      position.addScaledVector(temp,1.1);position.y=Math.max(position.y,2.4);
    }
    camera.lookAt(target);
  }
  function draw(fast=false){
    const moving=limited&&fast;
    if(lastQuality!==moving||resized){
      const pixels=moving?340000:software?1550000:limited?2050000:4200000;
      const scale=Math.min(devicePixelRatio,Math.sqrt(pixels/(innerWidth*innerHeight)));
      renderer.setSize(Math.round(innerWidth*scale),Math.round(innerHeight*scale),false);
      site.preview(moving);
      lastQuality=moving;resized=false;
    }
    const w=canvas.width, h=canvas.height;
    if(film){
      // Preserve the full 16:9 composition and bypass the interactive camera's
      // collision limits, which would raise the low arrival-court tracking shot.
      const width=Math.min(w,h*filmAspect),height=width/filmAspect;
      renderer.setViewport((w-width)/2,(h-height)/2,width,height);
      const opacity=filmCamera(track,film.seconds,camera,target);
      canvas.style.opacity=film.playing?opacity:1;
      fov=camera.fov;
    }else{
      renderer.setViewport(0,0,w,h);
      canvas.style.opacity='';
      camera.aspect=innerWidth/innerHeight;
      camera.fov=Math.min(92,2*Math.atan(Math.tan(fov*Math.PI/360)*Math.max(1,Math.pow(1.48/camera.aspect,.64)))*180/Math.PI);
      camera.updateProjectionMatrix();
      constrain();
    }
    $('#needle').style.transform='rotate('+(Math.atan2(position.x-target.x,position.z-target.z))+'rad)';
    renderer.render(site.scene,camera);
    if(firstFrame){
      firstFrame=false;
      requestAnimationFrame(startup.ready);
    }
    rain?.sync(motion() && (!film || film.playing),fast);
  }
  function ask(){if(!signal.aborted && !raf)raf=requestAnimationFrame(tick);}
  function tick(now){
    raf=0;
    const delta=Math.min(.3,(now-previous)/1000);previous=now;
    if(film?.playing){
      film.seconds=music ? music.seconds(film,now) : Math.max(0,(now-film.start)/1000);
    }else if(flight){
      const f=flight;
      const t=clamp((now-f.start)/f.duration,0,1);
      const u=t*t*(3-2*t);
      target.lerpVectors(f.from,f.target,u);
      polar.set(T.MathUtils.lerp(f.a.radius,f.polar.radius,u)+f.lift*Math.sin(u*Math.PI),
        T.MathUtils.lerp(f.a.phi,f.polar.phi,u)-Math.min(.33,f.lift/150)*Math.sin(u*Math.PI),
        f.a.theta+shortest(f.polar.theta-f.a.theta)*u);
      position.setFromSpherical(polar).add(target);
      fov=T.MathUtils.lerp(f.fov0,f.fov,u);
      if(t>=1)flight=null;
    }else if(orbit){
      const p=polarNow();p.theta-=delta*.104;
      position.setFromSpherical(p).add(target);
    }
    try{
      draw(Boolean(flight||orbit||busy||film?.playing));
    }catch(error){
      fallback(error);
      return;
    }
    if(flight||orbit||film?.playing)ask();
  }
  function hideTip(){ $('#tip').style.opacity=0; }
  function cinemaButton(){
    const playing=Boolean(film?.playing);
    const label=playing?'Pause':film?'Resume':'Cinematic';
    cinema.setAttribute('aria-pressed',String(playing));
    cinema.title=film?label+' cinematic':'Cinematic';
    cinema.setAttribute('aria-label',cinema.title);
    icon('#cinematic',playing?'pause':film?'play':'film');
    $('#cinematic span').textContent=label;
  }
  function pause(){
    if(film){film=null;music?.leave();cinemaButton();ask();}
    orbit=false;
    $('#auto').setAttribute('aria-pressed','false');
    icon('#auto','play');$('#auto span').textContent='Auto orbit';
  }
  function manual(){
    pause();flight=null;hideTip();
    busy=true;clearTimeout(idleTimer);
    idleTimer=setTimeout(()=>{busy=false;ask();},220);
    ask();
  }
  function travel(to,duration=1100,lift=0){
    flight={from:target.clone(),a:polarNow(),fov0:fov,...to,start:performance.now(),duration:motion()?duration:1,lift};ask();
  }
  function go(i){
    pause();hideTip();
    const dest=preset(i);
    const turn=Math.abs(shortest(dest.polar.theta-polarNow().theta));
    const lift=turn>1.3?47:turn>.75?20:0;
    travel(dest,turn>1.3?1550:830,lift);
  }
  function zoom(factor){
    const p=polarNow();
    pause();hideTip();
    p.radius=clamp(p.radius*factor,7,275);
    travel({polar:p,target:target.clone(),fov},260);
  }
  function keys(e){
    switch(e.key){
      case 'Home':choose(0);break;
      case '+':case '=':zoom(.8);break;
      case '-':zoom(1.25);break;
      case 'ArrowLeft':case 'ArrowRight':case 'ArrowUp':case 'ArrowDown':{
        manual();const p=polarNow();
        p.theta+=e.key==='ArrowLeft'?-.13:e.key==='ArrowRight'?.13:0;
        p.phi=clamp(p.phi+(e.key==='ArrowUp'?-.08:e.key==='ArrowDown'?.08:0),.045,1.99);
        position.setFromSpherical(p).add(target);break;
      }
      default:return;
    }
    e.preventDefault();
  }
  $('#near').onclick=()=>zoom(.79);
  $('#far').onclick=()=>zoom(1.26);
  $('#home').onclick=()=>{choose(0);$('#tip').style.opacity=1;};
  $('#north').onclick=()=>{
    pause();hideTip();
    travel({target:vec([5,6,10]),polar:new T.Spherical(180,1.09,0),fov:42},1200,18);
  };
  function toggleCinematic(){
    if(!track)return;
    if(!film){
      pause();flight=null;
      film={playing:false,seconds:0};
    }
    film.playing=!film.playing;
    if(film.playing){
      film.start=performance.now()-film.seconds*1000;
      autoUI('quiet');hideTip();
    }
    music?.sync();
    cinemaButton();ask();
  }
  cinema.onclick=()=>{music?.unlock();toggleCinematic();};
  $('#auto').onclick=()=>{
    if(orbit){flight=null;pause();ask();return;}
    pause();
    autoUI('quiet');
    hideTip();orbit=true;$('#auto').setAttribute('aria-pressed','true');
    icon('#auto','pause');$('#auto span').textContent='Pause';
    const p=polarNow();
    travel({target:vec([7,6,10]),polar:new T.Spherical(180,1.28,p.theta),fov:38},1400);
  };
  for(const btn of document.querySelectorAll('[data-light]'))btn.onclick=()=>{
    menu(false);
    if(btn.getAttribute('aria-pressed')==='true')return;
    const mode=btn.dataset.light;
    $('#mode use').setAttribute('href',btn.querySelector('use').getAttribute('href'));
    $('#mode span').textContent=btn.textContent;
    $('#mode').setAttribute('aria-label','Lighting and weather, '+btn.textContent);
    for(const el of document.querySelectorAll('[data-light]'))el.setAttribute('aria-pressed',String(el===btn));
    site.preview(false);lastQuality=null;
    rain?.dispose();
    rain=mode==='rain'?rainfall(renderer,camera):null;
    site.light(mode);
    ask();
  };
  $('#photo').onclick=()=>{
    draw();
    const image=rain?rain.snapshot():canvas;
    image.toBlob(blob=>{
      if(!blob)return;
      const link=document.createElement('a');link.href=URL.createObjectURL(blob);
      link.download='One-Microsoft-Place-'+nav.children[active].dataset.view+'.png';
      link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000);
    });
  };
  controls.addEventListener('start',()=>{
    // Let the first tap unlock sound. A drag still takes over on change.
    if(!film?.playing || !music?.needsGesture())manual();
  });
  controls.addEventListener('change',manual);
  controls.enabled=true;
  window.addEventListener('resize',()=>{resized=true;ask();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&!film)pause();});
  signal.addEventListener('abort',()=>{
    viewer=null;
    rain?.dispose();
    pause();
    cancelAnimationFrame(raf);
  });
  const first=preset(active);fov=first.fov;target.copy(first.target);position.copy(vec(views[active][0]));
  // A viewpoint picked while the scene was downloading takes priority.
  if(track && !viewSelected && !$('#guide').open)toggleCinematic();
  else draw();
  viewer={go,keys,pause};
}
if(!signal.aborted)start().catch(fallback);
