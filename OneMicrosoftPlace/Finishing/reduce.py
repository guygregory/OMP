"""Resolve the sign detail shot to HD, using a separable Lanczos-2 filter."""
import numpy as np


def filter_axis(data, axis):
    scale = 1.5
    old = data.shape[axis]
    count = round(old/scale)
    # Sample at pixel centres, with a two-pixel radius in the final image.
    pos = (np.arange(count, dtype='float64')+.5)*scale-.5
    base = np.floor(pos).astype('int32')
    ix = base[:, None]+np.arange(-2, 4)
    x = (ix-pos[:, None])/scale
    w = np.sinc(x)*np.sinc(x*.5)
    w = (w/w.sum(axis=1, keepdims=True)).astype('float32')
    ix = np.clip(ix, 0, old-1)
    target = tuple(count if k == axis else sz for k, sz in enumerate(data.shape))
    out = np.zeros(target, dtype='float32')
    if axis == 1:
        for j in range(6):
            out += data[:, ix[:, j], :]*w[:, j][None, :, None]
    else:
        for j in range(6):
            out += data[ix[:, j], :, :]*w[:, j][:, None, None]
    return out


def resolve(plate):
    if plate.shape != (1620, 2880, 3) or plate.dtype != np.uint16:
        raise ValueError('Expected RGB 16-bit PNG at 2880 × 1620')
    scaled = plate.astype('float32')*(1./65535)
    scaled = filter_axis(filter_axis(scaled, 0), 1)
    return np.clip(scaled*65535.+.5, 0, 65535).astype(np.uint16)
