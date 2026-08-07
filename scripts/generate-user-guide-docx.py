"""Generate the tester-ready DOCX from PORTAL_TESTING_USER_GUIDE.md.

Uses only the Python standard library so the project does not need a documentation
dependency. The generated file is ordinary Office Open XML and opens in Word,
LibreOffice and compatible viewers.
"""

from __future__ import annotations

import re
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "PORTAL_TESTING_USER_GUIDE.md"
OUTPUT = ROOT / "Seedlore_Schools_Portal_Testing_User_Guide.docx"

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"


def run(text: str, *, bold: bool = False, italic: bool = False, code: bool = False) -> str:
    props = []
    if bold:
        props.append("<w:b/>")
    if italic:
        props.append("<w:i/>")
    if code:
        props.extend(("<w:rFonts w:ascii=\"Consolas\" w:hAnsi=\"Consolas\"/>", "<w:sz w:val=\"19\"/>"))
    prop_xml = f"<w:rPr>{''.join(props)}</w:rPr>" if props else ""
    preserve = ' xml:space="preserve"' if text[:1].isspace() or text[-1:].isspace() else ""
    return f"<w:r>{prop_xml}<w:t{preserve}>{escape(text)}</w:t></w:r>"


def inline(text: str) -> str:
    """Convert small Markdown emphasis constructs into Word runs."""
    pieces = re.split(r"(\*\*.*?\*\*|`.*?`)", text)
    result = []
    for piece in pieces:
        if piece.startswith("**") and piece.endswith("**"):
            result.append(run(piece[2:-2], bold=True))
        elif piece.startswith("`") and piece.endswith("`"):
            result.append(run(piece[1:-1], code=True))
        elif piece:
            result.append(run(piece))
    return "".join(result)


def paragraph(text: str = "", style: str | None = None, *, keep_next: bool = False,
              shading: str | None = None, indent: int | None = None) -> str:
    pprops = []
    if style:
        pprops.append(f'<w:pStyle w:val="{style}"/>')
    if keep_next:
        pprops.append("<w:keepNext/>")
    if shading:
        pprops.append(f'<w:shd w:val="clear" w:color="auto" w:fill="{shading}"/>')
    if indent is not None:
        pprops.append(f'<w:ind w:left="{indent}" w:hanging="360"/>')
    props = f"<w:pPr>{''.join(pprops)}</w:pPr>" if pprops else ""
    return f"<w:p>{props}{inline(text)}</w:p>"


def list_paragraph(text: str, number: str | None = None, checked: str | None = None) -> str:
    if checked is not None:
        marker = "?" if checked == "x" else "?"
    else:
        marker = f"{number}." if number is not None else "�"
    return paragraph(f"{marker}  {text}", style="ListParagraph", indent=720)


def cell(text: str, *, header: bool = False, width: int = 2000) -> str:
    fill = '<w:shd w:val="clear" w:color="auto" w:fill="DCE6F1"/>' if header else ""
    color = '<w:color w:val="173B70"/>' if header else ""
    bold = "<w:b/>" if header else ""
    runs = inline(text)
    if header:
        # Apply header formatting at paragraph level for all runs.
        ppr = '<w:pPr><w:jc w:val="left"/></w:pPr>'
        runs = f'<w:r><w:rPr>{bold}{color}</w:rPr><w:t>{escape(text)}</w:t></w:r>'
    else:
        ppr = ""
    return (
        f'<w:tc><w:tcPr><w:tcW w:w="{width}" w:type="dxa"/>{fill}'
        '<w:tcMar><w:top w:w="80" w:type="dxa"/><w:left w:w="100" w:type="dxa"/>'
        '<w:bottom w:w="80" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tcMar>'
        f'</w:tcPr><w:p>{ppr}{runs}</w:p></w:tc>'
    )


