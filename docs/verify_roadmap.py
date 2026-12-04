from pathlib import Path
from zipfile import ZipFile
from docx import Document

path = Path(__file__).parent / 'HostelBite-Phases-2-3-4.docx'
assert ZipFile(path).testzip() is None
doc = Document(path)
assert doc.styles['Normal'].font.name == 'Times New Roman'
assert doc.styles['Normal'].font.size.pt == 12
blocks = [[]]
for p in doc.paragraphs:
    if any(b.get('{http://schemas.openxmlformats.org/wordprocessingml/2006/main}type') == 'page' for b in p._p.iter('{http://schemas.openxmlformats.org/wordprocessingml/2006/main}br')):
        blocks.append([])
    else:
        blocks[-1].append(p.text)
assert len(blocks) == 4
assert any(p.style.name == 'Heading 1' for p in doc.paragraphs)
assert any(p.style.name == 'List Bullet' for p in doc.paragraphs)
assert doc.sections[0].footer._element.xpath('.//w:fldSimple')
for label in ['Seller profiles', 'Favorites and following', 'Review improvements', 'Reports and moderation', 'Reliability badges', 'Repeat orders', 'Better chat', 'Personalized recommendations', 'Peak-time load testing', 'Optional revenue model']:
    assert any(label in p.text for p in doc.paragraphs), label
print('DOCX ZIP, styles, native headings/bullets, footer page field and roadmap coverage checked.')
print('Words by intended section:', [len(' '.join(b).split()) for b in blocks])
print('Visual page layout remains unverified: document renderer unavailable.')
