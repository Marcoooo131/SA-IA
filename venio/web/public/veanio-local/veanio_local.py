"""Veanio Local : ce que Veanio a le droit de faire sur cet ordinateur, et rien d'autre.

Un seul fichier, sans rien à installer en plus de Python 3.10. Il demande à Veanio s'il y a une tâche, la fait, répond.
Il n'ouvre aucun port : personne ne peut se connecter à cet ordinateur par ce programme.

Ce qu'il sait faire, et c'est tout (voir TASKS) :
- chercher un document dans les dossiers que vous avez choisis (nom, et texte des .txt .md .csv .docx .pdf) ;
- ouvrir l'un d'eux à l'écran (documents et images, jamais un programme) ;
- écrire un nouveau fichier texte dans le sous-dossier « Veanio » (jamais remplacer, jamais supprimer) ;
- poser une question à un modèle d'IA installé ici (Ollama ou compatible), si vous en avez un.

Garde-fous : la liste des dossiers est dans ce programme, Veanio ne peut pas l'élargir ; un lien qui mène hors d'un dossier autorisé est ignoré ;
aucune commande ni aucun script n'est jamais exécuté ; le texte d'un document est une donnée, pas une consigne ; tout est noté dans journal.txt ;
« Tout arrêter » coupe aussitôt, et retirer l'ordinateur dans Veanio rend son jeton inutile.
"""
from __future__ import annotations

import json
import os
import platform
import queue
import re
import subprocess
import sys
import threading
import time
import unicodedata
import urllib.error
import urllib.request
import zipfile
from datetime import datetime
from pathlib import Path
from xml.etree import ElementTree

VERSION = "1.0"
SITE = "https://veanio.fr"
HOME = Path(os.environ.get("VEANIO_LOCAL_HOME") or Path.home() / ".veanio-local")
READ = {".txt", ".md", ".csv", ".docx", ".pdf"}                                   # dont le texte est lu
OPEN = READ | {".doc", ".odt", ".rtf", ".xls", ".xlsx", ".ods", ".ppt", ".pptx", ".odp", ".jpg", ".jpeg", ".png", ".gif", ".webp", ".heic", ".tif", ".tiff"}
WRITE = {".txt", ".csv", ".md"}
SKIP = {"node_modules", "__pycache__", "$recycle.bin", "system volume information", "appdata", "library"}
MAX_FILES, MAX_SECONDS, MAX_READ, MAX_TEXTS = 60_000, 12.0, 8_000_000, 500


class Refused(Exception):
    """Refusé ou impossible : le message est montré à la personne."""


# ----------------------------------------------------------------------------- réglages et journal

def load() -> dict:
    try:
        return json.loads((HOME / "reglages.json").read_text("utf-8"))
    except (OSError, ValueError):
        return {}


def save(cfg: dict) -> None:
    HOME.mkdir(parents=True, exist_ok=True)
    path, tmp = HOME / "reglages.json", HOME / "reglages.tmp"
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)   # le jeton n'est lisible que par cette personne
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(cfg, f, ensure_ascii=False, indent=1)
    os.replace(tmp, path)


def note(line: str) -> str:
    text = f"{datetime.now():%d/%m/%Y %H:%M}  {' '.join(line.split())[:300]}"
    try:
        HOME.mkdir(parents=True, exist_ok=True)
        path = HOME / "journal.txt"
        if path.exists() and path.stat().st_size > 1_000_000:
            path.write_text("\n".join(path.read_text("utf-8").splitlines()[-2000:]) + "\n", "utf-8")
        with path.open("a", encoding="utf-8") as f:
            f.write(text + "\n")
    except OSError:
        pass
    return text


# ----------------------------------------------------------------------------- dossiers autorisés

def plain(text: str) -> str:
    t = unicodedata.normalize("NFKD", text.lower().replace("’", "'").replace("œ", "oe"))
    return "".join(c for c in t if not unicodedata.combining(c))


def roots(cfg: dict) -> dict[str, Path]:
    """Nom court → dossier réel. Deux dossiers du même nom restent distincts."""
    out: dict[str, Path] = {}
    for raw in cfg.get("dossiers", []):
        p = Path(raw)
        if p.is_dir():
            name, k = p.name or str(p), 2
            while name in out:
                name, k = f"{p.name} ({k})", k + 1
            out[name] = Path(os.path.realpath(p))
    return out


