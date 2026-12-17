import * as T from './vendor/three.module.min.js';

// Each surface has a shared finish and three world-space positions in Blender metres.
async function data(name,signal) {
  const revision = name==='campus' ? '?v=9' : '';
  const response = await fetch('./assets/' + name + '.bin.gzdata' + revision,{signal});
  if (!response.ok) throw new Error('Unable to load '+name);
  return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

function geometry(buffer) {
  const count = new Uint32Array(buffer,0,1)[0], size=count*3;
  const delta=new Int32Array(buffer,4,size*3), finish=new Uint8Array(buffer,4+12*size);
  const position=new Float32Array(3*size), color=new Uint8Array(4*size);
  for(let a=0;a<3;a++) {
    let v=0;
    for(let i=0;i<size;i++){
      v+=delta[a*size+i];
      position[3*i+[0,2,1][a]]=v*(a===1?-.001:.001);
    }
  }
  for(let i=0;i<count;i++) for(let a=0;a<4;a++) {
    const v=finish[i+count*a];
    color[i*12+a]=color[i*12+4+a]=color[i*12+8+a]=v;
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(position,3));
  geo.setAttribute('finish',new T.BufferAttribute(color,4,true));
  // Mobile and software playback skip tiny faces. Keep the entire raised
  // signage, including both the unlit fronts (9) and shaded geometry (12).
  const large=[];
  for(let i=0;i<position.length;i+=9) {
    const ax=position[i+3]-position[i],ay=position[i+4]-position[i+1],az=position[i+5]-position[i+2];
    const bx=position[i+6]-position[i],by=position[i+7]-position[i+1],bz=position[i+8]-position[i+2];
    const area2=(ay*bz-az*by)**2+(az*bx-ax*bz)**2+(ax*by-ay*bx)**2;
    const paint=color[i/3*4+3];
    if(area2>.008 || paint===9 || paint===12 || paint===1 || paint===11)large.push(i/3,i/3+1,i/3+2);
  }
  geo.preview=new T.Uint32BufferAttribute(large,1);
  geo.computeBoundingSphere();
  return geo;
}

const common=`
  uniform sampler2D sky,shade;
  uniform mat4 lightVP;
  uniform vec3 sunlight;
  uniform float dusk;
  uniform float texel;
  varying vec3 world;
  vec3 horizon(){
    #ifdef RAIN
      return vec3(.68,.74,.79);
    #else
      return mix(vec3(.81,.877,.914),vec3(.99,.744,.526),dusk);
    #endif
  }
  vec3 heavens(vec3 dir){
    float angle=atan(dir.z,dir.x)*.15915494;
    float height=asin(clamp(dir.y,0.,1.))*.63662;
    vec3 col=texture2D(sky,vec2(angle+.245,height*.94+.021)).rgb;
    #ifdef RAIN
    // Layer cloud detail from two parts of the panorama over a grey sky.
    float clouds=texture2D(sky,vec2(.61-angle,height*.68+.13)).r;
    col=mix(vec3(.32,.39,.47),vec3(.75,.80,.83),.65*col.r+.35*clouds);
    return mix(horizon(),col,smoothstep(-.04,.23,dir.y));
    #else
    col=pow(col,vec3(.73))*vec3(1.05,1.08,1.07);
    col=mix(col,col*vec3(1.15,.84,.83)+vec3(.035,.005,.015),dusk);
    return mix(horizon(),col,smoothstep(-.032,.125,dir.y));
    #endif
  }
  vec3 air(vec3 rgb,float distance){
    #ifdef RAIN
    float mist=1.-exp(-pow(distance*.00325,1.65));
    #else
    float mist=1.-exp(-pow(distance*.00227,2.1));
    #endif
    return mix(rgb,horizon(),max(mist,smoothstep(320.,468.,distance)));
  }
  float shadow(vec3 at,float bias){
    vec3 p=(lightVP*vec4(at,1.)).xyz*.5+.5;
    float edge=max(abs(p.x-.5),abs(p.y-.5));
    if(edge>.499)return 1.;
    float sum=0.;
    for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){
      float z=texture2D(shade,p.xy+vec2(float(x),float(y))*texel).x;
      sum+=smoothstep(-.00016,.00016,z-p.z+bias);
    }
    return mix(sum/9.,1.,smoothstep(.415,.5,edge));
  }`;
const faceVertex=`
  attribute vec4 finish;
  varying vec4 paint;
  varying vec3 world;
  void main(){
    paint=finish; world=position;
    gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
  }`;
const faceFragment=common+`
  varying vec4 paint;
  uniform sampler2D surface,contact;
  uniform samplerCube panorama;
  vec3 detail(vec2 uv,float id){
    vec2 pos=vec2(mod(id,4.),1.-floor(id/4.));
    vec2 scale=vec2(.25,.5);
    return textureGrad(surface,(pos+.005+.99*fract(uv))*scale,dFdx(uv)*scale,dFdy(uv)*scale).rgb*2.15;
  }
  void main(){
    int tag=int(paint.w*255.+.5);
    vec3 n=normalize(cross(dFdx(world),dFdy(world)));
    vec3 eye=cameraPosition-world;
    float dist=length(eye);
    vec3 towards=eye/dist;
    vec3 base=paint.rgb;
    vec2 flatUV=world.xz;
    #ifdef RAIN
    float sun=0.;
    float skylight=.88+.16*n.y+.16*max(dot(n,vec3(-.75,.6,.28)),0.);
    vec3 light=vec3(.71,.77,.84)*skylight;
    #else
    float diffuse=max(dot(n,sunlight),0.);
    float sun=diffuse>0.?shadow(world+n*.046,.00007):0.;
    vec3 ambient=mix(vec3(.60,.685,.79),vec3(.54,.56,.67),dusk)*(.94+.105*n.y);
    vec3 direct=mix(vec3(.74,.70,.61),vec3(.92,.642,.363),dusk);
    vec3 light=sqrt(ambient*ambient+direct*direct*(1.64*diffuse*sun));
    #endif
    if(tag==3) base*=mix(vec3(1.),detail(flatUV/6.,0.),.65);
    if(tag==4) {
      base*=mix(vec3(1.),detail(flatUV/5.,1.),.63);
      base*=mix(vec3(1.),detail(flatUV/41.,6.),.29);
      base*=.98+.043*sin(dot(flatUV,vec2(.57,.85))*1.5);
    }
    if(tag==5) base*=mix(vec3(1.),detail(flatUV/4.,2.),.44);
    if(tag==6) base*=mix(vec3(1.),detail(flatUV/3.,3.),.76);
    if(tag==7) base*=detail(vec2(world.x+world.z,world.y)/3.,4.);
    if(tag==8) base*=mix(vec3(1.),detail(flatUV/5.,5.),.43);
    if(tag==10) base*=mix(vec3(1.),detail(vec2(world.x+world.z,world.y)/7.,7.),.14);
    vec3 color=base*light;
    #ifdef RAIN
    if(tag==4)color*=vec3(.66,.75,.80);
    // Darken wet asphalt and paving. The sky reflection strengthens at
    // grazing angles and breaks up with the grain of the surface.
    if((tag==3 || tag==5 || tag==11) && n.y>.8){
      vec3 grain=detail(flatUV/11.,0.);
      float sheen=pow(1.-clamp(dot(n,towards),0.,1.),4.);
      vec3 r=reflect(-towards,n);
      r.xz+=(grain.rg-.9)*.13;
      vec3 reflected=mix(textureCube(panorama,r,2.).rgb,horizon(),.33);
      float wet=.28+.70*smoothstep(.72,.98,grain.r);
      color=mix(color*(tag==11 ? .90 : .56),reflected,wet*(.07+.63*sheen));
    }
    #endif
    if(world.y<4.&&abs(world.x)<191.&&abs(world.z)<191.){
      float occlusion=texture2D(contact,world.xz*vec2(1.,-1.)/384.+.5).r;
      color*=1.-.55*occlusion*(1.-smoothstep(0.,3.8,world.y));
    }
    if(tag==9) color=base*vec3(1.07,1.,1.);
    if(tag==1||tag==2){
      vec3 r=reflect(-towards,n);
      vec2 panel=floor(vec2(world.x+world.z,world.y)/vec2(1.55,2.1));
      float seed=fract(sin(dot(panel,vec2(12.32,61.86)))*928.32);
      r.y+=.007*sin(world.y*3.)+.014*(seed-.5);
      r.x+=.004*cos(world.x*3.+world.z*3.);
      vec3 reflection=textureCube(panorama,r).rgb;
      float grazing=pow(1.-max(0.,dot(n,towards)),3.);
      float viewSky=smoothstep(-.48,.21,r.y);
      reflection=mix(reflection,heavens(normalize(r+vec3(0.,.07,0.))),.37*viewSky);
      vec3 glass=reflection*vec3(.63,.78,.87)+vec3(.022,.053,.072);
      if(tag==1) {
        float floorY=mod(world.y-.9,4.2);
        float band=smoothstep(.35,.52,floorY)*(1.-smoothstep(3.54,3.75,floorY));
        color=mix(color*.57,glass,.72+grazing*.25);
        color*=.76+.15*band+.08*seed+.13*sun;
      } else color=mix(color*.66,glass,.34+grazing*.35);
      color+=dusk*vec3(.11,.063,.021)*step(.81,seed);
    }
    color=(color-.44)*1.093+.448;
    gl_FragColor=vec4(air(color,dist),1.);
  }`;

function plants(buffer,uniforms){
  const values=new Float32Array(buffer), count=values.length/8;
  const geo=new T.InstancedBufferGeometry();
  geo.copy(new T.PlaneGeometry(1,1));
  geo.instanceCount=count;
  const records=new T.InstancedInterleavedBuffer(values,8);
  geo.setAttribute('root',new T.InterleavedBufferAttribute(records,4,0));
  geo.setAttribute('leaf',new T.InterleavedBufferAttribute(records,4,4));
  const vertexShader=`
  attribute vec4 root,leaf;
  varying vec3 world;
  varying vec2 coord;
  varying float tint,h;
  void main(){
    vec3 foot=vec3(root.x,root.z,-root.y);
    vec3 view=normalize(cameraPosition-foot);
    vec3 right=normalize(cross(vec3(0.,1.,0.),view));
    vec3 up=normalize(mix(vec3(0.,1.,0.),cross(view,right),smoothstep(.32,.99,view.y)));
    h=uv.y; tint=fract(sin(dot(root.xy,vec2(235.2,89.94)))*2323.);
    vec2 loc=(uv-.5)*leaf.zw;
    if(tint<.5)loc.x=-loc.x;
    coord=(vec2(mod(leaf.y,4.),3.-floor(leaf.y/4.))+.5+loc)*.25;
    world=foot+vec3(0.,leaf.x*.49,0.)+right*root.w*position.x+up*leaf.x*position.y;
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
  }`;
  const fragmentShader=common+`
  uniform sampler2D leaves;
  varying vec2 coord;
  varying float tint,h;
  void main(){
    vec4 c=texture2D(leaves,coord);
    if(c.a<.32)discard;
    float fade=smoothstep(0.,.65,h);
    vec3 color=c.rgb*vec3(.94,1.05,1.06)*(.93+.24*tint)*(.66+.39*fade);
    color=mix(color,vec3(dot(color,vec3(.3,.5,.2))),.14);
    #ifdef RAIN
    color=mix(color,vec3(dot(color,vec3(.3,.5,.2))),.17)*vec3(.66,.78,.85);
    #endif
    color*=mix(vec3(1.),vec3(1.02,.86,.75),dusk);
    gl_FragColor=vec4(air(color,length(cameraPosition-world)),1.);
  }`;
  const mesh=new T.Mesh(geo,new T.ShaderMaterial({vertexShader,fragmentShader,uniforms,side:T.DoubleSide}));
  mesh.frustumCulled=false;
  return mesh;
}

export async function build(renderer,signal){
  const scene=new T.Scene(), loader=new T.TextureLoader();
  const [office,site,planting,sky,surface,leaves,contact]=await Promise.all([
    ...['campus','grounds','garden'].map(name=>data(name,signal)),
    ...['daylight','surfaces','foliage','contact'].map(x=>loader.loadAsync('./assets/'+x+'.webp'))
  ]);
  if(signal.aborted)return;
  sky.wrapS=T.RepeatWrapping;
  surface.anisotropy=4;
  const lightCam=new T.OrthographicCamera(-164,164,164,-164,1,680);
  const size=renderer.capabilities.maxTextureSize>=4096 && innerWidth>700 && !renderer.lowPower ? 4096 : 2048;
  const sunTarget=new T.WebGLRenderTarget(size,size,{depthTexture:new T.DepthTexture(size,size)});
  const cube=new T.WebGLCubeRenderTarget(renderer.lowPower ? 256 : 512,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
  const probe=new T.CubeCamera(.35,1700,cube);
  probe.position.set(0,10,0);
  const uniforms={
    contact:{value:contact},sky:{value:sky},surface:{value:surface},leaves:{value:leaves},dusk:{value:0},
    lightVP:{value:new T.Matrix4()},sunlight:{value:new T.Vector3()},
    texel:{value:1/size},shade:{value:null},panorama:{value:null}
  };
  const backdrop=new T.Mesh(new T.SphereGeometry(1100,56,30),new T.ShaderMaterial({
    uniforms,side:T.BackSide,depthWrite:false,
    vertexShader:'varying vec3 world;void main(){world=position;gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);}',
    fragmentShader:common+'void main(){gl_FragColor=vec4(heavens(normalize(world)),1.);}'
  }));
  backdrop.frustumCulled=false;
  const surfaceMaterial=new T.ShaderMaterial({uniforms,vertexShader:faceVertex,fragmentShader:faceFragment,side:T.DoubleSide});
  const building=new T.Mesh(geometry(office),surfaceMaterial);
  const grounds=new T.Mesh(geometry(site),surfaceMaterial);
  const garden=plants(planting,uniforms);
  scene.add(backdrop,building,grounds,garden);
  const depth=new T.MeshBasicMaterial({side:T.DoubleSide});
  function shadows(dusk){
    const sun=uniforms.sunlight.value.set(-1,dusk ? .31 : .95,dusk ? .42 : .68).normalize();
    lightCam.position.copy(sun).multiplyScalar(330);
    lightCam.lookAt(0,0,0);
    lightCam.updateMatrixWorld();
    uniforms.lightVP.value.multiplyMatrices(lightCam.projectionMatrix,lightCam.matrixWorldInverse);
    backdrop.visible=false;
    building.material=grounds.material=depth;
    uniforms.shade.value=null;
    renderer.setRenderTarget(sunTarget);
    renderer.render(scene,lightCam);
    renderer.setRenderTarget(null);
    building.material=grounds.material=surfaceMaterial;
    backdrop.visible=true;
    uniforms.shade.value=sunTarget.depthTexture;
  }
  function light(mode) {
    const dusk=mode==='golden', rain=mode==='rain';
    // Compile the wet finishes only when requested. Dry modes retain the
    // original shaders and incur no per-frame rain work.
    for(const material of [backdrop.material,surfaceMaterial,garden.material]){
      if(Boolean(material.defines.RAIN)===rain)continue;
      if(rain)material.defines.RAIN=true;
      else delete material.defines.RAIN;
      material.needsUpdate=true;
    }
    uniforms.dusk.value=dusk?1:0;
    if(!rain)shadows(dusk);
    uniforms.panorama.value=null;
    building.visible=false;
    probe.update(renderer,scene);
    building.visible=true;
    uniforms.panorama.value=cube.texture;
  }
  light('daylight');
  function preview(on){
    for(const obj of [building,grounds])obj.geometry.setIndex(on ? obj.geometry.preview : null);
  }
  return {scene,light,preview};
}
