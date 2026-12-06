"""Montage de la vidéo de présentation OLA STATION (format vertical 1080x1920, voix off féminine).

Usage : python build_promo.py <dossier promo> <dossier modèle kokoro>
"""
import json
import subprocess
import sys
from pathlib import Path

import soundfile as sf
from kokoro_onnx import Kokoro
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(sys.argv[1])
KOKORO = Path(sys.argv[2])
REC = ROOT / "rec"
WORK = ROOT / "work"
WORK.mkdir(exist_ok=True)

W, H, FPS = 1080, 1920, 30
GREEN, AMBER, INK, MUTED, GROUND, WHITE, GREEN_SOFT = "#0B5D4B", "#F2A516", "#13201A", "#4A5A52", "#F4F5F0", "#FFFFFF", "#E3F0EB"
FONT_DIR = "/usr/share/fonts/opentype/inter/"


def font(name: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(FONT_DIR + name, size)


F_DISPLAY = lambda s: font("InterDisplay-Bold.otf", s)
F_BOLD = lambda s: font("Inter-Bold.otf", s)
F_MED = lambda s: font("Inter-Medium.otf", s)

# Écran du téléphone dans la vidéo : enregistrements 780x1688 réduits à 600x1298.
SCREEN_W, SCREEN_H = 600, 1298
SCREEN_X, SCREEN_Y = (W - SCREEN_W) // 2, 330
BEZEL = 18


def wrap(draw, text, fnt, max_w):
    words, lines, cur = text.split(), [], ""
    for w in words:
        test = f"{cur} {w}".strip()
        if draw.textlength(test, font=fnt) <= max_w:
            cur = test
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def centered(draw, y, text, fnt, fill, max_w=W - 140, spacing=12):
    for line in wrap(draw, text, fnt, max_w):
        tw = draw.textlength(line, font=fnt)
        draw.text(((W - tw) / 2, y), line, font=fnt, fill=fill)
        y += fnt.size + spacing
    return y


def pill(draw, x, y, text, bg, fg, fnt):
    tw = draw.textlength(text, font=fnt)
    draw.rounded_rectangle([x, y, x + tw + 44, y + fnt.size + 26], radius=40, fill=bg)
    draw.text((x + 22, y + 11), text, font=fnt, fill=fg)
    return tw + 44


def drop_logo(draw, cx, cy, r, bg, fg):
    draw.rounded_rectangle([cx - r, cy - r, cx + r, cy + r], radius=r * 0.45, fill=bg)
    s = r * 0.55
    draw.polygon([(cx, cy - s * 1.15), (cx - s * 0.72, cy + s * 0.15), (cx + s * 0.72, cy + s * 0.15)], fill=fg)
    draw.ellipse([cx - s * 0.75, cy - s * 0.35, cx + s * 0.75, cy + s * 1.1], fill=fg)


# ---------------------------------------------------------------------------
# Images

def card_intro(path):
    im = Image.new("RGB", (W, H), GREEN)
    d = ImageDraw.Draw(im)
    drop_logo(d, W // 2, 720, 110, "#1E6E5B", AMBER)
    centered(d, 880, "OLA STATION", F_DISPLAY(118), WHITE)
    centered(d, 1030, "Chaque passage compte", F_MED(58), "#F8D98A")
    centered(d, 1700, "Programme de fidélité · Ola Latrie, Abidjan", F_MED(36), "#CFE3DB")
    im.save(path)


def card_list(path, kicker, title, items, bg=GREEN, fg=WHITE, accent=AMBER, item_bg="#1E6E5B"):
    im = Image.new("RGB", (W, H), bg)
    d = ImageDraw.Draw(im)
    y = 380
    pill(d, 90, y, kicker.upper(), accent, INK, F_BOLD(34))
    y += 120
    for line in wrap(d, title, F_DISPLAY(84), W - 180):
        d.text((90, y), line, font=F_DISPLAY(84), fill=fg)
        y += 100
    y += 60
    for it in items:
        lines = wrap(d, it, F_MED(46), W - 300)
        h = len(lines) * 60 + 56
        d.rounded_rectangle([90, y, W - 90, y + h], radius=30, fill=item_bg)
        d.ellipse([130, y + 40, 158, y + 68], fill=accent)
        ty = y + 28
        for line in lines:
            d.text((190, ty), line, font=F_MED(46), fill=fg)
            ty += 60
        y += h + 26
    im.save(path)


def card_two_apps(path):
    im = Image.new("RGB", (W, H), GREEN)
    d = ImageDraw.Draw(im)
    pill(d, 90, 380, "LA SOLUTION", AMBER, INK, F_BOLD(34))
    y = 500
    for line in wrap(d, "Deux applications, un seul programme", F_DISPLAY(84), W - 180):
        d.text((90, y), line, font=F_DISPLAY(84), fill=WHITE)
        y += 100
    y += 70
    for title, text, bg, fg in [
        ("App pompiste", "Identifier le client, taper la somme, faire valider. En quelques secondes.", WHITE, INK),
        ("App client", "Sa carte, ses points, ses cadeaux et les événements de la station.", AMBER, INK),
    ]:
        d.rounded_rectangle([90, y, W - 90, y + 330], radius=36, fill=bg)
        d.text((140, y + 50), title, font=F_DISPLAY(64), fill=GREEN if bg == WHITE else INK)
        ty = y + 150
        for line in wrap(d, text, F_MED(44), W - 280):
            d.text((140, ty), line, font=F_MED(44), fill=fg)
            ty += 58
        y += 370
    im.save(path)


def card_outro(path):
    im = Image.new("RGB", (W, H), GREEN)
    d = ImageDraw.Draw(im)
    drop_logo(d, W // 2, 640, 100, "#1E6E5B", AMBER)
    centered(d, 790, "OLA STATION", F_DISPLAY(112), WHITE)
    centered(d, 935, "Chaque passage compte", F_MED(56), "#F8D98A")
    d.rounded_rectangle([110, 1130, W - 110, 1370], radius=36, fill=WHITE)
    centered(d, 1170, "Prochaine étape", F_BOLD(40), GREEN)
    centered(d, 1235, "Le test en conditions réelles à Ola Latrie", F_DISPLAY(50), INK, max_w=W - 300)
    centered(d, 1760, "Démonstration avec des données d'exemple.", F_MED(28), "#CFE3DB")
    centered(d, 1800, "Voix de synthèse : Kokoro, voix ff_siwis (données SIWIS, CC BY 4.0).", F_MED(28), "#CFE3DB")
    im.save(path)


def phone_overlay(path, app, title, caption):
    """Calque posé AU-DESSUS de la vidéo : fond, titre, cadre du téléphone, sous-titre. L'écran est transparent."""
    im = Image.new("RGBA", (W, H), GROUND)
    d = ImageDraw.Draw(im)
    is_client = app == "client"
    pill(d, 70, 70, "APP CLIENT" if is_client else "APP POMPISTE", AMBER if is_client else GREEN, INK if is_client else WHITE, F_BOLD(30))
    y = 150
    for line in wrap(d, title, F_DISPLAY(60), W - 140)[:2]:
        d.text((70, y), line, font=F_DISPLAY(60), fill=INK)
        y += 72
    # cadre du téléphone
    d.rounded_rectangle([SCREEN_X - BEZEL, SCREEN_Y - BEZEL, SCREEN_X + SCREEN_W + BEZEL, SCREEN_Y + SCREEN_H + BEZEL], radius=74, fill=INK)
    # écran transparent aux coins arrondis
    mask = Image.new("L", (W, H), 0)
    ImageDraw.Draw(mask).rounded_rectangle([SCREEN_X, SCREEN_Y, SCREEN_X + SCREEN_W, SCREEN_Y + SCREEN_H], radius=54, fill=255)
    im.putalpha(Image.eval(mask, lambda v: 255 - v))
    # sous-titre
    y = SCREEN_Y + SCREEN_H + BEZEL + 34
    for line in wrap(d, caption, F_MED(40), W - 140)[:3]:
        tw = d.textlength(line, font=F_MED(40))
        d.text(((W - tw) / 2, y), line, font=F_MED(40), fill=MUTED)
        y += 52
    im.save(path)


# ---------------------------------------------------------------------------
# Scénario : (identifiant, type, voix off, paramètres)

marks = {name: {m["label"]: m["t"] for m in json.loads((REC / f"{name}.json").read_text())} for name in ["pompiste", "cadeau", "client"]}


def clip(rec, start, end, app, title, caption, voice):
    return {"kind": "clip", "rec": rec, "t0": marks[rec][start], "t1": marks[rec][end], "app": app, "title": title, "caption": caption, "voice": voice}


SCENES = [
    {"kind": "card", "draw": card_intro,
     "voice": "Ola Latrie présente Ola Station : le programme de fidélité qui récompense chaque passage à la station."},
    {"kind": "card", "draw": lambda p: card_list(p, "Aujourd'hui", "Des clients fidèles… mais invisibles",
                                                 ["Le client paie le pompiste, souvent en espèces", "Aucun reçu, aucune trace du passage", "Impossible de reconnaître et récompenser les habitués"]),
     "voice": "Aujourd'hui, le client paie le pompiste, souvent en espèces, sans reçu. Résultat : impossible de savoir qui sont vos clients fidèles, et encore moins de les récompenser."},
    {"kind": "card", "draw": card_two_apps,
     "voice": "Ola Station change la donne, avec deux applications : une pour le pompiste, une pour le client."},
    clip("pompiste", "login", "search", "pompiste", "Le pompiste commence son service", "Connexion avec son code personnel.",
         "À sa prise de service, le pompiste se connecte avec son code personnel."),
    clip("pompiste", "search", "amount", "pompiste", "Le client est identifié", "Par son numéro de téléphone ou son code QR.",
         "Le client donne simplement son numéro de téléphone, ou présente son code QR."),
    clip("pompiste", "amount", "pinWrong", "pompiste", "Le pompiste tape la somme", "Gasoil 10 000 F : litres et points calculés aussitôt.",
         "Le pompiste tape la somme annoncée, ici dix mille francs de gasoil. L'application calcule aussitôt les litres et les points gagnés."),
    clip("pompiste", "pinWrong", "success", "pompiste", "Le client confirme avec son code", "Code faux : rien n'est enregistré.",
         "Le téléphone passe au client, qui vérifie et confirme avec son code secret. Un code faux ? Rien n'est enregistré. Impossible de tricher."),
    clip("pompiste", "success", "next", "pompiste", "Points crédités", "Le passage est enregistré immédiatement.",
         "Avec le bon code, le passage est enregistré, et les points sont crédités immédiatement."),
    clip("pompiste", "next", "end", "pompiste", "Client suivant", "Quelques secondes par client, même sans réseau.",
         "Client suivant ! Tout se fait en quelques secondes, même quand le réseau coupe."),
    clip("cadeau", "unlock", "give", "pompiste", "Un cadeau est débloqué", "L'application prévient le pompiste.",
         "Dès que le client atteint le seuil, l'application signale le cadeau débloqué."),
    clip("cadeau", "give", "end", "pompiste", "Le cadeau est remis", "Toujours confirmé par le code secret du client.",
         "Le pompiste le remet sur place, toujours confirmé par le code secret du client."),
    clip("client", "welcome", "card", "client", "Le client se connecte", "Son numéro de téléphone et un code reçu par SMS.",
         "Côté client, l'application Ola s'ouvre avec le numéro de téléphone et un code reçu par SMS."),
    clip("client", "card", "history", "client", "Sa carte de fidélité", "Code QR, points, niveau et prochain cadeau.",
         "Le client retrouve sa carte de fidélité : son code QR, ses points, son niveau, et son prochain cadeau."),
    clip("client", "history", "rewards", "client", "Tous ses passages", "Il peut noter l'accueil : l'avis va au gérant.",
         "Tous ses passages sont là. Et il peut noter l'accueil du pompiste : l'avis arrive directement chez le gérant."),
    clip("client", "rewards", "offers", "client", "Des cadeaux à gagner", "Boisson, lavage, bon de carburant…",
         "Ses points se transforment en cadeaux : boisson, lavage, bon de carburant."),
    clip("client", "offers", "end", "client", "Les événements de la station", "Matchs sur grand écran, offres, soirées pour les meilleurs clients.",
         "Et la station invite ses clients à ses événements : matchs sur grand écran, offres spéciales, soirées pour les meilleurs clients."),
    {"kind": "card", "draw": lambda p: card_list(p, "Pour le gérant", "Ce que la station y gagne",
                                                 ["Des clients qui reviennent plus souvent", "Des pompistes motivés et notés par les clients", "Un contrôle anti-fraude à chaque passage", "Ça marche même quand le réseau coupe"]),
     "voice": "Pour le gérant, ce sont des clients qui reviennent, des pompistes motivés, et un contrôle anti-fraude à chaque passage."},
    {"kind": "card", "draw": card_outro,
     "voice": "Ola Station. Chaque passage compte. Prochaine étape : le test, en conditions réelles, à Ola Latrie."},
]

# ---------------------------------------------------------------------------
# Voix off

kokoro = Kokoro(str(KOKORO / "kokoro-v1.0.onnx"), str(KOKORO / "voices-v1.0.bin"))
vocab = kokoro.tokenizer.vocab


def say(text, path):
    ph = kokoro.tokenizer.phonemize(text, "fr-fr")
    unknown = {c for c in ph if c not in vocab}
    if unknown:
        raise SystemExit(f"Symboles inconnus de la voix dans « {text} » : {unknown}")
    samples, sr = kokoro.create(text, voice="ff_siwis", speed=1.02, lang="fr-fr")
    sf.write(path, samples, sr)
    return len(samples) / sr


def run(args):
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", *args], check=True)


LEAD, TAIL, FADE = 0.35, 0.65, 0.3
segments = []
total = 0.0
for i, s in enumerate(SCENES):
    wav = WORK / f"voice_{i:02d}.wav"
    vlen = say(s["voice"], wav)
    out = WORK / f"seg_{i:02d}.mp4"

    if s["kind"] == "card":
        png = WORK / f"card_{i:02d}.png"
        s["draw"](png)
        dur = LEAD + vlen + TAIL + 0.3
        vf = f"fps={FPS},format=yuv420p,fade=t=in:st=0:d={FADE},fade=t=out:st={dur - FADE:.2f}:d={FADE}"
        run(["-loop", "1", "-t", f"{dur:.2f}", "-i", str(png), "-i", str(wav),
             "-filter_complex", f"[0:v]{vf}[v];[1:a]adelay={int(LEAD * 1000)}|{int(LEAD * 1000)},apad,atrim=0:{dur:.2f},aformat=sample_rates=44100:channel_layouts=stereo[a]",
             "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-c:a", "aac", "-b:a", "160k", "-t", f"{dur:.2f}", str(out)])
    else:
        ov = WORK / f"overlay_{i:02d}.png"
        phone_overlay(ov, s["app"], s["title"], s["caption"])
        clip_len = s["t1"] - s["t0"]
        dur = max(clip_len, LEAD + vlen + TAIL)
        hold = dur - clip_len
        src = REC / f"{s['rec']}.mp4"
        fc = (
            f"color=c={GROUND}:s={W}x{H}:r={FPS}:d={dur:.2f}[bg];"
            f"[0:v]trim=start={s['t0']:.2f}:end={s['t1']:.2f},setpts=PTS-STARTPTS,fps={FPS},scale={SCREEN_W}:{SCREEN_H}:flags=lanczos,"
            f"tpad=stop_mode=clone:stop_duration={hold + 0.1:.2f}[ph];"
            f"[bg][ph]overlay={SCREEN_X}:{SCREEN_Y}:shortest=1[a1];[a1][1:v]overlay=0:0,format=yuv420p,"
            f"fade=t=in:st=0:d={FADE},fade=t=out:st={dur - FADE:.2f}:d={FADE}[v];"
            f"[2:a]adelay={int(LEAD * 1000)}|{int(LEAD * 1000)},apad,atrim=0:{dur:.2f},aformat=sample_rates=44100:channel_layouts=stereo[a]"
        )
        run(["-i", str(src), "-loop", "1", "-i", str(ov), "-i", str(wav), "-filter_complex", fc,
             "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-c:a", "aac", "-b:a", "160k", "-t", f"{dur:.2f}", str(out)])
    segments.append(out)
    total += dur
    print(f"scène {i:02d} {s['kind']:4s} voix {vlen:4.1f}s → {dur:4.1f}s")

lst = WORK / "list.txt"
lst.write_text("".join(f"file '{p}'\n" for p in segments))
final = ROOT / "OLA-STATION-presentation.mp4"
run(["-f", "concat", "-safe", "0", "-i", str(lst), "-c:v", "libx264", "-preset", "medium", "-crf", "21", "-pix_fmt", "yuv420p",
     "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", str(final)])
print(f"Vidéo : {final} ({total:.0f} s)")
