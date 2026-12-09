"""以同一坐标系度量两张已抠好的 RGBA 图，输出轮廓、边距和可选标志点误差。"""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

def crop_subject(path, threshold):
    """保留完整透明轮廓，拒绝无透明度的截图与空蒙版。"""
    image = Image.open(path).convert("RGBA")
    alpha = image.getchannel("A").point(lambda value: 255 if value >= threshold else 0)
    box = alpha.getbbox()
    if box is None or alpha.getextrema()[0] == 255:
        raise ValueError(f"{path} 需要可分离的角色透明通道")
    return image.crop(box)

def normalized(image, height, width):
    """仅作等比缩放和平移，按角色高度及包围盒水平中心对齐。"""
    size = (max(1, round(image.width * height / image.height)), height)
    if size[0] > width:
        raise ValueError("共用画幅过窄，会裁掉轮廓")
    canvas = Image.new("RGBA", (width, height))
    canvas.paste(image.resize(size, Image.Resampling.LANCZOS), ((width-size[0])//2, 0))
    return canvas

def compare(reference, capture, threshold=128, visible=(0, 1), landmarks=None):
    """对相同画幅的有效区域计算交并比、双向轮廓距离及人工标注误差。"""
    if reference.size != capture.size or not 0 <= visible[0] < visible[1] <= 1:
        raise ValueError("需相同画幅及合法的可见高度区间")
    ref = np.array(reference.getchannel("A")) >= threshold
    got = np.array(capture.getchannel("A")) >= threshold
    rows = np.arange(ref.shape[0])[:, None]
    valid = (rows >= round(visible[0]*len(rows))) & (rows < round(visible[1]*len(rows)))
    edges = [m ^ ndimage.binary_erosion(m) for m in (ref, got)]
    a, b = [e & valid for e in edges]
    if not a.any() or not b.any():
        raise ValueError("选区内至少一张图的轮廓为空")
    distances = np.r_[ndimage.distance_transform_edt(~b)[a], ndimage.distance_transform_edt(~a)[b]]
    metrics = {"iou": float((ref & got & valid).sum()/((ref | got) & valid).sum()),
               "meanEdgePx": float(distances.mean()), "p95EdgePx": float(np.percentile(distances, 95))}
    if landmarks:
        errors = {}
        for name, (start, end) in landmarks.items():
            points = np.asarray([start, end], dtype=float)
            if points.shape != (2, 2) or not np.isfinite(points).all():
                raise ValueError(f"无效标志点 {name}")
            errors[name] = float(np.linalg.norm(points[0]-points[1]))
        metrics["landmarkPx"] = errors
        metrics["meanLandmarkPx"] = float(np.mean(list(errors.values())))
    overlay = np.zeros((*ref.shape, 3), dtype="uint8")
    overlay[:] = (23, 35, 42)
    overlay[ref & got & valid] = (51, 68, 74)
    overlay[a] = (89, 220, 203)
    overlay[b] = (255, 172, 109)
    overlay[a & b] = (250, 238, 203)
    return metrics, Image.fromarray(overlay)

def main():
    """从命令行生成一轮检查的 JSON 数据和轮廓叠图。"""
    p = argparse.ArgumentParser(description=__doc__)
    for name in ("reference", "capture", "output"):
        p.add_argument(name, type=Path)
    p.add_argument("--height", type=int, default=480)
    p.add_argument("--width", type=int)
    p.add_argument("--threshold", type=int, default=128)
    p.add_argument("--visible", nargs=2, type=float, default=(0, 1))
    p.add_argument("--landmarks", type=Path)
    args = p.parse_args()
    if args.height < 1 or not 1 <= args.threshold <= 255:
        p.error("检查高度和透明阈值")
    cropped = [crop_subject(path, args.threshold) for path in (args.reference, args.capture)]
    width = args.width or max(2 + round(im.width * args.height/im.height) for im in cropped)
    images = [normalized(im, args.height, width) for im in cropped]
    marks = json.loads(args.landmarks.read_text()) if args.landmarks else None
    metrics, overlay = compare(*images, args.threshold, args.visible, marks)
    args.output.mkdir(parents=True, exist_ok=True)
    for im, name in zip(images, ("reference", "capture")):
        im.save(args.output / (name + ".png"))
    overlay.save(args.output/"outline.png")
    metadata = dict(height=args.height, width=width, threshold=args.threshold, visible=args.visible, **metrics)
    (args.output/"metrics.json").write_text(json.dumps(metadata, ensure_ascii=False, indent=2)+"\n")
    print(json.dumps(metadata, ensure_ascii=False))

if __name__ == "__main__":
    main()
