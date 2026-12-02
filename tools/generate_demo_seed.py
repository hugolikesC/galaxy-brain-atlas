#!/usr/bin/env python3
"""Rebuild the Galaxy Atlas demo seed from the fictional vault's Markdown notes."""

import argparse
import hashlib
import json
from pathlib import Path
import re
import sys
from urllib.parse import quote


PROJECT = Path(__file__).resolve().parents[1]
DEMO = PROJECT / "demo"
OUTPUT = DEMO / ".obsidian" / "plugins" / "galaxy-brain-atlas" / "atlas-seed.json"
HOME = "Galaxy Home.md"
BRANCHES = {
    "Campus Fleet": "#b9c8ff",
    "Policy Desk": "#a8d9ff",
    "Service Health": "#c8a7f4",
    "Patch Review": "#96cfff",
    "Incident Desk": "#d7b3f5",
}
WIKILINK = re.compile(r"\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]")


def build_seed():
    paths = [
        file.relative_to(DEMO).as_posix()
        for file in DEMO.rglob("*.md")
        if not any(part.startswith(".") for part in file.relative_to(DEMO).parts)
    ]
    hubs = [f"{name}/{name}.md" for name in BRANCHES]
    required = [HOME, *hubs]
    if missing := set(required).difference(paths):
        raise ValueError(f"Missing map anchors: {', '.join(sorted(missing))}")
    ordered = required + sorted(set(paths).difference(required))
    by_path = {path: index for index, path in enumerate(ordered)}
    by_stem = {}
    for path in ordered:
        by_stem.setdefault(Path(path).stem, []).append(path)

    nodes, metadata, edges = [], {}, set()
    for path in ordered:
        index = by_path[path]
        raw = (DEMO / path).read_bytes()
        body = raw.decode("utf-8").replace("\r\n", "\n")
        heading = re.search(r"^# (.+)$", body, re.MULTILINE)
        if not heading:
            raise ValueError(f"{path} needs a level-one heading")
        lead = next((p.strip() for p in body.split("\n\n") if p.strip() and not p.lstrip().startswith(("#", "-", "[", ">"))), "")
        if not lead:
            raise ValueError(f"{path} needs a plain-language first paragraph for the inspector")
        title = heading[1].strip()
        folder = path.split("/")[0]
        if path != HOME and folder not in BRANCHES:
            raise ValueError(f"Place {path} in a demo branch")
        group = -1 if path == HOME else list(BRANCHES).index(folder)
        nodes.append({
            "id": index, "title": title, "group": group, "hub": path in hubs,
            "summary": " ".join(lead.split()), "file": quote(path, safe="/"),
        })
        metadata[path] = {
            "index": index, "digest": hashlib.sha256(raw).hexdigest(),
            "identity": "", "heading": title,
        }
        for match in WIKILINK.finditer(body):
            target = match[1].strip()
            candidate = target if target.endswith(".md") else target + ".md"
            if candidate not in by_path:
                matches = by_stem.get(Path(candidate).stem, []) if "/" not in candidate else []
                if len(matches) != 1:
                    raise ValueError(f"Invalid or ambiguous link in {path}: {target}")
                candidate = matches[0]
            other = by_path[candidate]
            if index != other:
                edges.add((min(index, other), max(index, other)))

    linked = sorted(edges)
    return {
        "nodes": nodes, "edges": linked, "hubs": [by_path[path] for path in hubs],
        "groups": [{"name": name, "color": color} for name, color in BRANCHES.items()],
        "atlasRefresh": {"version": 1, "notes": metadata, "linked": linked, "curated": []},
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Verify the checked-in seed matches the demo notes.")
    args = parser.parse_args()
    seed = build_seed()
    data = (json.dumps(seed, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    if args.check:
        if not OUTPUT.is_file() or data != OUTPUT.read_bytes():
            sys.exit("Demo seed is out of date. Run tools/generate_demo_seed.py.")
    else:
        OUTPUT.parent.mkdir(parents=True, exist_ok=True)
        OUTPUT.write_bytes(data)
    print(f"Demo atlas contains {len(seed['groups'])} galaxies, {len(seed['nodes'])} notes and {len(seed['edges'])} links.")


if __name__ == "__main__":
    main()
