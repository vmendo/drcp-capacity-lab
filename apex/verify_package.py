"""Offline packaging check; does not connect to either database."""
import hashlib
import re
from pathlib import Path

root = Path(__file__).resolve().parents[1]
app = (root / "apex/application.sql").read_text()
driver = root / "apex/model/03_install.sql"
for include in re.findall(r"^@@(.+)$", driver.read_text(), re.M):
    assert (driver.parent / include).is_file(), include
for js in (root / "apex/static").glob("*.js"):
    chunks = app[:app.index(",p_file_name=>'" + js.name + "'")].rsplit(
        "wwv_flow_imp.g_varchar2_table := wwv_flow_imp.empty_varchar2_table;", 1
    )[1]
    packed = bytes.fromhex("".join(re.findall(r":= '([0-9A-Fa-f]+)';", chunks)))
    assert packed == js.read_bytes(), js.name
    if js.name == "lab-runs.js":
        assert js.name+"?v="+hashlib.sha256(packed).hexdigest()[:12] in app
for doc in [root / "README.md", *root.glob("docs/*.md")]:
    for link in re.findall(r"\]\(([^)#]+)\)", doc.read_text()):
        if "://" not in link:
            assert (doc.parent / link).exists(), link
print("Verified SQL includes, exported JavaScript, help URL version and documentation links.")
