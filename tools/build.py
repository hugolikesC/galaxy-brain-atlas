"""Bundle Galaxy Atlas for the included Obsidian demo vault."""
import argparse
import json
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "src"
PLUGIN_ID = "galaxy-brain-atlas"
DEMO_PLUGIN = ROOT / "demo" / ".obsidian" / "plugins" / PLUGIN_ID

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--install-demo", action="store_true", help="Install the built plugin in the demo vault")
    options = parser.parse_args()

    bundle = (SOURCE / "main.js").read_text(encoding="utf-8")
    for name in ("model", "ui", "brain", "black-hole"):
        entry = f"require('./{name}')"
        if bundle.count(entry) != 1:
            raise ValueError(f"Expected one entry for {name}.js")
        module = (SOURCE / f"{name}.js").read_text(encoding="utf-8")
        wrapper = f"(function () {{\nconst module = {{exports: {{}}}};\n{module}\nreturn module.exports;\n}})()"
        bundle = bundle.replace(entry, wrapper)
    seed_path = DEMO_PLUGIN / "atlas-seed.json"
    graph = json.loads(seed_path.read_text(encoding="utf-8"))
    if not graph["nodes"] or len(graph["hubs"]) != len(graph["groups"]):
        raise ValueError("Generate a valid demo seed first")

    target = ROOT / "dist" / PLUGIN_ID
    target.mkdir(parents=True, exist_ok=True)
    (target / "main.js").write_text(bundle, encoding="utf-8")
    shutil.copyfile(SOURCE / "manifest.json", target / "manifest.json")
    shutil.copyfile(SOURCE / "styles.css", target / "styles.css")
    shutil.copyfile(seed_path, target / "atlas-seed.json")
    if options.install_demo:
        for name in ("main.js", "manifest.json", "styles.css"):
            shutil.copyfile(target / name, DEMO_PLUGIN / name)
    print(f"Built {target.relative_to(ROOT)} with {len(graph['nodes'])} demo notes.")

if __name__ == "__main__":
    main()
