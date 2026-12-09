"""Regenerate images/qr.png (page link QR with the photo in the center).

Run from the repo root:  python src/make_qr.py   (needs: pip install "qrcode[pil]")
High error correction (H) lets the photo cover the middle and still scan.
"""
import qrcode
from PIL import Image, ImageDraw

URL = "https://ibarhim3zazy.github.io/"

q = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_H, box_size=16, border=2)
q.add_data(URL)
q.make(fit=True)
qr = q.make_image(fill_color="#121212", back_color="white").convert("RGB")

W = qr.size[0]
L = int(W * 0.24)  # photo diameter; keep under ~25% so it still scans
face = Image.open("images/personal.jpg").convert("RGB").crop((395, 35, 755, 395)).resize((L, L), Image.LANCZOS)
ring = 10
R = L + ring * 2
mask = Image.new("L", (L, L), 0)
ImageDraw.Draw(mask).ellipse((0, 0, L - 1, L - 1), fill=255)
badge = Image.new("RGBA", (R, R), (0, 0, 0, 0))
ImageDraw.Draw(badge).ellipse((0, 0, R - 1, R - 1), fill=(255, 255, 255, 255))
badge.paste(face, (ring, ring), mask)
qr.paste(badge, ((W - R) // 2, (W - R) // 2), badge)
qr.save("images/qr.png", optimize=True)
print("images/qr.png", qr.size)
