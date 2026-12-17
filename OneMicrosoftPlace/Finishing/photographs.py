"""Optional 4K stills from the Blender cameras.
Run with Blender to render, then ordinary Python to grade. See README.md.
"""
from pathlib import Path
import argparse
import json
import struct
import sys
import zlib

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
IMAGES = json.loads((HERE / 'photographs.json').read_text(encoding='utf-8'))
PLATES = ROOT / 'Photo_plates'
DEST = ROOT / 'Photographs'
IN_BLENDER = 'bpy' in sys.modules
W, H = 3840, 2160


def options():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--only', nargs='+', choices=[i[0] for i in IMAGES])
    p.add_argument('--plates', type=Path, default=PLATES)
    p.add_argument('--dest', type=Path, default=DEST)
    p.add_argument('--samples', type=int, default=56)
    if IN_BLENDER:
        argv = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
        return p.parse_args(argv)
    return p.parse_args()


def check_file(p):
    with p.open('rb') as f:
        header = f.read(26)
        if (header[:8] != b'\x89PNG\r\n\x1a\n' or
                struct.unpack('>IIBB', header[16:]) != (W, H, 16, 2)):
            raise RuntimeError(f'Check the 16-bit UHD image at {p}')
        f.seek(-12, 2)
        if f.read()[4:8] != b'IEND':
            raise RuntimeError(f'Incomplete PNG at {p}')


def render(opt, selected):
    import bpy
    import time
    if not bpy.app.background:
        raise RuntimeError('Use Blender in background mode for the stills.')
    s = bpy.context.scene
    r = s.render
    r.engine = 'CYCLES'
    r.resolution_x, r.resolution_y = W, H
    r.resolution_percentage = 100
    r.use_motion_blur = False
    r.use_sequencer = False
    r.use_border = False
    r.use_persistent_data = True
    r.image_settings.file_format = 'PNG'
    r.image_settings.color_mode = 'RGB'
    r.image_settings.color_depth = '16'
    r.image_settings.compression = 18
    c = s.cycles
    c.device = 'CPU'
    c.use_adaptive_sampling = True
    c.adaptive_min_samples = min(opt.samples, 12)
    c.adaptive_threshold = .039
    c.samples = opt.samples
    c.use_denoising = True
    c.denoising_prefilter = 'ACCURATE'

    # Keep camera bindings in memory and take manual control in this
    # background session only. The open .blend file is never written.
    markers = sorted([(m.frame, m.camera) for m in s.timeline_markers if m.camera])
    s.timeline_markers.clear()
    opt.plates.mkdir(exist_ok=True, parents=True)
    for code, frame, name in selected:
        out = (opt.plates / (code + '.png')).resolve()
        if out.exists():
            check_file(out)
            print('Skipping', out.name, flush=True)
            continue
        if code.isdigit():
            camera = next(m[1] for m in reversed(markers) if m[0] <= frame)
        else:
            camera = next(o for o in s.objects if o.type == 'CAMERA'
                          and o.name.startswith(code+'   '))
        s.frame_set(frame)
        s.camera = camera
        bpy.context.view_layer.update()
        start = time.perf_counter()
        print('Photograph', code, name, frame, camera.name, flush=True)
        temp = out.with_suffix('.pending.png')
        r.filepath = str(temp)
        bpy.ops.render.render(write_still=True)
        check_file(temp)
        temp.replace(out)
        print('Finished photograph', code, 'in', round(time.perf_counter()-start, 1),
              'seconds', flush=True)


def png_tags(path, title):
    def chunk(label, value):
        return (struct.pack('!I', len(value)) + label + value
                + struct.pack('!I', zlib.crc32(label+value) & 0xffffffff))

    def text(label, message):
        return chunk(b'iTXt', label.encode() + b'\x00'*5 + message.encode('utf-8'))

    data = path.read_bytes()
    # OpenCV writes the RGB data directly after IHDR.
    if data[12:16] != b'IHDR' or data[37:41] != b'IDAT':
        raise RuntimeError('Check PNG writer')
    tags = chunk(b'sRGB', b'\0')
    tags += chunk(b'pHYs', struct.pack('!IIB', 11811, 11811, 1))
    tags += text('Title', title)
    tags += text('Description', 'Independent 3D visualisation. Rendered in Blender Cycles.')
    tags += text('Copyright', (ROOT / 'Publication_Credits.txt').read_text(encoding='utf-8'))
    path.write_bytes(data[:33]+tags+data[33:])


def finish_photographs(opt, selected):
    sys.path.insert(0, str(HERE))
    import cv2
    import numpy as np
    from PIL import Image, ImageCms
    import finish
    finish.H, finish.W = H, W
    finish.optics.cache_clear()
    icc = ImageCms.ImageCmsProfile(ImageCms.createProfile('sRGB')).tobytes()
    (opt.dest / 'PNG').mkdir(parents=True, exist_ok=True)
    (opt.dest / 'JPEG').mkdir(parents=True, exist_ok=True)
    for code, frame, name in selected:
        plate = opt.plates / (code+'.png')
        check_file(plate)
        title = 'One Microsoft Place, Leopardstown, Dublin. '+name+'.'
        stem = code+'_'+name.replace(' ', '_')
        raw = cv2.imread(str(plate), cv2.IMREAD_UNCHANGED)
        pic = finish.composite(raw, frame, False, False)
        del raw
        out = opt.dest / 'PNG' / (stem+'.png')
        temp = out.with_suffix('.pending.png')
        if not cv2.imwrite(str(temp), pic, [cv2.IMWRITE_PNG_COMPRESSION, 4]):
            raise RuntimeError('PNG could not be saved')
        png_tags(temp, title)
        check_file(temp)
        if not np.array_equal(cv2.imread(str(temp), -1), pic):
            raise RuntimeError('Image data changed while writing the PNG')
        temp.replace(out)
        rgb = np.rint(pic[:, :, ::-1].astype(np.float32)/257.).astype(np.uint8)
        jpg = Image.fromarray(rgb)
        exif = Image.Exif()
        exif[270] = (title+' Independent architectural visualisation. '
                     'Map data © OpenStreetMap contributors. '
                     'https://www.openstreetmap.org/copyright . See Publication_Credits.txt.')
        exif[305] = 'Blender Cycles'
        jpg.save(opt.dest / 'JPEG' / (stem+'.jpg'), quality=98, subsampling=0,
                 optimize=True, icc_profile=icc, dpi=(300, 300), exif=exif)
        print(stem, flush=True)
    (opt.dest / 'Publication_Credits.txt').write_bytes((ROOT / 'Publication_Credits.txt').read_bytes())


if __name__ == '__main__':
    opt = options()
    selected = [row for row in IMAGES if opt.only is None or row[0] in opt.only]
    if IN_BLENDER:
        render(opt, selected)
    else:
        finish_photographs(opt, selected)
