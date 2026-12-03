import base64
import hashlib
from pathlib import Path
import re
import shutil
import sys

source, target = (Path(arg) for arg in sys.argv[1:])
target.mkdir(parents=True, exist_ok=True)

document = (source / "index.html").read_text(encoding="utf-8")
style = (source / "style.css").read_text(encoding="utf-8")
icon = "data:image/png;base64," + base64.b64encode((source / "icon.png").read_bytes()).decode("ascii")
script_tags = []
script_hashes = []

def inline_script(match):
    script = (source / match.group(1)).read_text(encoding="utf-8")
    script = script.replace('src="icon.png"', f'src="{icon}"')
    if re.search(r"</script", script, re.IGNORECASE):
        raise ValueError("Unexpected closing script tag in " + match.group(1))
    script_tags.append("<script>" + script + "</script>")
    digest = hashlib.sha256(script.encode("utf-8")).digest()
    script_hashes.append("'sha256-" + base64.b64encode(digest).decode("ascii") + "'")
    return ""

document = re.sub(r'<script defer src="([a-z.-]+\.js)"></script>', inline_script, document)
if len(script_tags) != 7 or re.search(r"</style", style, re.IGNORECASE):
    raise ValueError("Unexpected HTML asset references")
document = document.replace('<link rel="stylesheet" href="style.css">', "<style>" + style + "</style>")
document = document.replace("script-src 'self'", "script-src " + " ".join(script_hashes))
document = document.replace("style-src 'self' 'unsafe-inline'; img-src 'self'", "style-src 'unsafe-inline'; img-src data:")
document = document.replace("</body>", "\n" + "\n".join(script_tags) + "\n</body>")
(target / "offline.html").write_text(document, encoding="utf-8")

for name in ("LICENSE.txt", "NOTICE.txt", "LICENSE-js-yaml.txt"):
    shutil.copyfile(source / name, target / name)

