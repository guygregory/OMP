// The same 45-second master as the Wicklow Air edit, decoded once for gapless loops.
export function soundtrack(button, getFilm, duration) {
  const Audio = window.AudioContext || window.webkitAudioContext;
  let context, buffer, current, tail, muted=false;
  const level=0.65, attack=0.15;

  function needsGesture(){
    return !muted && context && context.state!=='running';
  }

  function updateButton(){
    button.hidden=!context || !getFilm();
    const audible=!muted && !needsGesture();
    const label=audible?'Mute Wicklow Air':'Enable Wicklow Air';
    button.title=label;
    button.setAttribute('aria-label',label);
    button.querySelector('use').setAttribute('href',audible?'#speaker':'#silent');
  }

  // With sound running, the camera follows the audio clock. While muted or
  // waiting for permission, the performance clock keeps the camera moving.
  function seconds(film,now){
    if(current) return Math.max(0,context.currentTime-current.origin);
    return Math.max(0,(now-film.start)/1000);
  }

  function fade(out,delay){
    const now=context.currentTime;
    const gain=out.gain.gain;
    const from=gain.value;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(from,now);
    gain.linearRampToValueAtTime(from*.25,now+delay*.5);
    gain.linearRampToValueAtTime(0,now+delay);
    out.source.stop(now+delay);
  }

  function stop(delay=.015){
    if(!current)return;
    const film=getFilm();
    if(film?.playing){
      const now=performance.now();
      film.start=now-1000*seconds(film,now);
    }
    fade(current,delay);
    tail=current;
    current=null;
  }

  function sync(){
    updateButton();
    const film=getFilm();
    if(!film?.playing || muted || document.hidden || !buffer || context.state!=='running'){
      stop();
      return;
    }
    if(current)return;
    // End an unfinished fade without a click on a rapid return to Cinematic.
    if(tail){fade(tail,.015);tail=null;}
    const source=context.createBufferSource(), gain=context.createGain();
    source.buffer=buffer;
    source.loop=true;
    source.loopEnd=duration;
    source.connect(gain).connect(context.destination);
    const started=context.currentTime;
    const offset=seconds(film,performance.now());
    gain.gain.setValueAtTime(0,started);
    gain.gain.linearRampToValueAtTime(level,started+attack);
    source.onended=()=>{
      source.disconnect();gain.disconnect();
      if(tail?.source===source)tail=null;
    };
    source.start(started,offset%duration);
    current={source,gain,origin:started-offset};
  }

  function unlock(){
    if(needsGesture())context.resume().catch(()=>updateButton());
  }

  async function load(){
    if(!Audio)return;
    try{
      context=new Audio({latencyHint:'interactive'});
      context.onstatechange=sync;
      const response=await fetch('./assets/wicklow-air.mp3');
      if(!response.ok)throw new Error('Wicklow Air unavailable');
      const decoded=await context.decodeAudioData(await response.arrayBuffer());
      // Some devices resample to 44.1 kHz and round down by one sample.
      // Pad or trim once so every loop has the exact camera track length.
      const samples=Math.round(duration*decoded.sampleRate);
      if(decoded.length===samples)buffer=decoded;
      else{
        buffer=context.createBuffer(decoded.numberOfChannels,samples,decoded.sampleRate);
        for(let i=0;i<decoded.numberOfChannels;i++)buffer.copyToChannel(decoded.getChannelData(i),i);
      }
      sync();
    }catch(error){
      console.warn('Cinematic audio unavailable',error);
      context?.close();
      context=null;
      updateButton();
    }
  }

  button.onclick=()=>{
    muted=!muted && !needsGesture();
    unlock();
    sync();
  };
  // A blocked autoplay attempt must not delay the visual tour. Resume inside
  // a user gesture and calculate the offset only once audio can actually run.
  function gesture(e){
    if(!button.contains(e.target) && getFilm())unlock();
  }
  document.addEventListener('click',gesture,true);
  document.addEventListener('keydown',gesture,true);
  document.addEventListener('visibilitychange',sync);
  load();
  return {sync,seconds,needsGesture,unlock,leave(){
    stop(3);
    updateButton();
  }};
}