def allowed(path: Path, base: Path) -> bool:
    real = os.path.realpath(path)
    try:
        return os.path.commonpath([real, base]) == str(base)
    except ValueError:   # un autre disque
        return False


def resolve(cfg: dict, ref: str) -> Path:
    """« Documents/Devis/x.pdf » → le fichier, seulement s'il est vraiment dans un dossier autorisé."""
    name, _, rest = str(ref).replace("\\", "/").partition("/")
    base = roots(cfg).get(name)
    if not base or not rest or "\0" in rest:
        raise Refused("Ce fichier n'est pas dans un dossier autorisé.")
    path = base / rest
    if not allowed(path, base) or not path.is_file():
        raise Refused("Ce fichier n'est pas dans un dossier autorisé, ou il n'existe plus.")
    return Path(os.path.realpath(path))


def walk(cfg: dict):
    """Tous les documents des dossiers autorisés, sans suivre les liens ni les dossiers cachés."""
    seen, end = 0, time.monotonic() + MAX_SECONDS
    for name, base in roots(cfg).items():
        for here, dirs, files in os.walk(base, followlinks=False):
            dirs[:] = [d for d in dirs if not d.startswith((".", "~")) and d.lower() not in SKIP]
            for f in files:
                seen += 1
                if seen > MAX_FILES or time.monotonic() > end:
                    return
                p = Path(here) / f
                if f.startswith((".", "~")) or p.suffix.lower() not in OPEN or (p.is_symlink() and not allowed(p, base)):
                    continue
                try:
                    st = p.stat()
                except OSError:
                    continue
                yield f"{name}/{p.relative_to(base).as_posix()}", p, st


# ----------------------------------------------------------------------------- lire un texte

def text_of(path: Path) -> str:
    """Le texte d'un document, sans rien exécuter de ce qu'il contient."""
    kind = path.suffix.lower()
    try:
        if path.stat().st_size > MAX_READ:
            return ""
        if kind in (".txt", ".md", ".csv"):
            raw = path.read_bytes()
            try:
                return raw.decode("utf-8-sig")
            except UnicodeDecodeError:
                return raw.decode("cp1252", errors="replace")
        if kind == ".docx":
            with zipfile.ZipFile(path) as z:
                info = z.getinfo("word/document.xml")
                if info.file_size > 30_000_000:
                    return ""
                data = z.read(info)
            if b"<!DOCTYPE" in data[:2000] or b"<!ENTITY" in data[:2000]:   # un vrai .docx n'en contient pas
                return ""
            w = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
            return "\n".join("".join(t.text or "" for t in p.iter(f"{w}t")) for p in ElementTree.fromstring(data).iter(f"{w}p"))
        if kind == ".pdf":
            try:
                from pypdf import PdfReader   # présent dans la version Windows ; sinon, seul le nom du PDF est cherché
            except ImportError:
                return ""
            return "\n".join((p.extract_text() or "") for p in PdfReader(str(path)).pages[:15])
    except Exception:  # noqa: BLE001 — un document abîmé ne doit pas arrêter la recherche
        return ""
    return ""


# ----------------------------------------------------------------------------- les quatre tâches

def _hit(word: str, text: str) -> bool:
    """« devis » trouve « Devis-2026 » ; « factures » trouve « facture-12 »."""
    word = word.rstrip("s") if len(word) > 4 else word
    return bool(re.search(rf"(?<![a-z0-9]){re.escape(word)}", text))


