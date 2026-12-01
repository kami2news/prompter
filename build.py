#!/usr/bin/env python3
"""src/ の部品と KM1 の tokens.css・bundle.css をまとめて、単体で動く index.html を作る。
使い方: python3 build.py [KM1 のリポジトリの場所（既定: ../km1-design-system）]"""
import sys, pathlib, re
here = pathlib.Path(__file__).parent
km1 = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else here.parent / 'km1-design-system')
tokens = (km1 / 'tokens.css').read_text(encoding='utf-8')
bundle = (km1 / 'components' / 'bundle.css').read_text(encoding='utf-8')
t = (here / 'src' / 'template.html').read_text(encoding='utf-8')
for key, val in {
    'TOKENS': tokens, 'BUNDLE': bundle,
    'APP': (here / 'src' / 'app.css').read_text(encoding='utf-8'),
    'ICONS': (here / 'src' / 'icons.js').read_text(encoding='utf-8'),
    'JS': (here / 'src' / 'app.js').read_text(encoding='utf-8'),
}.items():
    t = t.replace('/*@@%s@@*/' % key, val)
(here / 'index.html').write_text(t, encoding='utf-8')
print('index.html', len(t.encode('utf-8')), 'bytes')
