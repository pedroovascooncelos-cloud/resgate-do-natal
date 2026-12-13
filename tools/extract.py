"""Gera app/data.js a partir do PDF do roteiro.

Uso: python tools/extract.py "AXEL - CENAS SEPARADAS.pdf" app/data.js
Os nomes reais do povo são trocados por "Povo".
"""
import json
import re
import sys

import fitz

SPEAKER_SIZE = 11
BLACK = {0x000000, 0x1D1D1D}
GRAY = 0x999999
SCENE_NOTE = {0x666666}
LINKS = {0x1155CC, 0x0000FF, 0x073763}

CHARACTERS = [
    ("axel", "Axel"),
    ("tariq", "Tariq"),
    ("zara", "Zara"),
    ("maia", "Maia"),
    ("maia_crianca", "Maia criança"),
    ("mae", "Mãe"),
    ("viajante", "Viajante"),
    ("esposa", "Esposa do viajante"),
    ("samara", "Mulher de Sâmara"),
    ("chefe", "Chefe dos saqueadores"),
    ("saqueadores", "Saqueadores"),
    ("povo", "Povo"),
    ("radio", "Noticiário"),
]

SIBLINGS = ["axel", "tariq", "zara", "maia"]


def speakers(label):
    """Nome como está no roteiro -> (ids, rótulo exibido)."""
    n = re.sub(r"\s+", " ", label.replace(":", "")).strip().upper()
    if n.startswith("MAIA (CRIANÇA"):
        return ["maia_crianca"], "Maia criança"
    if n.startswith("NOTICIÁRIO"):
        return ["radio"], "Noticiário"
    if n in ("POVO", "HABITANTE") or re.match(r"^(POVO|HABITANTE)\b", n):
        num = re.search(r"\d+", n)
        return ["povo"], f"Povo {num.group()}" if num else "Povo"
    table = {
        "AXEL": (["axel"], "Axel"),
        "TARIQ": (["tariq"], "Tariq"),
        "ZARA": (["zara"], "Zara"),
        "MAIA": (["maia"], "Maia"),
        "MÃE": (["mae"], "Mãe"),
        "VIAJANTE": (["viajante"], "Viajante"),
        "ESPOSA DO VIAJANTE": (["esposa"], "Esposa"),
        "MULHER DE SÂMARA": (["samara"], "Mulher de Sâmara"),
        "CHEFE DOS SAQUEADORES": (["chefe"], "Chefe"),
        "CHEFE E SAQUEADORES": (["chefe", "saqueadores"], "Chefe e saqueadores"),
        "SAQUEADOR": (["saqueadores"], "Saqueador"),
        "SAQUEADOR (1)": (["saqueadores"], "Saqueador"),
        "SAQUEADORES": (["saqueadores"], "Saqueadores"),
        "ZARA E MAIA": (["zara", "maia"], "Zara e Maia"),
        "OS IRMÃOS": (SIBLINGS, "Os irmãos"),
        "IRMAOS": (["tariq", "zara", "maia"], "Irmãos"),
        "OS IRMÃOS E O POVO": (SIBLINGS[1:] + ["povo"], "Irmãos e povo"),
        "TODOS": (SIBLINGS + ["povo"], "Todos"),
    }
    if n not in table:
        raise SystemExit(f"Personagem desconhecido no roteiro: {label!r}")
    return table[n]


def read_lines(path):
    """Linhas visuais do PDF, com indicação de início de parágrafo."""
    prev_bottom = None
    for pno, page in enumerate(fitz.open(path)):
        rows = []
        for block in page.get_text("dict")["blocks"]:
            for line in block.get("lines", []):
                spans = [s for s in line["spans"] if s["text"].strip() or s["text"] == " "]
                if spans:
                    rows.append((line["bbox"][1], line["bbox"][3], line["bbox"][0], spans))
        rows.sort(key=lambda r: (round(r[0]), r[2]))
        for i, (top, bottom, _x, spans) in enumerate(rows):
            new_par = i > 0 and top - prev_bottom > 5
            prev_bottom = bottom
            yield new_par, spans


def clean(text):
    return re.sub(r"\s+", " ", text).strip()


