"""One Microsoft Place  /  Exterior short film
A reproducible, local finish for HD output from native and supersampled AgX images.
Run python finish.py --help or read the accompanying instructions.
"""
from __future__ import annotations
import argparse
import json
import os
import subprocess
import sys
import time
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
FONT = ROOT / 'Assets' / 'Fonts'
WAVE = ROOT / 'Assets' / 'Audio' / 'Soundtrack.wav'
TITLE = 'One Microsoft Place'
LOCATION = 'Leopardstown, Dublin'
W, H, FPS = 1920, 1080, 24
RANGES = ((1, 180), (181, 300), (301, 420), (421, 540),
          (541, 660), (661, 780), (781, 900), (901, 1080))
NAMES = ('Over the canopy', 'South County approach', 'The arrival court',
         'Rainscreen & glass', 'The garden edge', 'Roof garden',
         'Racecourse elevation', TITLE)
# The two opening lines share a left edge. Sizes and tracking are in HD pixels.
TYPES = ((TITLE, 'Light', 68, 0.75, 851),
         (LOCATION, 'Regular', 29, 1.7, 907))
X_TITLE = 132

cv2.setNumThreads(1)
cv2.ocl.setUseOpenCL(False)


def shot_at(frame):
    return next(i for i, (s, e) in enumerate(RANGES, 1) if s <= frame <= e)


def source_image(path):
    plate = cv2.imread(str(path), cv2.IMREAD_UNCHANGED)
    if plate is not None and plate.shape == (1620, 2880, 3):
        from reduce import resolve
        return resolve(plate)
    if plate is None or plate.shape != (H, W, 3) or plate.dtype != np.uint16:
        raise ValueError(f'Expected an RGB 16-bit full HD PNG in {path}')
    return plate


def luma(image):
    return cv2.transform(image, np.array([[.0722, .7152, .2126]], np.float32))


def smooth(v):
    v = np.clip(v, 0., 1.)
    return v * v * (3. - 2. * v)


@lru_cache(1)
def optics():
    y, x = np.ogrid[0:H, 0:W]
    y = y.astype(np.float32)
    x = x.astype(np.float32)
    radius = ((y - .5*H)/H)**2 + ((x - .5*W)/W)**2
    vignette = 1.008 - .025 * radius - .275 * radius**2
    # Broad feather beneath the opening title preserves the shadows in the trees.
    scrim = .495 * smooth((y-565)/295) * smooth((1260-x)/608)
    return vignette, scrim.astype(np.float32)


