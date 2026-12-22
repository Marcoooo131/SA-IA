"""Rendu du film : python3 rendu.py [0|1] sortie.mp4 son.wav   (0 = 16:9, 1 = 4:5)"""
import asyncio,sys,base64,subprocess,pathlib
from playwright.async_api import async_playwright
FPS,DUR=30,32
async def main(m,out,son):
    page=pathlib.Path(__file__).with_name("film.html").as_uri(); tmp=out.replace(".mp4",".tmp.mp4")
    ff=subprocess.Popen(["ffmpeg","-y","-loglevel","error","-f","image2pipe","-framerate",str(FPS),"-c:v","mjpeg","-i","-","-i",son,"-vf","scale=in_color_matrix=bt601:in_range=pc:out_color_matrix=bt709:out_range=tv,format=yuv420p","-colorspace","bt709","-color_primaries","bt709","-color_trc","bt709","-c:v","libx264","-crf","21","-preset","medium","-tune","animation","-g","60","-c:a","aac","-b:a","128k","-shortest","-movflags","+faststart",tmp],stdin=subprocess.PIPE)
    async with async_playwright() as p:
        b=await p.chromium.launch(args=["--allow-file-access-from-files"]); q=await b.new_page(); await q.goto(page+"?p="+m); await q.evaluate("window.ready")
        for i in range(FPS*DUR): ff.stdin.write(base64.b64decode((await q.evaluate(f"frame({i/FPS})")).split(",")[1]))
        await b.close()
    ff.stdin.close(); assert ff.wait()==0; pathlib.Path(tmp).replace(out)
asyncio.run(main(*sys.argv[1:4]))