def extract(path):
    scenes = []
    scene = None
    cur = None          # fala ou marcação em montagem
    name = None         # nome em negrito ainda sem “:”
    lyrics = None

    def add(item):
        scene["items"].append(item)
        return item

    for new_par, spans in read_lines(path):
        full = clean("".join(s["text"] for s in spans))
        first = spans[0]

        # Títulos (negrito grande)
        if any("Bold" in s["font"] and s["size"] >= 12.5 for s in spans):
            m = re.match(r"(?i)cena\s+(\d+)\s*:\s*(.+)", full)
            if m:
                title = m.group(2).strip().capitalize()
                title = re.sub(r"\b(axel|moryiá|natal)\b", lambda w: w.group().capitalize(), title)
                scene = {"n": int(m.group(1)), "title": title, "items": []}
                scenes.append(scene)
                cur = name = lyrics = None
                continue
            if scene and ("Joyful" in full or full.startswith(("Encerramento", "Trilha"))):
                break
            continue
        if scene is None:
            continue

        # O nome do noticiário vem quebrado em três estilos no PDF
        if full.startswith("NOTICIÁRIO"):
            text = full.split(":", 1)[1].strip()
            cur = add({"type": "line", "who": ["radio"], "label": "Noticiário", "segs": [["say", text]]})
            name = lyrics = None
            continue

        # Links de música
        if first["color"] in LINKS:
            label = full.strip("() ")
            if not label:
                continue
            add({"type": "music", "text": label})
            if "Louvor" in label:
                lyrics = add({"type": "lyrics", "lines": []})
                cur = None
            continue

        standalone_start = True
        for s in spans:
            text, color, size = s["text"], s["color"], s["size"]
            bold = "Bold" in s["font"]
            if size < 9.5:                      # minutagem
                continue
            if bold and size < 12.5 and text.strip():
                name = (name or "") + text
                if ":" in text:
                    who, label = speakers(name)
                    cur = add({"type": "line", "who": who, "label": label, "segs": []})
                    name = lyrics = None
                standalone_start = False
                continue
            if not text.strip():
                if cur and cur.get("segs"):
                    cur["segs"][-1][1] += " "
                continue
            if name is not None:                # “(CRIANÇA)” entre o nome e os dois-pontos
                name += text
                continue
            is_dir = color == GRAY or color in SCENE_NOTE or "Italic" in s["font"]
            if lyrics is not None:
                if is_dir:
                    add({"type": "dir", "text": clean(text).strip("() ")})
                    lyrics = add({"type": "lyrics", "lines": []})
                else:
                    lyrics["lines"].append(clean(text))
                continue
            kind = "dir" if is_dir else "say"
            if cur is None:
                cur = add({"type": "line", "who": [], "label": "", "segs": []})
            elif new_par and standalone_start and not is_dir and cur["who"] == ["axel"] \
                    and scene["n"] == 8:        # monólogo: um bloco por parágrafo
                cur = add({"type": "line", "who": ["axel"], "label": "Axel", "segs": []})
            elif new_par and standalone_start:
                cur["segs"].append(["brk", ""])
            if standalone_start:                # nova linha do PDF: garante o espaço
                text = " " + text
            standalone_start = False
            if cur["segs"] and cur["segs"][-1][0] == kind:
                cur["segs"][-1][1] += text
            else:
                cur["segs"].append([kind, text])

    return split_opening([finish(sc) for sc in scenes])


def split_opening(scenes):
    """Como no ensaio: a fila da água (improviso) é a cena 0 e a cena 1 começa no “Nossa, Zara”.

    Os ids das falas não mudam, para não apagar o progresso de quem já treinou.
    """
    one = scenes[0]
    items = one["items"]
    k = next(i for i, it in enumerate(items) if it["type"] == "line"
             and " ".join(t for kind, t in it["segs"] if kind == "say").startswith("Nossa, Zara"))
    while items[k - 1]["type"] == "music":      # o fundo musical já é da cena 1
        k -= 1
    zero = {"n": 0, "title": "A fila da água (improviso)", "items": items[:k]}
    return [zero, {**one, "items": items[k:], "continues": True}, *scenes[1:]]


def finish(scene):
    """Separa parágrafos soltos (marcações e narração) das falas e numera."""
    out = []
    for item in scene["items"]:
        if item["type"] == "lyrics":
            item["lines"] = [l for l in item["lines"] if l]
            if item["lines"]:
                out.append(item)
            continue
        if item["type"] != "line":
            out.append(item)
            continue
        groups = [[]]
        for kind, text in item["segs"]:
            if kind == "brk":
                groups.append([])
            else:
                text = clean(text)
                if kind == "dir":
                    text = text.strip("() ")
                if kind == "dir" or re.search(r"\w", text):
                    groups[-1].append([kind, text])
        head = [s for s in groups[0] if s[1]]
        rest = [s for g in groups[1:] for s in g if s[1]]
        if item["who"] == ["axel"] and scene["n"] == 8:
            head, rest = head + rest, []
        # parágrafo solto depois da fala: vira marcação
        if item["who"] and any(k == "say" for k, _ in head):
            out.append({**item, "segs": head})
        elif head:
            out.extend({"type": "dir", "text": t.strip("() ")} for _, t in head)
        out.extend({"type": "dir", "text": t.strip("() ")} for _, t in rest if t.strip("()_ "))
    out = [i for i in out if not (i["type"] == "dir"
                                  and (not i["text"].strip("_ ") or i["text"] == "Abertura:"))]
    n = 0
    for item in out:
        if scene["n"] == 1 and item.get("label") == "Todos":
            item["label"], item["who"] = "Povo", ["povo"]   # na abertura os irmãos estão fora de cena
        if item["type"] == "line":
            n += 1
            item["id"] = f"c{scene['n']}-{n}"
    return {**scene, "items": out}


def main():
    src, dst = sys.argv[1], sys.argv[2]
    scenes = extract(src)
    used = {w for sc in scenes for i in sc["items"] if i["type"] == "line" for w in i["who"]}
    data = {
        "title": "O Resgate do Natal",
        "characters": [{"id": i, "name": n} for i, n in CHARACTERS if i in used],
        "scenes": scenes,
    }
    body = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    with open(dst, "w", encoding="utf-8", newline="\n") as f:
        f.write("// Gerado por tools/extract.py. Não edite à mão.\n")
        f.write(f"globalThis.SCRIPT={body};\n")
        f.write('if(typeof module!=="undefined")module.exports=globalThis.SCRIPT;\n')

    for sc in scenes:
        print(f"Cena {sc['n']}: {sum(i['type'] == 'line' for i in sc['items'])} falas - {sc['title']}")


if __name__ == "__main__":
    main()
