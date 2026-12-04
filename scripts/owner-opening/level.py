# 持ち主の動画の最後（雪山と湖）を水平に直す：時間 t に応じて回転・拡大・位置ずらしを少しずつ入れ、
# 回して空いた左上の空だけを周りの色で埋める（押し引き法）。入力：生の RGB24 4096x2304、出力：生の RGB24 2560x1440。
import sys, math, numpy as np
from PIL import Image, ImageFilter
SW, SH = 4096, 2304
OW, OH = 2560, 1440
FPS = 24.0
ANG, ZOOM = 10.0, 1.15
OFF = (-0.544, -0.507)          # 16x9 の単位で、切り出しの中心のずれ
T0, T1 = 16.0, 19.5             # この間に少しずつ傾きを直す

def smooth(x):
    x = min(1.0, max(0.0, x)); return x * x * (3 - 2 * x)

def pullpush(rgba):
    a = rgba[..., 3:4]
    if a.min() >= 0.999: return rgba[..., :3]
    levels = [(rgba[..., :3] * a, a)]
    while min(levels[-1][1].shape[:2]) > 4:
        c, w = levels[-1]
        h2, w2 = c.shape[0] // 2 * 2, c.shape[1] // 2 * 2
        c = c[:h2, :w2]; w = w[:h2, :w2]
        cs = c.reshape(h2 // 2, 2, w2 // 2, 2, 3).sum((1, 3))
        ws = w.reshape(h2 // 2, 2, w2 // 2, 2, 1).sum((1, 3))
        levels.append((cs, ws))
    col = levels[-1][0] / np.maximum(levels[-1][1], 1e-6)
    for c, w in reversed(levels[:-1]):
        up = np.repeat(np.repeat(col, 2, 0), 2, 1)
        up = np.pad(up, ((0, c.shape[0] - up.shape[0]), (0, c.shape[1] - up.shape[1]), (0, 0)), mode='edge')
        wn = np.clip(w, 0, 1)
        col = np.where(w > 1e-6, c / np.maximum(w, 1e-6), up) * wn + up * (1 - wn)
    return col

def frame(src, t, rng):
    p = smooth((t - T0) / (T1 - T0))
    if p <= 0:
        return np.asarray(src.resize((OW, OH), Image.LANCZOS))
    a = math.radians(ANG * p); s = 1 + (ZOOM - 1) * p
    unit = SW / 16.0
    cx = SW / 2 + OFF[0] * p * unit; cy = SH / 2 + OFF[1] * p * unit
    k = (SW / s) / OW                     # 出力 1px あたりの元の px
    ox, oy = SW / 2, SH / 2
    ca, sa = math.cos(a), math.sin(a)
    # 出力 (u,v) -> 回した絵の座標 R -> 元の座標 S
    # R = (cx + (u-OW/2)k, cy + (v-OH/2)k);  S = O + (dx ca - dy sa, dx sa + dy ca)
    bx = cx - OW / 2 * k - ox; by = cy - OH / 2 * k - oy
    A = (k * ca, -k * sa, ox + bx * ca - by * sa,
         k * sa,  k * ca, oy + bx * sa + by * ca)
    out = src.convert('RGBA').transform((OW, OH), Image.AFFINE, A, resample=Image.BICUBIC, fillcolor=(0, 0, 0, 0))
    arr = np.asarray(out, dtype=np.float32) / 255.0
    al = arr[..., 3]
    if al.min() < 0.999:
        filled = pullpush(arr)
        # 押し引きの継ぎ目（四角い段）が出ないよう、埋めた色をなめらかにぼかす（空なので細部は要らない）
        small = Image.fromarray((np.clip(filled, 0, 1) * 255).astype(np.uint8)).resize((OW // 8, OH // 8), Image.BILINEAR)
        small = small.filter(ImageFilter.GaussianBlur(6))
        filled = np.asarray(small.resize((OW, OH), Image.BICUBIC), dtype=np.float32) / 255.0
        # 境目を 24px かけて混ぜる（穴を少し広げた柔らかい重み）
        hole = Image.fromarray(((1 - al) * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(12))
        w = np.maximum(np.asarray(hole, dtype=np.float32) / 255.0, 1 - al)[..., None]
        # 埋めた所に、元の画面と同じくらいの細かいざらつきを少し足す
        noise = rng.normal(0, 0.006, filled.shape).astype(np.float32)
        filled = filled + noise
        base = arr[..., :3] * al[..., None] + filled * (1 - al[..., None])
        rgb = base * (1 - w) + filled * w
    else:
        rgb = arr[..., :3]
    return (np.clip(rgb, 0, 1) * 255 + 0.5).astype(np.uint8)

if __name__ == '__main__':
    mode = sys.argv[1]
    rng = np.random.default_rng(7)
    if mode == 'still':
        img = Image.open(sys.argv[2]).convert('RGB'); t = float(sys.argv[3])
        if img.size != (SW, SH): img = img.resize((SW, SH), Image.LANCZOS)
        Image.fromarray(frame(img, t, rng)).save(sys.argv[4])
    else:  # stream
        n = SW * SH * 3; i = 0
        inp = sys.stdin.buffer; outp = sys.stdout.buffer
        while True:
            buf = inp.read(n)
            if len(buf) < n: break
            img = Image.frombuffer('RGB', (SW, SH), buf, 'raw', 'RGB', 0, 1)
            outp.write(frame(img, i / FPS, rng).tobytes()); i += 1
            if i % 48 == 0: print(f'{i} frames', file=sys.stderr, flush=True)