def soft_highlights(y):
    quarter = cv2.resize(y, (W//4, H//4), interpolation=cv2.INTER_AREA)
    warm = np.maximum(quarter-.717, 0)
    halo = .054*cv2.GaussianBlur(warm, (0, 0), 3.45)
    halo += .033*cv2.GaussianBlur(warm, (0, 0), 13.0)
    return cv2.resize(halo, (W, H), interpolation=cv2.INTER_LINEAR)


def grade(plate, shot):
    """Display-referred polish. Input is uint16 BGR with Blender's view applied."""
    image = plate.astype(np.float32) * (1 / 65535.)
    y = luma(image)
    b, g, r = cv2.split(image)
    # Keep green glass distinct from directly lit foliage and muted grass tones.
    foliage = np.clip((g-r+.014)*14., 0, 1) * np.clip((g-b-.012)*6.8, 0, 1)
    yellow = foliage * (g-b)
    r -= .082 * yellow
    g -= .047 * yellow
    b += .236 * yellow

    # Match exposures under the changing direction of the sun. This curve
    # holds charcoal in the substructure and keeps the cladding luminous.
    light = (.009, .012, .018, .010, .012, .003, .012, .006)[shot-1]
    afternoon = (0., 0., 0., 0., .11, .63, .89, 1.)[shot-1]
    mid = 4 * y * (1-y)
    shoulder = smooth((y-.52)/.48)
    toe = smooth((.20-y)/.20)
    contrast = (.056 * (y-.34) + light) * mid + toe*.012 - shoulder*.013
    # Small-radius local contrast on diffuse detail, with an edge limiter.
    detail = y - cv2.GaussianBlur(y, (0, 0), .92)
    acuity = np.clip(detail, -.090, .090)*.133
    glow = soft_highlights(y)
    common = contrast + acuity + glow
    opening_sky = smooth((y-.30)/.45) * (1 - shoulder)
    cool = (b-r) * .029
    r += common + .012*opening_sky + (.010*afternoon + .002)*mid - .002*toe
    g += common + .003*mid + .57*cool
    b += common + .003*toe - (.008+.008*afternoon)*opening_sky - .002*mid
    image = cv2.merge((b, g, r))
    image *= optics()[0][:, :, None]
    return np.clip(image, 0., 1., out=image)


@lru_cache(1)
def typography():
    ss = 4
    surface = Image.new('L', (W*ss, H*ss), 0)
    draw = ImageDraw.Draw(surface)
    for text, weight, size, spacing, baseline in TYPES:
        font = ImageFont.truetype(str(FONT / f'Lato-{weight}.ttf'), size*ss)
        x = X_TITLE * ss - font.getbbox(text[0], anchor='ls')[0]
        for i, char in enumerate(text):
            # Advance to the next glyph with the font's own pair adjustment.
            pair = text[i:i+2]
            draw.text((round(x), baseline*ss), char, 255, font=font, anchor='ls',
                      stroke_width=1 if weight == 'Light' else 0)
            x += font.getlength(pair) - font.getlength(pair[1:]) + spacing*ss
    mask = np.asarray(surface.resize((W, H), Image.Resampling.LANCZOS),
                      dtype=np.float32) / 255.
    shadow = cv2.GaussianBlur(mask, (0, 0), 3.4)
    return mask, np.roll(shadow, 2, axis=0)


def composite(plate, frame, titles=True, fades=True):
    """Add a single title and two brief transitions. No dissolves between shots."""
    img = grade(plate, shot_at(frame))
    if titles and 14 < frame < 136:
        a = np.float32(smooth((frame-14)/20.) * smooth((136-frame)/28.))
        ink, shadow = typography()
        img *= (1 - a * (optics()[1]+.45*shadow))[:, :, None]
        mask = (ink*a)[:, :, None].astype(np.float32)
        img = img*(1-mask) + mask*np.array([.970, .987, .996], np.float32)
    if fades and (frame < 13 or frame > 1038):
        img *= float(smooth((frame-1)/12.) * smooth((1079-frame)/41.))
    return np.clip(img*65535.+.5, 0., 65535.).astype('<u2')


@lru_cache(1)
def pixel_grid():
    x, y = np.meshgrid(np.arange(W, dtype=np.float32),
                       np.arange(H, dtype=np.float32))
    return cv2.merge((x, y))


@lru_cache(1)
def flow_estimator():
    # Compute correspondence at half resolution with patches on a 3 px grid.
    # Input is full resolution. OpenCV upsamples to native pixel coordinates.
    estimator = cv2.DISOpticalFlow.create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    estimator.setFinestScale(1)
    estimator.setPatchStride(3)
    estimator.setGradientDescentIterations(18)
    estimator.setVariationalRefinementIterations(3)
    return estimator


def proxy(image):
    return cv2.convertScaleAbs(luma(image), alpha=1/257.)


def neighbour(reference, gray, other, othergray):
    """Noise reduction only. Reject changes in occlusion, glints and contrast."""
    flow = flow_estimator().calc(gray, othergray, None)
    warped = cv2.remap(other, pixel_grid()+flow, None, cv2.INTER_CUBIC,
                       borderMode=cv2.BORDER_REPLICATE)
    absolute = cv2.absdiff(reference, warped)
    difference = luma(absolute).astype(np.float32) / 65535.
    nearby = cv2.GaussianBlur(difference, (7, 7), 1.35)
    # Resolve sky, leaf and edge detail without carrying over silhouettes.
    weight = .316 * smooth((.094-difference)/.086) * smooth((.085-nearby)/.068)
    weight *= smooth((.135-np.max(absolute, axis=2).astype(np.float32)/65535.)/.114)
    return cv2.merge(tuple((b.astype(np.float32)-a)*weight
                           for a, b in zip(cv2.split(reference), cv2.split(warped))))


def clean_frame(plates, gray, frame):
    im = plates[frame]
    out = im.astype(np.float32)
    for n in (frame-1, frame+1):
        if n in plates and shot_at(n) == shot_at(frame):
            out += neighbour(im, gray[frame], plates[n], gray[n])
    return np.clip(out+.5, 0, 65535).astype(np.uint16)


def path_for_frame(folder, f):
    for prefix in ('OMP_', 'f', ''):
        p = folder / f'{prefix}{f:04d}.png'
        if p.is_file():
            return p
    raise FileNotFoundError(f'No 16-bit camera plate for frame {f} in {folder}')


def render_frames(folder, start, end, temporal=True):
    """One independent camera render per output frame. Never interpolate time."""
    plates = {}
    gray = {}
    for f in range(start, end+1):
        cut_in, cut_out = RANGES[shot_at(f)-1]
        for k in list(plates):
            if k < f-1 or k < cut_in:
                del plates[k]
                gray.pop(k, None)
        for k in range(max(cut_in, f-int(temporal)), min(cut_out, f+int(temporal))+1):
            if k not in plates:
                plates[k] = source_image(path_for_frame(folder, k))
                if temporal:
                    gray[k] = proxy(plates[k])
        yield f, clean_frame(plates, gray, f) if temporal else plates[f]



# The video master is full HD, square pixels, 10-bit 4:2:2, Rec.709 limited range.
# The view transform is already baked into each PNG. Do not apply a second OETF.
COLOUR = ['-color_primaries', 'bt709', '-color_trc', 'bt709',
          '-colorspace', 'bt709', '-color_range', 'tv', '-chroma_sample_location', 'left']
TO_709 = ('format=gbrp16le,zscale=matrixin=gbr:matrix=709:rangein=full:'
          'range=limited:chromal=left:dither=error_diffusion,format=yuv422p10le,setsar=1,'
          'setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709')
TO_WEB = ('zscale=matrixin=709:matrix=709:rangein=limited:range=limited:'
          'chromalin=left:chromal=left:filter=spline36:dither=error_diffusion,format=yuv420p')
FF = ['ffmpeg', '-nostdin', '-hide_banner', '-loglevel', 'error', '-y']
BASE = 'One_Microsoft_Place'


def check_file(movie, count, sound=False):
    data = json.loads(subprocess.check_output(
        ['ffprobe', '-v', 'error', '-show_format', '-show_streams', '-of', 'json', str(movie)]))
    video = next(t for t in data['streams'] if t['codec_type'] == 'video')
    if ((video.get('width'), video.get('height')) != (W, H)
        or int(video.get('nb_frames', -1)) != count
        or video.get('r_frame_rate') != '24/1'
        or abs(float(video['duration'])-count/FPS) > .0001
        or any(video.get(k) != 'bt709' for k in
               ('color_space', 'color_primaries', 'color_transfer'))):
        raise ValueError(f'Check image format or length in {movie}')
    if sound:
        audio = next(t for t in data['streams'] if t['codec_type'] == 'audio')
        if (audio['channels'] != 2 or int(audio['sample_rate']) != 48000
            or abs(float(audio['duration'])-45.) > .002):
            raise ValueError(f'Check soundtrack in {movie}')
        if 'openstreetmap.org/copyright' not in data['format']['tags'].get('comment', ''):
            raise ValueError(f'Check metadata in {movie}')


def prores_command(path, threads):
    return [*FF, '-filter_threads', '1', '-f', 'rawvideo', '-pixel_format', 'bgr48le',
            '-video_size', f'{W}x{H}', '-framerate', str(FPS), '-i', 'pipe:0',
            '-an', '-vf', TO_709, '-threads', str(threads), '-c:v', 'prores_ks',
            '-profile:v', 'hq', '-pix_fmt', 'yuv422p10le', *COLOUR,
            '-bsf:v', 'prores_metadata=color_primaries=bt709:color_trc=bt709:colorspace=bt709',
            '-movflags', '+write_colr', '-video_track_timescale', '24000', str(path)]


def encode(path, picture, length, threads):
    temp = path.with_suffix('.pending.mov')
    tc = time.perf_counter()
    with subprocess.Popen(prores_command(temp, threads), stdin=subprocess.PIPE) as ffmpeg:
        try:
            for n, (f, frame) in enumerate(picture, 1):
                ffmpeg.stdin.write(memoryview(np.ascontiguousarray(frame)).cast('B'))
                if n % 12 == 0 or n == 1 or n == length:
                    print(f'Frame {f:04d}   {n}/{length}   {time.perf_counter()-tc:.1f} s',
                          flush=True)
        finally:
            ffmpeg.stdin.close()
        if ffmpeg.wait():
            raise RuntimeError(f'FFmpeg exited with status {ffmpeg.returncode}')
    check_file(temp, length)
    temp.replace(path)


def assemble(work, output, threads):
    """Concatenate shots on exact frame boundaries and attach the digital notices."""
    output.mkdir(parents=True, exist_ok=True)
    manifest = work / 'sequence.ffconcat'
    lines = ['ffconcat version 1.0']
    for n, (lo, hi) in enumerate(RANGES, 1):
        name = f'camera_{n:02d}.mov'
        check_file(work / name, hi-lo+1)
        lines.append('file '+name)
    manifest.write_text('\n'.join(lines)+'\n', encoding='utf-8')
    description = (ROOT / 'Publication_Credits.txt').read_text(encoding='utf-8').strip()
    description += '\n\nOriginal instrumental score created in ElevenLabs Music v2.5.'
    metadata = ['-map_metadata', '-1', '-map_chapters', '-1',
                '-metadata', 'title='+TITLE, '-metadata', 'comment='+description,
                '-metadata', 'description='+LOCATION+'  |  Exterior architectural visualisation',
                '-metadata:s:v:0', 'handler_name=One Microsoft Place',
                '-metadata:s:a:0', 'handler_name=Original instrumental score',
                '-movflags', '+faststart+write_colr', '-video_track_timescale', '24000']
    master = output / (BASE+'_Master.mov')
    temp = master.with_suffix('.pending.mov')
    subprocess.run([*FF, '-f', 'concat', '-safe', '1', '-i', str(manifest),
                    '-i', str(WAVE), '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy',
                    '-c:a', 'pcm_s24le', '-ar', '48000', '-ac', '2',
                    *metadata, str(temp)], check=True)
    check_file(temp, 1080, sound=True)
    temp.replace(master)
    print('Master complete', master, flush=True)

    share = output / (BASE+'.mp4')
    temp = share.with_suffix('.pending.mp4')
    keys = ','.join(str((a-1)/FPS) for a,b in RANGES)
    subprocess.run([*FF, '-threads', str(threads), '-filter_threads', '1', '-i', str(master),
                    '-map', '0:v:0', '-map', '0:a:0', '-vf', TO_WEB, '-c:v', 'libx264',
                    '-pix_fmt', 'yuv420p', '-preset', 'slow', '-crf', '15', '-profile:v', 'high',
                    '-level:v', '4.1', '-maxrate', '46M', '-bufsize', '56M',
                    '-threads', str(threads), '-g', '96', '-force_key_frames', keys,
                    '-x264-params', 'aq-mode=3:aq-strength=0.84', *COLOUR,
                    '-c:a', 'aac', '-b:a', '320k', '-ar', '48000', *metadata, str(temp)], check=True)
    check_file(temp, 1080, sound=True)
    temp.replace(share)
    print('Viewing copy complete', share, flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--frames', type=Path, default=ROOT / 'Renders', help='Blender 16-bit RGB plates')
    parser.add_argument('--work', type=Path, default=ROOT / 'Intermediates', help='ProRes shot storage')
    parser.add_argument('--output', type=Path, default=ROOT / 'Film')
    parser.add_argument('--threads', type=int, default=4, help='FFmpeg video threads')
    parser.add_argument('--no-temporal', action='store_true', help='Exclude adjacent frames from denoising')
    parser.add_argument('--no-title', action='store_true', help='Remove the opening title')
    parser.add_argument('--no-fades', action='store_true', help='Remove opening and closing fades')
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--shot', choices=range(1,9), type=int, help='Finish a single numbered shot')
    mode.add_argument('--assemble', action='store_true', help='Join existing shots, add music and encode')
    mode.add_argument('--still', type=int, help='Export one clean graded image from frame 1 to 1080')
    opt = parser.parse_args()
    if opt.still is not None:
        if not 1 <= opt.still <= 1080:
            parser.error('Still number must be in the range 1 to 1080')
        opt.output.mkdir(parents=True, exist_ok=True)
        f, im = next(render_frames(opt.frames, opt.still, opt.still, not opt.no_temporal))
        path = opt.output / f'OMP_{f:04d}.png'
        if path.resolve() == path_for_frame(opt.frames, f).resolve():
            parser.error('Choose an output folder separate from camera plates')
        if not cv2.imwrite(str(path), composite(im, f, False, False)):
            raise RuntimeError(f'Could not write {path}')
        print(path)
        return

    if not opt.assemble:
        opt.work.mkdir(parents=True, exist_ok=True)
        for i, (start, end) in enumerate(RANGES, 1):
            if opt.shot and i != opt.shot:
                continue
            print(f'Camera {i}   {NAMES[i-1]}', flush=True)
            source = render_frames(opt.frames, start, end, not opt.no_temporal)
            film = ((f, composite(a, f, not opt.no_title, not opt.no_fades)) for f, a in source)
            encode(opt.work / f'camera_{i:02d}.mov', film, end-start+1, opt.threads)
    if not opt.shot:
        assemble(opt.work, opt.output, opt.threads)


if __name__ == '__main__':
    main()
