"""Run this before every commit that changes style.css or a file in js/.

Browsers keep the scripts for ten minutes, so right after an update they could run an old script with the new page. This writes a
fingerprint of every file behind its name in index.html (js/app.js?v=1a2b3c4d): a changed file has a new address and is always
loaded again. With --check it changes nothing and fails if a fingerprint is out of date.
"""
import hashlib
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
PAGE = ROOT / "index.html"


def stamped(match):
    content = (ROOT / match[2]).read_bytes().replace(b"\r\n", b"\n")
    return '%s"%s?v=%s"' % (match[1], match[2], hashlib.sha256(content).hexdigest()[:8])


old = PAGE.read_bytes().decode("utf-8")
new = re.sub(r'((?:src|href)=)"((?:js/)?[\w-]+\.(?:js|css))(?:\?v=\w*)?"', stamped, old)
if new == old:
    print("index.html is up to date")
elif "--check" in sys.argv:
    sys.exit("index.html is out of date: run python tools/stamp_versions.py")
else:
    PAGE.write_bytes(new.encode("utf-8"))
    print("index.html updated")
