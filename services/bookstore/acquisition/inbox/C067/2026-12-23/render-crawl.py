"""Rebuild private stage sources from the byte-exact pinned Latin Library crawl."""
import gzip,hashlib,json,tarfile
from pathlib import Path
from lxml import html
p=Path(__file__).resolve().parent
sha=lambda b:hashlib.sha256(b).hexdigest()
index=json.loads((p/'archive-index.json').read_text())
archive=p/'original-crawl.tar.gz'
with archive.open('wb') as f:
 for part in index['parts']:
  b=(p/part['path']).read_bytes()
  assert len(b)==part['bytes'] and sha(b)==part['sha256']
  f.write(b)
assert archive.stat().st_size==index['archiveBytes'] and sha(archive.read_bytes())==index['archiveSha256']
expected=json.loads(gzip.decompress((p/'render-index.json.gz').read_bytes()))
out=p/'rendered';out.mkdir(exist_ok=True)
blocks={'p','h1','h2','h3','h4','h5','h6','div','li','tr','pre','blockquote','section','article','hr'}
def render(node):
 tag=node.tag if isinstance(node.tag,str) else ''
 if not tag:return ''
 if tag=='br':return '\n'
 chunks=[node.text or '']
 for c in node:chunks.extend([render(c),c.tail or ''])
 if tag in blocks:chunks.append('\n\n')
 return ''.join(chunks)
with tarfile.open(archive,'r:gz') as t:
 n=t.getmembers()[0].name;manifest=json.load(t.extractfile(n+'/manifest.json'))
 assert len(expected)==index['pageCount']==len(manifest)
 for e in expected:
  path=e['originalPath'];b=t.extractfile(n+'/raw/'+path).read()
  assert sha(b)==e['originalSha256']==manifest[path]['sha256']
  d=html.fromstring(b);bodies=d.xpath('//body');root=bodies[0] if bodies else d
  for junk in root.xpath('.//script|.//style'):junk.drop_tree()
  data=render(root).encode()
  assert sha(data)==e['renderedSha256'] and len(data)==e['renderedBytes'], path
  (out/f"{e['index']:04d}.txt").write_bytes(data)
(p/'stage-manifest.json').write_bytes(gzip.decompress((p/'stage-manifest.json.gz').read_bytes()))
print(f'{len(expected)} original and derived page checksums verified; internal staging inputs restored.')
