import zipfile, re
from pathlib import Path

terms = ['linhagens rivais','gradiente','quimiotaxia','sinais de longo alcance','simbiose','guerra','memória distribuída','políticas locais','castas']

p = Path('GDD_MicroGenesis_A_Mente_da_Colonia_v0.1.docx')
with zipfile.ZipFile(p) as z:
    xml = z.read('word/document.xml').decode('utf-8', errors='ignore')
text = re.sub(r'<[^>]+>', ' ', xml)
text = re.sub(r'\s+', ' ', text)
text_lower = text.lower()
for term in terms:
    idx = text_lower.find(term.lower())
    if idx != -1:
        print('TERM:', term)
        start = max(0, idx - 600)
        end = min(len(text), idx + 2200)
        print(text[start:end])
        print('\n---\n')
