import asyncio,sys,base64,io
from playwright.async_api import async_playwright
from PIL import Image
T=[1.4,2.2,4.2,5.2,6.3,7.6,9.2,10.2,12.4,14.8,16.7,18.2,20.9,22.3,23.2,24.7,26.4,27.9,29.5,31]
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=["--allow-file-access-from-files"])
        for m,w in (("0",480),("1",300)):
            q=await b.new_page(); q.on("pageerror",lambda e:print("ERR",e)); await q.goto(f"file:///home/claude/sa-ia/venio/marketing/motion/film.html?p={m}"); await q.evaluate("window.ready")
            ims=[]
            for t in T:
                i=Image.open(io.BytesIO(base64.b64decode((await q.evaluate(f"frame({t})")).split(",")[1]))); ims.append(i.resize((w,int(i.height*w/i.width)),Image.LANCZOS))
            n=5 if m=="0" else 10; h=ims[0].height; c=Image.new("RGB",((w+6)*n,(h+6)*(len(ims)//n)),"#888")
            for k,i in enumerate(ims): c.paste(i,((k%n)*(w+6),(k//n)*(h+6)))
            c.save(f"/tmp/film/s{m}.png")
        await b.close()
asyncio.run(main())
