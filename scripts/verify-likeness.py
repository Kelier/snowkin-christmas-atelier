"""校验 20 款实际浏览器截图在各自图鉴画幅中的形状和指定局部外观。"""
import importlib.util
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import binary_erosion

ROOT = Path(__file__).resolve().parents[1]
SKILL = ROOT / "art/character-likeness-review/scripts/compare.py"
SPEC = importlib.util.spec_from_file_location("character_compare", SKILL)
METRIC = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(METRIC)
HEIGHT, WIDTH = 480, 760
BACKGROUND = np.array([22, 35, 44])

def extract(path):
    """从校验页面的实色底提取透明角色，保留四肢之间的空隙。"""
    image = Image.open(path).convert("RGB")
    diff = abs(np.asarray(image, dtype="int16") - BACKGROUND).max(axis=2)
    mask = diff > 10
    mask[:5] = mask[-5:] = False
    mask[:, :5] = mask[:, -5:] = False
    image.putalpha(Image.fromarray((mask * 255).astype("uint8")))
    box = image.getchannel("A").getbbox()
    if box is None:
        raise ValueError(f"{path} 未绘制角色")
    return image.crop(box)

def sample(kind, config, path):
    """使用相同的裁切与高度，对单只角色量测轮廓、边界及指定局部的 RGB 差异。"""
    reference = ROOT/"public/portraits"/config["reference"]
    target = METRIC.normalized(METRIC.crop_subject(reference, 128), HEIGHT, WIDTH)
    frame = METRIC.normalized(extract(path), HEIGHT, WIDTH)
    values, overlay = METRIC.compare(target, frame, visible=(0,config["visible"]))
    a, b = np.asarray(target).astype(float), np.asarray(frame).astype(float)
    # 采样框随正交画幅解释；独立局部检查同时考虑局部形状缺失与材质色差。
    x, y, w, h = config["patch"]
    xs = slice(round(WIDTH/2+(x-120)*3),round(WIDTH/2+(x+w-120)*3))
    ys = slice(round(y*3),round((y+h)*3))
    a,b = a[ys,xs],b[ys,xs]
    mask = binary_erosion((a[:,:,3]>127)|(b[:,:,3]>127))
    if not mask.any():
        raise ValueError(kind+" 的部位采样框为空")
    for rgb in (a,b):
        alpha=rgb[:,:,3:4]/255
        rgb[:,:,:3]=rgb[:,:,:3]*alpha+BACKGROUND*(1-alpha)
    values["patchRgb"] = float(np.abs(a[:,:,:3]-b[:,:,:3])[mask].mean())
    return values,overlay

def main():
    """输出逐角色测量结果，超出各款已实测的回归容差时返回非零。"""
    folder = Path(sys.argv[1])
    config = json.loads((ROOT/"art/likeness-baselines.json").read_text())
    results, branches, failures = {}, {}, []
    for kind, rule in config.items():
        row, overlay = sample(kind,rule,folder/(kind+"-front.png"))
        branch, branch_overlay = sample(kind,rule,folder/(kind+"-branch.png"))
        branches[kind] = branch
        branch_overlay.save(folder/(kind+"-branch-outline.png"))
        for name, value in (("近景",row),("枝上",branch)):
            if value["iou"] <= .95:
                failures.append(f"{kind} {name}轮廓交并比 {value['iou']:.4f} 未超过 0.95")
        results[kind] = row
        overlay.save(folder/(kind+"-outline.png"))
        for field,limit in rule["limits"].items():
            if (row[field]<limit if field=="iou" else row[field]>limit):
                failures.append(f"{kind} {field} = {row[field]:.3f} 超出界限 {limit:.3f}")
    (folder/"likeness-results.json").write_text(json.dumps(results,indent=2)+"\n")
    (folder/"branch-results.json").write_text(json.dumps(branches,indent=2)+"\n")
    if failures:
        raise SystemExit("\n".join(failures))
    print(f"{len(results)} 款近景与枝上模型均通过 95% 轮廓门槛，近景通过独立局部外观校验")

if __name__ == "__main__":
    main()