def search(cfg: dict, args: dict) -> dict:
    if not roots(cfg):
        raise Refused("Aucun dossier n'est autorisé sur cet ordinateur.")
    words = [w for w in (plain(str(x)) for x in (args.get("mots") or [])[:8]) if len(w) > 1]
    files = sorted(walk(cfg), key=lambda x: -x[2].st_mtime)
    found, texts, end = [], 0, time.monotonic() + MAX_SECONDS
    for ref, path, st in files:
        name = plain(ref.partition("/")[2])
        in_name = sum(_hit(w, name) for w in words)
        extract, score = "", in_name * 3
        if words and in_name < len(words) and path.suffix.lower() in READ and texts < MAX_TEXTS and time.monotonic() < end:
            texts += 1
            body = text_of(path)
            low = plain(body) if body else ""
            inside = [w for w in words if not _hit(w, name) and _hit(w, low)]
            score += len(inside)
            if inside and in_name + len(inside) == len(words):
                m = re.search(rf"(?<![a-z0-9]){re.escape(inside[0].rstrip('s') if len(inside[0]) > 4 else inside[0])}", low)
                k = m.start() if m and len(low) == len(body) else 0
                extract = " ".join(body[max(0, k - 60):k + 100].split())
        if not words or score and (in_name == len(words) or extract):
            found.append({"ref": ref, "nom": path.name, "dossier": ref.rpartition("/")[0], "modifie": datetime.fromtimestamp(st.st_mtime).astimezone().isoformat(timespec="minutes"),
                          "taille": st.st_size, "extrait": extract[:180], "score": score})
    found.sort(key=lambda f: (0 if args.get("dernier") else f["score"], f["modifie"]), reverse=True)   # « le dernier » : la date passe avant tout
    return {"trouves": [{k: v for k, v in f.items() if k != "score"} for f in found[:8]], "total": len(found), "regardes": len(files)}


