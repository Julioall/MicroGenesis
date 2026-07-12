import zipfile, re
from pathlib import Path
path = Path('GDD_MicroGenesis_A_Mente_da_Colonia_v0.1.docx')
with zipfile.ZipFile(path) as z:
    xml = z.read('word/document.xml').decode('utf-8', errors='ignore')
text = re.sub(r'<[^>]+>', ' ', xml)
text = re.sub(r'\s+', ' ', text)
print(text[:30000])
