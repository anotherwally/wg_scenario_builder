#!/usr/bin/env python3
"""Put the official "full" rules text into a game's data file.

    python3 rules-text/import.py bolt-action
    python3 rules-text/import.py konflikt-47

The first run creates rules-text/<game>.txt with one empty section per rule. Paste
the rulebook text into it and run the command again. Only each rule's "full" text
changes; the summaries, scoring and maps stay as they are. Nothing is written until
every section has text, so the app never labels paraphrased text as official.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GAMES = ("bolt-action", "konflikt-47")

INTRO = """\
// {book}: full rules text
//
// Paste the rulebook text under each "===" line. Don't edit the "===" lines.
// Lines starting with // are ignored.
//
//   Blank line       starts a new paragraph (wrapped lines are joined for you)
//   ## Heading       a sub-heading
//   - item           a bullet (pasted bullet characters work too)
//   **word**         bold
//
// Then run:  python3 rules-text/import.py {game}
"""

LIGATURES = {"ﬀ": "ff", "ﬁ": "fi", "ﬂ": "fl", "ﬃ": "ffi", "ﬄ": "ffl"}
BULLET = re.compile(r"^(?:[•▪■●◦‣]\s*|[-*]\s+)")


def rules(data):
    """Every rule with a full text, as (key, rule), in file order."""
    for category in data["categories"]:
        for option in category["options"]:
            if option.get("full"):
                yield f"{category['id']}/{option['id']}", option
    for card in data.get("general", []):
        if card.get("full"):
            yield f"general/{card['id']}", card


def template(game, data):
    parts = [INTRO.format(book=data["source"]["book"], game=game)]
    parts += [f"=== {key} | {rule['name']} | p. {rule.get('page', '?')}\n\n" for key, rule in rules(data)]
    return "\n".join(parts)


def read_sections(text):
    sections, lines = {}, None
    for raw in text.splitlines():
        heading = re.match(r"===\s*(\S+)", raw)
        if heading:
            key = heading[1]
            if key in sections:
                sys.exit(f'Section "{key}" appears twice.')
            lines = sections[key] = []
        elif lines is not None and not raw.lstrip().startswith("//"):
            lines.append(raw)
    return sections


def to_entries(lines):
    """Join wrapped lines into entries. Also returns the words split by a hyphen."""
    entries, split_words, joinable = [], [], False
    for raw in lines:
        line = " ".join(raw.split())
        for char, plain in LIGATURES.items():
            line = line.replace(char, plain)
        if not line:
            joinable = False
        elif line.startswith("## "):
            entries.append(line)
            joinable = False
        elif BULLET.match(line):
            entries.append("- " + BULLET.sub("", line, count=1))
            joinable = True
        elif not joinable:
            entries.append(line)
            joinable = True
        elif entries[-1].endswith("­"):
            entries[-1] = entries[-1][:-1] + line
        elif re.search(r"[a-z]-$", entries[-1]) and line[0].islower():
            # "infan-" + "try" or "close-" + "quarters"? Keep the hyphen and report it.
            split_words.append(entries[-1].split()[-1] + line.split()[0])
            entries[-1] += line
        else:
            entries[-1] += " " + line
    return [e.replace("­", "") for e in entries], split_words


def replace_full(source, rule_id, entries):
    """Swap one "full" list in the JSON text, leaving the file's layout alone."""
    marker = f'"id": {json.dumps(rule_id)}'
    if source.count(marker) != 1:
        sys.exit(f"Expected {marker} once in the data file.")
    start = source.index(marker)
    block = re.compile(r'^( *)"full": \[\n.*?^\1\]', re.M | re.S).search(source, start)
    if not block or '"id":' in source[start + len(marker):block.start()]:
        sys.exit(f'No "full" list found for "{rule_id}".')
    pad = block[1]
    body = ",\n".join(f"{pad}  {json.dumps(e, ensure_ascii=False)}" for e in entries)
    return f'{source[:block.start()]}{pad}"full": [\n{body}\n{pad}]{source[block.end():]}'


def main():
    if len(sys.argv) != 2 or sys.argv[1] not in GAMES:
        sys.exit(f"Usage: python3 rules-text/import.py {'|'.join(GAMES)}")
    game = sys.argv[1]
    data_file = ROOT / "data" / f"{game}.json"
    text_file = ROOT / "rules-text" / f"{game}.txt"
    source = data_file.read_text(encoding="utf-8")
    data = json.loads(source)

    if not text_file.exists():
        text_file.write_text(template(game, data), encoding="utf-8")
        print(f"Created {text_file.relative_to(ROOT)}. Paste the rules text into it, then run this again.")
        return

    sections = read_sections(text_file.read_text(encoding="utf-8"))
    wanted = dict(rules(data))
    unknown = [k for k in sections if k not in wanted]
    if unknown:
        sys.exit(f"Unknown sections: {', '.join(unknown)}")
    parsed = {key: to_entries(sections.get(key, [])) for key in wanted}
    empty = [f"  {key} (p. {wanted[key].get('page', '?')})" for key in wanted if not parsed[key][0]]
    if empty:
        sys.exit(f"Nothing imported. {len(empty)} of {len(wanted)} sections are still empty:\n" + "\n".join(empty))

    for key, (entries, _) in parsed.items():
        source = replace_full(source, wanted[key]["id"], entries)
        wanted[key]["full"] = entries
    if data["source"].get("verbatim") != "full":
        source, count = re.subn(r'^( *)("rights": "[^"]*")$', r'\1\2,\n\1"verbatim": "full"', source, count=1, flags=re.M)
        if not count:
            sys.exit('Could not set "verbatim" after "rights" in the data file.')
        data["source"]["verbatim"] = "full"
    if json.loads(source) != data:
        sys.exit("Nothing imported: the result would change more than the full rules text.")

    data_file.write_text(source, encoding="utf-8")
    print(f"Imported {len(parsed)} sections into {data_file.relative_to(ROOT)}.")
    for key, (_, split_words) in parsed.items():
        for word in split_words:
            print(f'  Check the hyphen in "{word}" ({key}): it was split across two lines.')


if __name__ == "__main__":
    main()
