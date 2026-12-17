"""Optional background render with the production sampling schedule.
Blender 4.3.2. Run with the scene open and pass arguments after --.
"""
import argparse
import json
from pathlib import Path
import struct
import sys
import time
import bpy


def completed(path, percent):
    if not path.exists():
        return False
    with path.open('rb') as f:
        header = f.read(26)
        if (header[:8] != b'\x89PNG\r\n\x1a\n' or
                struct.unpack('>IIBB', header[16:]) != (1920*percent//100, 1080*percent//100, 16, 2)):
            raise RuntimeError(f'Check the existing image {path}')
        f.seek(-12, 2)
        if f.read()[4:8] != b'IEND':
            raise RuntimeError(f'Check the end of {path}')
    return True


def render():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--start', type=int, default=1)
    p.add_argument('--end', type=int, default=1080)
    p.add_argument('--folder', type=Path, default=Path(bpy.data.filepath).parent / 'Renders')
    p.add_argument('--samples', type=int, default=None, help='Override all sample caps')
    p.add_argument('--native', action='store_true', help='Use 1920 × 1080 for every camera')
    p.add_argument('--check', action='store_true', help='Report the schedule without rendering')
    args = p.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    if not 1 <= args.start <= args.end <= 1080:
        p.error('The frame range must fall within 1 through 1080.')
    if args.samples is not None and args.samples <= 0:
        p.error('Supply a positive sample count.')
    if not bpy.app.background:
        raise RuntimeError('Please run this script in a background session.')
    settings = Path(__file__).with_name('sampling.json')
    data = json.loads(settings.read_text(encoding='utf-8'))
    entries = sorted((int(s), values) for s,values in data.items())
    scene = bpy.context.scene
    r = scene.render
    cycles = scene.cycles
    r.engine = 'CYCLES'
    r.use_motion_blur = True
    r.use_sequencer = False
    r.use_persistent_data = True
    r.resolution_percentage = 100
    r.resolution_x, r.resolution_y = 1920, 1080
    r.image_settings.file_format = 'PNG'
    r.image_settings.color_mode = 'RGB'
    r.image_settings.color_depth = '16'
    r.image_settings.compression = 15
    cycles.device = 'CPU'
    cycles.use_adaptive_sampling = True
    cycles.use_denoising = True
    if not args.check:
        args.folder.mkdir(exist_ok=True, parents=True)
    for f in range(args.start, args.end+1):
        cut, settings = next(pair for pair in reversed(entries) if f >= pair[0])
        cap, minimum, threshold = settings[:3]
        percent = 100 if args.native or len(settings) == 3 else int(settings[3])
        if percent not in (100, 150):
            raise ValueError(f'Check the resolution for frame {cut}')
        r.resolution_percentage = percent
        cycles.denoising_prefilter = 'ACCURATE' if percent == 150 else 'FAST'
        if args.check and f not in (cut, args.start):
            continue
        final = args.folder / f'OMP_{f:04d}.png'
        if not args.check and completed(final, percent):
            print(f'Skipping completed frame {f}', flush=True)
            continue
        scene.frame_set(f)
        cycles.samples = args.samples or cap
        cycles.adaptive_min_samples = min(cycles.samples, minimum)
        cycles.adaptive_threshold = threshold
        print(f'Frame {f}   {scene.camera.name}   {cycles.samples} samples maximum   {percent}%', flush=True)
        if args.check:
            continue
        temp = final.with_suffix('.pending.png')
        start = time.time()
        r.filepath = str(temp.resolve())
        bpy.ops.render.render(write_still=True)
        if not completed(temp, percent):
            raise RuntimeError(f'Missing file {temp}')
        temp.replace(final)
        print(f'Wrote {final} in {time.time()-start:.1f} s', flush=True)


if __name__ == '__main__':
    render()

