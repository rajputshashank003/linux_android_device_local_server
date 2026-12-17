"""Audio for the 5 s draft: Vinay M says "Meet YouNode.", soft Claude-style UI sound effects, and a short music bed.

Voice settings match the owner's Ekashlok/CostOp takes (Vinay M, eleven_v4, stability 0.55, similarity 0.8).
usage: python3 -I scripts/gen_draft_audio.py [voice] [sfx] [music]   (no argument = all three; existing files are kept)
"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import eleven  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
VOICE = "MbUC50HbDZSzzus0uHTi"  # Vinay M - Premium Formal Brand Ads
SFX = {
    "click": ("a single soft clean trackpad click, subtle modern UI tap, very short, no reverb", 0.5),
    "typing": ("light quiet typing on a modern laptop keyboard, quick soft keystrokes, close and clean, no room noise", 2.0),
    "whoosh": ("soft airy whoosh, gentle smooth swipe transition, light and premium, no bass", 1.0),
    "pop": ("tiny soft bubble pop, gentle UI element appearing, friendly and light", 0.5),
    "chime": ("warm gentle glassy chime, single soft bell tone with a short shimmer, calm premium product reveal", 2.5),
}
MUSIC_PROMPT = (
    "Minimal warm instrumental for a calm premium software launch film: soft felt piano and gentle marimba plucks, "
    "airy pad, light brushed percussion, optimistic and curious, 96 bpm, clean modern mix, no vocals"
)


def want(name):
    return len(sys.argv) == 1 or name in sys.argv[1:]


if want("voice"):
    out = ROOT / "public/voiceover.mp3"
    if not out.exists():
        body = {"text": "Meet YouNode.", "model_id": "eleven_v4", "voice_settings": {"stability": 0.55, "similarity_boost": 0.8}}
        out.write_bytes(eleven.call(f"/text-to-speech/{VOICE}?output_format=mp3_44100_128", body))
    words = eleven.transcribe(str(out))
    print("voice heard as:", " ".join(w["text"] for w in words["words"] if w["type"] == "word"))
    json.dump([{"text": w["text"], "start": w["start"], "end": w["end"]} for w in words["words"] if w["type"] == "word"],
              open(ROOT / "src/voiceover-words.json", "w"), indent=1)

if want("sfx"):
    for name, (prompt, seconds) in SFX.items():
        out = ROOT / f"public/sfx/{name}.mp3"
        if not out.exists():
            eleven.sfx(prompt, str(out), seconds, influence=0.6)

if want("music"):
    out = ROOT / "public/music.mp3"
    if not out.exists():
        out.write_bytes(eleven.call("/music?output_format=mp3_44100_128", {"prompt": MUSIC_PROMPT, "music_length_ms": 10000, "model_id": "music_v1"}))
        print("wrote", out)
