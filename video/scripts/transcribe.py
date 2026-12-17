"""Word timings for public/voiceover.mp3 via ElevenLabs Scribe -> src/voiceover-words.json"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from eleven import transcribe, ROOT

res = transcribe(str(ROOT / "public/voiceover.mp3"))
words = [{"text": w["text"], "start": round(w["start"], 3), "end": round(w["end"], 3)} for w in res["words"] if w.get("type", "word") == "word"]
(ROOT / "src/voiceover-words.json").write_text(json.dumps(words, ensure_ascii=False, indent=1))
print(res.get("language_code"), len(words), "words")
print(" ".join(f'{w["text"]}@{w["start"]:.2f}' for w in words))
