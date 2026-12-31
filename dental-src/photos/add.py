#!/usr/bin/env python3
"""Adds one clinic photo to the site: strips its metadata, makes AVIF + WebP in several widths and records it in photos.json.

  python3 dental-src/photos/add.py original.jpg --id accueil --kind reception \
      --fr "Le comptoir d'accueil" --ar "مكتب الاستقبال" --en "The reception desk" [--hero]
  node scripts/build-dental.js

kinds: facade, reception, decor, equipment, work.  Needs Pillow 11.3+.  Do not commit the original file.
"""
import argparse, json, pathlib, re
from PIL import Image, ImageOps

HERE = pathlib.Path(__file__).parent
a = argparse.ArgumentParser()
a.add_argument('file'); a.add_argument('--id', required=True); a.add_argument('--kind', required=True, choices=['facade', 'reception', 'decor', 'equipment', 'work'])
for l in ('fr', 'ar', 'en'): a.add_argument('--' + l, required=True, help='what the photo shows')
a.add_argument('--hero', action='store_true'); a.add_argument('--consent', action='store_true', help='required for --kind work: the patient agreed in writing')
o = a.parse_args()
if not re.fullmatch(r'[a-z0-9-]+', o.id): a.error('--id: lowercase letters, digits and dashes only')
if o.kind == 'work' and not o.consent: a.error('photos of treatment need the patient\'s written permission: add --consent once you have it')
im = ImageOps.exif_transpose(Image.open(o.file)).convert('RGB')
widths = [w for w in (640, 1200, 2000) if w < im.width] or [im.width]
for w in widths:
    r = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
    r.save(HERE / f'{o.id}-{w}.webp', quality=80, method=6); r.save(HERE / f'{o.id}-{w}.avif', quality=62)
db = HERE / 'photos.json'; L = [p for p in json.loads(db.read_text()) if p['id'] != o.id]
if o.hero:
    for p in L: p.pop('hero', None)
L.append({'id': o.id, 'kind': o.kind, 'w': im.width, 'h': im.height, 'widths': widths, 'alt': [o.fr, o.ar, o.en], **({'hero': True} if o.hero else {})})
db.write_text(json.dumps(L, ensure_ascii=False, indent=1) + '\n'); print('added', o.id, widths)