def table(rows: list[list[str]]) -> str:
    if not rows:
        return ""
    columns = max(len(row) for row in rows)
    width = max(1200, 9360 // columns)
    grid = "".join(f'<w:gridCol w:w="{width}"/>' for _ in range(columns))
    body = []
    for index, row in enumerate(rows):
        padded = row + [""] * (columns - len(row))
        body.append("<w:tr>" + "".join(cell(value, header=index == 0, width=width) for value in padded) + "</w:tr>")
    borders = (
        '<w:tblBorders><w:top w:val="single" w:sz="4" w:color="B7C4D6"/>'
        '<w:left w:val="single" w:sz="4" w:color="B7C4D6"/>'
        '<w:bottom w:val="single" w:sz="4" w:color="B7C4D6"/>'
        '<w:right w:val="single" w:sz="4" w:color="B7C4D6"/>'
        '<w:insideH w:val="single" w:sz="4" w:color="D9E1EA"/>'
        '<w:insideV w:val="single" w:sz="4" w:color="D9E1EA"/></w:tblBorders>'
    )
    return (
        '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/>'
        f'<w:tblLayout w:type="fixed"/>{borders}</w:tblPr><w:tblGrid>{grid}</w:tblGrid>'
        f'{"".join(body)}</w:tbl><w:p/>'
    )


def parse_markdown(source: str) -> str:
    lines = source.splitlines()
    output: list[str] = []
    index = 0
    cover_done = False

    while index < len(lines):
        raw = lines[index].rstrip()
        stripped = raw.strip()

        if not stripped:
            index += 1
            continue

        if stripped.startswith("|"):
            table_lines = []
            while index < len(lines) and lines[index].strip().startswith("|"):
                table_lines.append(lines[index].strip())
                index += 1
            rows = []
            for position, value in enumerate(table_lines):
                cells = [part.strip() for part in value.strip("|").split("|")]
                if position == 1 and all(re.fullmatch(r":?-{3,}:?", part) for part in cells):
                    continue
                rows.append(cells)
            output.append(table(rows))
            continue

        if stripped.startswith("# "):
            output.append(paragraph(stripped[2:], "Title", keep_next=True))
            index += 1
            continue

        if stripped.startswith("## "):
            title = stripped[3:]
            if title.startswith("1. ") and not cover_done:
                output.append('<w:p><w:r><w:br w:type="page"/></w:r></w:p>')
                cover_done = True
            output.append(paragraph(title, "Heading1", keep_next=True))
            index += 1
            continue

        if stripped.startswith("### "):
            output.append(paragraph(stripped[4:], "Heading2", keep_next=True))
            index += 1
            continue

        if stripped.startswith("> "):
            quoted = [stripped[2:]]
            index += 1
            while index < len(lines) and lines[index].strip().startswith("> "):
                quoted.append(lines[index].strip()[2:])
                index += 1
            output.append(paragraph(" ".join(quoted), "Quote", shading="EEF4FA"))
            continue

        checkbox = re.match(r"^- \[([ xX])\] (.*)$", stripped)
        if checkbox:
            output.append(list_paragraph(checkbox.group(2), checked=checkbox.group(1).lower()))
            index += 1
            continue

        bullet = re.match(r"^- (.*)$", stripped)
        if bullet:
            output.append(list_paragraph(bullet.group(1)))
            index += 1
            continue

        numbered = re.match(r"^(\d+)\. (.*)$", stripped)
        if numbered:
            output.append(list_paragraph(numbered.group(2), number=numbered.group(1)))
            index += 1
            continue

        # Join wrapped Markdown source lines into one Word paragraph.
        parts = [stripped]
        index += 1
        while index < len(lines):
            candidate = lines[index].strip()
            if (not candidate or candidate.startswith(("#", "|", ">", "- "))
                    or re.match(r"^\d+\. ", candidate)):
                break
            parts.append(candidate)
            index += 1
        output.append(paragraph(" ".join(parts)))

    return "".join(output)


def document_xml(body: str) -> str:
    return f'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="{W}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>{body}
    <w:sectPr>
      <w:footerReference w:type="default" r:id="rIdFooter1"/>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/>
      <w:cols w:space="708"/><w:docGrid w:linePitch="360"/>
    </w:sectPr>
  </w:body>
</w:document>'''


STYLES = f'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="{W}">
  <w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Aptos" w:hAnsi="Aptos"/><w:sz w:val="21"/><w:color w:val="26364A"/></w:rPr></w:rPrDefault>
  <w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
  <w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:qFormat/>
    <w:pPr><w:spacing w:before="900" w:after="240"/><w:jc w:val="center"/></w:pPr>
    <w:rPr><w:rFonts w:ascii="Aptos Display" w:hAnsi="Aptos Display"/><w:b/><w:color w:val="173B70"/><w:sz w:val="42"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>
    <w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="300" w:after="120"/><w:outlineLvl w:val="0"/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="4" w:color="89A8CB"/></w:pBdr></w:pPr>
    <w:rPr><w:rFonts w:ascii="Aptos Display" w:hAnsi="Aptos Display"/><w:b/><w:color w:val="173B70"/><w:sz w:val="30"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>
    <w:pPr><w:keepNext/><w:spacing w:before="220" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr>
    <w:rPr><w:b/><w:color w:val="2F659A"/><w:sz w:val="24"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:qFormat/>
    <w:pPr><w:spacing w:after="60"/></w:pPr></w:style>
  <w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:qFormat/>
    <w:pPr><w:ind w:left="360" w:right="360"/><w:spacing w:before="120" w:after="180"/><w:shd w:val="clear" w:fill="EEF4FA"/></w:pPr>
    <w:rPr><w:i/><w:color w:val="385B7A"/></w:rPr></w:style>
</w:styles>'''


FOOTER = f'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="{W}"><w:p><w:pPr><w:jc w:val="center"/><w:pBdr><w:top w:val="single" w:sz="4" w:space="4" w:color="B7C4D6"/></w:pBdr></w:pPr>
<w:r><w:rPr><w:color w:val="667389"/><w:sz w:val="18"/></w:rPr><w:t>Seedlore Schools Portal � Testing release � Page </w:t></w:r>
<w:fldSimple w:instr="PAGE"><w:r><w:rPr><w:color w:val="667389"/><w:sz w:val="18"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple>
</w:p></w:ftr>'''


CONTENT_TYPES = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>'''


ROOT_RELS = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>'''


DOC_RELS = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
<Relationship Id="rIdFooter1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>
</Relationships>'''


CORE = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<dc:title>Seedlore Schools Portal - User Guide and Acceptance Testing Handbook</dc:title>
<dc:subject>Portal usage and role-based acceptance testing</dc:subject><dc:creator>Seedlore</dc:creator>
<cp:keywords>Seedlore, schools portal, user guide, acceptance testing</cp:keywords>
<dcterms:created xsi:type="dcterms:W3CDTF">2026-07-14T00:00:00Z</dcterms:created>
<dcterms:modified xsi:type="dcterms:W3CDTF">2026-07-14T00:00:00Z</dcterms:modified>
</cp:coreProperties>'''


APP = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">
<Application>Seedlore Documentation Generator</Application><AppVersion>1.0</AppVersion>
</Properties>'''


def main() -> None:
    markdown = SOURCE.read_text(encoding="utf-8")
    body = parse_markdown(markdown)
    with zipfile.ZipFile(OUTPUT, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", CONTENT_TYPES)
        archive.writestr("_rels/.rels", ROOT_RELS)
        archive.writestr("word/document.xml", document_xml(body))
        archive.writestr("word/styles.xml", STYLES)
        archive.writestr("word/footer1.xml", FOOTER)
        archive.writestr("word/_rels/document.xml.rels", DOC_RELS)
        archive.writestr("docProps/core.xml", CORE)
        archive.writestr("docProps/app.xml", APP)
    print(f"Created {OUTPUT}")


if __name__ == "__main__":
    main()
