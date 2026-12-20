"""Subset the display fonts to the characters this app actually shows in them.

Usage: python3 scripts/subset-fonts.py TitanOne-Regular.ttf ZCOOLQingKeHuangYou-Regular.ttf
Needs: pip install fonttools brotli
The CJK display font covers UI text + weapon/map/mode/sub/special names (not task
sentences or nicknames, which use the system font), keeping it small.
"""
import glob, re, subprocess, sys

titan, cjk = sys.argv[1:3]
text = set()
for f in glob.glob("src/client/**/*.*", recursive=True):
    if f.endswith((".svelte", ".ts")):
        text |= set(open(f, encoding="utf-8").read())
data = open("src/shared/data.gen.ts", encoding="utf-8").read().split("export const TASKS")[0]
text |= set(data) | set(open("src/shared/data.ts", encoding="utf-8").read())
cjk_chars = "".join(sorted(c for c in text if ord(c) > 0x2000)) + "，。：；！？（）…·—「」"
ascii_chars = "".join(chr(c) for c in range(0x20, 0x7F))

subprocess.run(["pyftsubset", titan, f"--text={ascii_chars}·", "--flavor=woff2",
                "--output-file=src/client/fonts/titan-one.woff2", "--layout-features=kern,liga"], check=True)
subprocess.run(["pyftsubset", cjk, f"--text={cjk_chars}{ascii_chars}", "--flavor=woff2",
                "--output-file=src/client/fonts/splat-cn.woff2", "--layout-features=*"], check=True)

# Titan One carries a Reserved Font Name: a modified (subset) copy must use another name.
from fontTools.ttLib import TTFont
t = TTFont("src/client/fonts/titan-one.woff2")
for rec in t["name"].names:
    if rec.nameID in (1, 3, 4, 6, 16, 17):
        rec.string = {1: "Splat Latin", 3: "Splat Latin Subset", 4: "Splat Latin", 6: "SplatLatin", 16: "Splat Latin", 17: "Regular"}[rec.nameID]
t.flavor = "woff2"
t.save("src/client/fonts/splat-latin.woff2")
import os; os.remove("src/client/fonts/titan-one.woff2")
print(len(cjk_chars), "CJK glyphs")
