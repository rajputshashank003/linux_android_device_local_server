"""Vinay M voice-over, one take per line (credits are low: never regenerates an existing file).

usage: python3 scripts/gen_vo.py [line ids...]   → public/vo/<id>.mp3 ; prints credits used
Settings match the owner's CostOp/Ekashlok takes: Vinay M, eleven_v4, stability 0.55, similarity 0.8.
"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import eleven  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
VOICE = "MbUC50HbDZSzzus0uHTi"  # Vinay M
LINES = json.loads((ROOT / "scripts" / "vo_lines.json").read_text())
OUT = ROOT / "public" / "vo"
OUT.mkdir(parents=True, exist_ok=True)


def used():
    return json.loads(eleven.call("/user/subscription")).get("character_count")


wanted = set(sys.argv[1:]) or {line["id"] for line in LINES}
before = used()
for i, line in enumerate(LINES):
    path = OUT / f"{line['id']}.mp3"
    if line["id"] not in wanted or path.exists():
        continue
    body = {"text": line["text"], "model_id": "eleven_v4", "voice_settings": {"stability": 0.55, "similarity_boost": 0.8},
            "previous_text": LINES[i - 1]["text"] if i else None, "next_text": LINES[i + 1]["text"] if i + 1 < len(LINES) else None}
    path.write_bytes(eleven.call(f"/text-to-speech/{VOICE}?output_format=mp3_44100_128", {k: v for k, v in body.items() if v is not None}))
    print("wrote", path.name, len(line["text"]), "chars")
after = used()
print(f"credits used: {after - before} (total this cycle {after})")
