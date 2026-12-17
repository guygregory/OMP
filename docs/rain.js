import {Vector3,Vector4} from './vendor/three.module.min.js';

// Project a small volume of near-camera rain onto its own transparent layer.
// When the camera rests, only these drops need to be redrawn.
export function rainfall(renderer,camera){
  const canvas=renderer.domElement, layer=document.createElement('canvas');
  layer.setAttribute('aria-hidden','true');
  layer.style.pointerEvents='none';
  canvas.after(layer);
  const ctx=layer.getContext('2d'), viewport=new Vector4();
  const point=new Vector3(), drift=new Vector3();
  const drops=new Float32Array(12000*4);
  for(let i=0;i<drops.length;i++)drops[i]=Math.random();
  let raf=0, last=0, time=0;

  // Wrap beyond the visible radius so drops enter and leave smoothly.
  const wrap=x=>x-24*Math.floor((x+12)/24);
  function paint(){
    const {x,y,z:w,w:h}=viewport;
    const p=camera.projectionMatrix.elements;
    const cx=x+w*(1-p[8])/2, cy=y+h*(1+p[9])/2;
    const fx=w*p[0]/2, fy=h*p[5]/2;
    const eye=camera.position;
    drift.set(1.25,-7.2,.65).transformDirection(camera.matrixWorldInverse);
    ctx.clearRect(0,0,layer.width,layer.height);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x,y,w,h);
    ctx.clip();
    ctx.strokeStyle='#e2f2ff';
    ctx.lineCap='round';
    for(let i=0;i<drops.length;i+=4){
      const speed=.8+.4*drops[i+3];
      const fall=time*speed;
      const dx=wrap(24*drops[i]+1.25*fall-eye.x);
      const dy=wrap(24*drops[i+1]-7.2*fall-eye.y);
      const dz=wrap(24*drops[i+2]+.65*fall-eye.z);
      const r2=dx*dx+dy*dy+dz*dz;
      if(r2>144 || dy+eye.y<-.3)continue;
      point.set(eye.x+dx,eye.y+dy,eye.z+dz).applyMatrix4(camera.matrixWorldInverse);
      const depth=-point.z;
      if(depth<2)continue;
      const sx=cx+fx*point.x/depth, sy=cy-fy*point.y/depth;
      if(sx<x-40 || sx>x+w+40 || sy<y-40 || sy>y+h+40)continue;
      const length=.105*speed;
      point.addScaledVector(drift,-length);
      ctx.globalAlpha=(.22+.12*drops[i+3])*(1-r2/144)*Math.min(1,depth-2);
      ctx.lineWidth=Math.min(1.65,Math.max(.85,fy*.004/depth));
      ctx.beginPath();
      ctx.moveTo(sx,sy);
      ctx.lineTo(cx-fx*point.x/point.z,cy+fy*point.y/point.z);
      ctx.stroke();
    }
    ctx.restore();
  }
  function idle(now){
    if(now-last>=1000/30-1){
      time+=Math.min(.1,(now-last)/1000);
      last=now;
      paint();
    }
    raf=requestAnimationFrame(idle);
  }
  function sync(playing,moving){
    if(layer.width!==canvas.width || layer.height!==canvas.height){
      layer.width=canvas.width;
      layer.height=canvas.height;
    }
    renderer.getViewport(viewport);
    layer.style.opacity=canvas.style.opacity;
    const now=performance.now();
    if(playing && last)time+=Math.min(.1,(now-last)/1000);
    last=playing?now:0;
    if(raf)cancelAnimationFrame(raf);
    raf=playing && !moving?requestAnimationFrame(idle):0;
    paint();
  }
  function snapshot(){
    const out=document.createElement('canvas');
    out.width=canvas.width;out.height=canvas.height;
    const image=out.getContext('2d');
    image.drawImage(canvas,0,0);
    image.drawImage(layer,0,0);
    return out;
  }
  return {sync,snapshot,dispose(){cancelAnimationFrame(raf);layer.remove();}};
}
