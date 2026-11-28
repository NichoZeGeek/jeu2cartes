#!/usr/bin/env python3
"""Assemble src/ en un seul fichier HTML (dist/cartes.html) utilisable sans serveur."""
import os,sys
R=os.path.dirname(os.path.abspath(__file__));S=os.path.join(R,'src')
rd=lambda n:open(os.path.join(S,n),encoding='utf-8').read()
css="\n".join(rd(f) for f in ['styles.css','libre.css','toon.css'])
sh=lambda n:open(os.path.join(R,'shared',n),encoding='utf-8').read()
js="\n".join([rd('core.js'),rd('toon.js'),sh('belote.js'),sh('salon.js'),rd('transport.js'),rd('belote-ui.js'),rd('libre.js'),rd('app.js')])
html=rd('index.html').replace('/*CSS*/',css).replace('/*JS*/',js)
os.makedirs(os.path.join(R,'dist'),exist_ok=True)
out=os.path.join(R,'dist','cartes.html');open(out,'w',encoding='utf-8').write(html);print(out,len(html),'octets')
# page publiée par GitHub Pages (dossier docs/ de la branche main)
os.makedirs(os.path.join(R,'docs'),exist_ok=True);open(os.path.join(R,'docs','index.html'),'w',encoding='utf-8').write(html)