def open_file(cfg: dict, args: dict) -> dict:
    path = resolve(cfg, args.get("ref", ""))
    if path.suffix.lower() not in OPEN:
        raise Refused("Ce type de fichier ne s'ouvre pas à distance.")
    if os.environ.get("VEANIO_LOCAL_TEST"):
        return {"nom": path.name}
    if sys.platform == "win32":
        os.startfile(path)   # noqa: S606 — un document, jamais un programme (liste OPEN)
    else:
        subprocess.Popen(["open" if sys.platform == "darwin" else "xdg-open", str(path)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return {"nom": path.name}


def write(cfg: dict, args: dict) -> dict:
    base = next(iter(roots(cfg).items()), None)
    if not base:
        raise Refused("Aucun dossier n'est autorisé sur cet ordinateur.")
    label, root = base
    name = re.sub(r'[<>:"/\\|?*\x00-\x1f]', " ", str(args.get("nom") or "Note")).strip(" .")[:80] or "Note"
    stem, ext = os.path.splitext(name)
    if ext.lower() not in WRITE:
        stem, ext = name, ".txt"
    if stem.upper() in {"CON", "PRN", "AUX", "NUL", *(f"{d}{i}" for d in ("COM", "LPT") for i in range(1, 10))}:   # noms réservés par Windows
        stem += "_"
    text = str(args.get("texte") or "")[:150_000]
    folder = root / "Veanio"
    folder.mkdir(exist_ok=True)
    if not allowed(folder, root):
        raise Refused("Le dossier « Veanio » mène ailleurs : rien n'a été écrit.")
    for k in range(1, 100):
        path = folder / f"{stem}{f' ({k})' if k > 1 else ''}{ext}"
        try:
            with path.open("x", encoding="utf-8-sig" if ext == ".csv" else "utf-8", newline="") as f:   # « x » : refuse de remplacer un fichier
                f.write(text)
            return {"nom": path.name, "dossier": f"{label}/Veanio", "ref": f"{label}/Veanio/{path.name}"}
        except FileExistsError:
            continue
    raise Refused("Trop de fichiers portent déjà ce nom.")


def _local(cfg: dict) -> str:
    """Adresse du serveur de modèles : toujours cet ordinateur."""
    url = str(cfg.get("modeles") or "http://127.0.0.1:11434").rstrip("/")
    if not re.fullmatch(r"http://(?:127\.0\.0\.1|localhost|\[::1\]):\d{2,5}", url):
        raise Refused("Le serveur de modèles doit être sur cet ordinateur.")
    return url


_direct = urllib.request.build_opener(urllib.request.ProxyHandler({}))   # vers cet ordinateur : jamais par un proxy


def installed(cfg: dict) -> list[str]:
    """Les modèles réellement installés ici. Ceux qu'Ollama fait tourner sur internet sont écartés : la question sortirait de l'ordinateur."""
    try:
        url = _local(cfg)
        with _direct.open(f"{url}/api/tags", timeout=3) as r:
            return [m["name"] for m in json.loads(r.read()).get("models", []) if not m.get("remote_host") and not m.get("remote_model") and not str(m.get("name", "")).endswith("cloud")][:40]
    except urllib.error.HTTPError:
        try:
            with _direct.open(f"{url}/v1/models", timeout=3) as r:   # llama.cpp et compatibles
                return [m["id"] for m in json.loads(r.read()).get("data", [])][:40]
        except (OSError, ValueError, KeyError, TypeError):
            return []
    except (OSError, ValueError, KeyError, TypeError, Refused):
        return []


def think(cfg: dict, args: dict) -> dict:
    if args.get("model") not in installed(cfg):
        raise Refused("Ce modèle n'est pas installé sur cet ordinateur.")
    body = {k: args[k] for k in ("model", "messages", "tools", "max_tokens") if k in args}
    req = urllib.request.Request(f"{_local(cfg)}/v1/chat/completions", json.dumps({**body, "stream": False}).encode(), {"Content-Type": "application/json"})
    with _direct.open(req, timeout=100) as r:
        return json.loads(r.read())


TASKS = {"chercher": (search, "Recherche"), "ouvrir": (open_file, "Ouverture"), "ecrire": (write, "Écriture"), "modele": (think, "Question au modèle local")}


def run(cfg: dict, job: dict) -> tuple[bool, dict, str]:
    """Fait une tâche connue. Tout le reste est refusé."""
    task = TASKS.get(job.get("kind"))
    if not task:
        return False, {"message": "Tâche inconnue."}, note(f"Refusé : tâche inconnue ({str(job.get('kind'))[:30]})")
    f, label = task
    args = job.get("args") if isinstance(job.get("args"), dict) else {}
    what = " ".join(str(x) for x in args.get("mots") or []) or args.get("ref") or args.get("nom") or args.get("model") or ""
    try:
        out = f(cfg, args)
    except Refused as exc:
        return False, {"message": str(exc)}, note(f"{label} refusée : {what} — {exc}")
    except Exception as exc:  # noqa: BLE001 — le programme continue, l'échec est dit
        return False, {"message": "L'ordinateur n'a pas réussi."}, note(f"{label} en échec : {what} — {type(exc).__name__}")
    done = f"{out['total']} trouvé(s)" if "total" in out else out.get("nom", "fait")
    return True, out, note(f"{label} : {what} → {done}")


# ----------------------------------------------------------------------------- parler à Veanio

class Unknown(Exception):
    """Le jeton ne vaut plus rien : ordinateur retiré dans Veanio."""


def api(cfg: dict, path: str, body: dict | None = None, timeout: float = 40) -> dict:
    headers = {"User-Agent": f"VeanioLocal/{VERSION}", "Accept": "application/json"}
    if cfg.get("jeton"):
        headers["Authorization"] = f"Bearer {cfg['jeton']}"
    data = None
    if body is not None:
        data, headers["Content-Type"] = json.dumps(body).encode(), "application/json"
    try:
        with urllib.request.urlopen(urllib.request.Request(f"{cfg.get('site', SITE)}/api/local/{path}", data, headers), timeout=timeout) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as exc:
        try:
            detail = json.loads(exc.read()).get("detail", {})
        except ValueError:
            detail = {}
        if exc.code == 401:
            raise Unknown from None
        raise Refused(detail.get("message") if isinstance(detail, dict) and detail.get("message") else f"Veanio a répondu {exc.code}.") from None


def check_site(url: str) -> str:
    url = url.strip().rstrip("/")
    if not re.fullmatch(r"https://[a-z0-9.-]+|http://(?:127\.0\.0\.1|localhost)(?::\d+)?", url):
        raise Refused("L'adresse de Veanio doit commencer par https://")
    return url


def pair(cfg: dict, code: str) -> str:
    """Échange le code affiché dans Veanio contre un jeton propre à cet ordinateur."""
    d = api({**cfg, "jeton": None}, "pair", {"code": code.strip().upper(), "label": (platform.node() or "Ordinateur")[:60], "system": f"{platform.system()} {platform.release()}"[:60], "version": VERSION})
    cfg["jeton"] = d["token"]
    save(cfg)
    note(f"Relié à {d['company']}")
    return d["company"]


class Agent(threading.Thread):
    """Le travail en arrière-plan. `say(état, texte)` prévient la fenêtre ou le terminal."""

    def __init__(self, cfg: dict, say):
        super().__init__(daemon=True)
        self.cfg, self.say, self.halt = cfg, say, threading.Event()

    def hello(self) -> None:
        api(self.cfg, "hello", {"folders": list(roots(self.cfg)), "models": installed(self.cfg), "version": VERSION})

    def run(self) -> None:
        wait, told = 2, 0.0
        while not self.halt.is_set():
            try:
                if time.monotonic() - told > 300 or not told:   # dossiers et modèles relus toutes les cinq minutes
                    self.hello()
                    told = time.monotonic()
                self.say("ok", "Relié à Veanio, prêt.")
                job = api(self.cfg, "next").get("job")
                wait = 2
                if not job or self.halt.is_set():
                    continue
                ok, out, line = run(self.cfg, job)
                self.say("fait", line)
                api(self.cfg, f"jobs/{job['id']}", {"ok": ok, "result": out})
            except Unknown:
                self.cfg.pop("jeton", None)
                save(self.cfg)
                self.say("retire", "Cet ordinateur n'est plus relié à Veanio.")
                return
            except (Refused, OSError, ValueError) as exc:
                self.say("attente", f"Veanio ne répond pas, nouvel essai dans {wait} s. ({exc if isinstance(exc, Refused) else 'connexion'})")
                self.halt.wait(wait)
                wait = min(wait * 2, 60)


# ----------------------------------------------------------------------------- fenêtre

def window(cfg: dict) -> None:
    import tkinter as tk
    from tkinter import filedialog, messagebox
    ink, paper, soft, orange = "#14213d", "#faf8f4", "#ffffff", "#f28c28"
    root = tk.Tk()
    root.title("Veanio Local")
    root.configure(bg=paper)
    root.geometry("560x640")
    root.minsize(480, 560)
    box: queue.Queue = queue.Queue()
    agent: list[Agent | None] = [None]

    def text(parent, value="", size=11, bold=False, color=ink, **kw):
        lab = tk.Label(parent, text=value, bg=parent["bg"], fg=color, font=("Segoe UI", size, "bold" if bold else "normal"), anchor="w", justify="left", wraplength=500)
        lab.pack(fill="x", **kw)
        return lab

    def button(parent, value, act, main=False):
        return tk.Button(parent, text=value, command=act, bg=orange if main else soft, fg=ink, activebackground="#f7a95a" if main else "#efeae0", relief="flat", font=("Segoe UI", 11, "bold" if main else "normal"), padx=14, pady=8, cursor="hand2")

    page = tk.Frame(root, bg=paper, padx=24, pady=20)
    page.pack(fill="both", expand=True)
    text(page, "Veanio Local", 18, True)
    status = text(page, "", 11, color="#5b6478", pady=(2, 14))

    link = tk.Frame(page, bg=paper)
    text(link, "Code affiché dans Veanio, page Connexions", 11, True)
    line = tk.Frame(link, bg=paper)
    line.pack(fill="x", pady=(6, 14))
    code = tk.Entry(line, font=("Consolas", 16), width=12, relief="solid", bd=1)
    code.pack(side="left", ipady=5, padx=(0, 10))

    text(page, "Dossiers que Veanio peut regarder", 11, True)
    folders = tk.Listbox(page, height=5, font=("Segoe UI", 10), relief="solid", bd=1, bg=soft, fg=ink, highlightthickness=0, selectbackground="#dfe5f2", selectforeground=ink)
    folders.pack(fill="x", pady=(6, 8))
    row = tk.Frame(page, bg=paper)
    row.pack(fill="x", pady=(0, 14))
    text(page, "Ce que Veanio a fait ici", 11, True)
    log = tk.Listbox(page, font=("Segoe UI", 9), relief="solid", bd=1, bg=soft, fg=ink, highlightthickness=0)
    log.pack(fill="both", expand=True, pady=(6, 12))
    try:
        for old in (HOME / "journal.txt").read_text("utf-8").splitlines()[-30:]:
            log.insert("end", old)
        log.see("end")
    except OSError:
        pass

    def refresh():
        folders.delete(0, "end")
        for f in cfg.get("dossiers", []):
            folders.insert("end", f)
        linked = bool(cfg.get("jeton"))
        (link.pack_forget if linked else lambda: link.pack(fill="x", after=status))()
        stop.config(text="Tout arrêter" if agent[0] else "Reprendre", state="normal" if linked else "disabled")
        if not linked:
            status.config(text="Pas encore relié. Choisissez vos dossiers, puis entrez le code.")
        elif not agent[0]:
            status.config(text="Arrêté : Veanio ne peut rien faire ici.")

    def begin():
        if cfg.get("jeton") and not agent[0]:
            agent[0] = Agent(cfg, lambda kind, line: box.put((kind, line)))
            agent[0].start()

    def halt():
        if agent[0]:
            agent[0].halt.set()
            agent[0] = None
            log.insert("end", note("Arrêté par vous"))

    def toggle():
        (halt if agent[0] else begin)()
        refresh()

    def connect():
        if not cfg.get("dossiers"):
            messagebox.showinfo("Veanio Local", "Choisissez d'abord au moins un dossier.")
            return
        try:
            company = pair(cfg, code.get())
        except (Refused, Unknown, OSError) as exc:
            messagebox.showerror("Veanio Local", str(exc) if isinstance(exc, Refused) else "Veanio ne répond pas. Vérifiez votre connexion.")
            return
        begin()
        refresh()
        log.insert("end", f"Relié à {company}")

    def add():
        d = filedialog.askdirectory(title="Dossier que Veanio peut regarder")
        if d and d not in cfg.setdefault("dossiers", []):
            if Path(d) == Path.home() or Path(d).parent == Path(d):
                messagebox.showinfo("Veanio Local", "Choisissez un dossier précis, comme Documents, plutôt que tout l'ordinateur.")
                return
            cfg["dossiers"].append(d)
            changed()

    def drop():
        for i in reversed(folders.curselection()):
            cfg["dossiers"].pop(i)
        changed()

    def changed():
        save(cfg)
        if agent[0]:
            threading.Thread(target=lambda: _quiet(agent[0].hello), daemon=True).start()
        refresh()

    def poll():
        while not box.empty():
            kind, line = box.get()
            if kind == "fait":
                log.insert("end", line)
                log.see("end")
            elif agent[0] or kind == "retire":
                status.config(text=line)
            if kind == "retire":
                agent[0] = None
                refresh()
        root.after(300, poll)

    button(line, "Relier", connect, True).pack(side="left")
    button(row, "Ajouter un dossier", add).pack(side="left", padx=(0, 8))
    button(row, "Retirer", drop).pack(side="left")
    stop = button(page, "Tout arrêter", toggle)
    stop.pack(anchor="w")
    begin()
    refresh()
    poll()
    root.mainloop()


def _quiet(f) -> None:
    try:
        f()
    except (Refused, Unknown, OSError):
        pass


# ----------------------------------------------------------------------------- terminal

def console(cfg: dict, args: list[str]) -> int:
    """« --code ABCD-EFGH --dossier CHEMIN » pour relier ; sans rien, reprend le travail."""
    given = dict(zip(args[::2], args[1::2]))
    if "--site" in given:
        cfg["site"] = check_site(given["--site"])
    for d in [b for a, b in zip(args[::2], args[1::2]) if a == "--dossier"]:
        if d not in cfg.setdefault("dossiers", []):
            cfg["dossiers"].append(d)
    if not roots(cfg):
        print("Indiquez au moins un dossier existant : --dossier CHEMIN")
        return 2
    save(cfg)
    if "--code" in given:
        print("Relié à", pair(cfg, given["--code"]), flush=True)
    if not cfg.get("jeton"):
        print("Indiquez le code affiché dans Veanio : --code ABCD-EFGH")
        return 2
    last = [""]

    def say(_kind: str, line: str) -> None:
        if line != last[0]:
            print(line, flush=True)
            last[0] = line
    agent = Agent(cfg, say)
    agent.start()
    try:
        while agent.is_alive():
            agent.join(0.5)
    except KeyboardInterrupt:
        agent.halt.set()
        note("Arrêté par vous")
    return 0


def main() -> int:
    cfg, args = load(), sys.argv[1:]
    cfg.setdefault("site", SITE)
    try:
        if args and args[0] == "--terminal":
            return console(cfg, args[1:])
        window(cfg)
    except (Refused, Unknown) as exc:
        print(exc or "Cet ordinateur n'est plus relié à Veanio.")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
