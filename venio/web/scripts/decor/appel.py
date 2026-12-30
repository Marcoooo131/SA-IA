# Les deux écrans du téléphone posé sur le bureau : l'appel entrant (nom fictif) et un écran blanc, sur lequel la page affiche sa propre interface.
import os; os.chdir(os.environ.get('DECOR_TRAVAIL','travail'))
import asyncio
from playwright.async_api import async_playwright
H='''<body style="margin:0;width:430px;height:917px;background:radial-gradient(120% 60% at 50% 0,#27406e,#0c1428 62%,#070b17);color:#fff;font-family:Inter;text-align:center;overflow:hidden">
<div style="padding-top:120px;font-size:24px;opacity:.8">Appel entrant</div><div style="font-size:52px;font-weight:700;margin-top:14px;letter-spacing:-.03em">Rita Costa</div><div style="font-size:25px;opacity:.75;margin-top:8px">06 39 98 00 41</div>
<div style="margin:74px auto;width:150px;height:150px;border-radius:50%;background:#3d5788;display:grid;place-items:center;font-size:64px;font-weight:600">R</div>
<div style="position:absolute;bottom:110px;left:0;right:0;display:flex;justify-content:space-around;padding:0 50px"><i style="width:104px;height:104px;border-radius:50%;background:#d8463c"></i><i style="width:104px;height:104px;border-radius:50%;background:#2fa267"></i></div></body>'''
async def m():
    async with async_playwright() as p:
        b=await p.chromium.launch(); g=await b.new_page(viewport={'width':430,'height':917},device_scale_factor=3); await g.set_content(H); await g.wait_for_timeout(300); await g.screenshot(path='appel.png')
        await g.set_content('<body style="margin:0;width:430px;height:917px;background:linear-gradient(#8ea6d8,#dfe6f5 45%,#f3f1ec)"></body>'); await g.screenshot(path='blanc.png'); await b.close()
asyncio.run(m())
