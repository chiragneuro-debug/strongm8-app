"""StrongM8 client guide: installing the app on iPhone and Android (A4, 2 pages)."""
import sys
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor, white
from reportlab.platypus import Paragraph
from reportlab.lib.styles import ParagraphStyle

NAVY = HexColor("#2B4C7E"); NAVY_TINT = HexColor("#E8EEF6"); AMBER = HexColor("#E08A3C"); AMBER_TINT = HexColor("#FBEFE3")
INK = HexColor("#1C2630"); MUTED = HexColor("#6B7585"); LINE = HexColor("#DDE2E8"); PAPER = HexColor("#F6F7F9")
W, H = A4
M = 46  # margin

body = ParagraphStyle("b", fontName="Helvetica", fontSize=10.5, leading=14.5, textColor=INK)
small = ParagraphStyle("s", parent=body, fontSize=9, leading=12.5, textColor=MUTED)
step_title = ParagraphStyle("t", parent=body, fontName="Helvetica-Bold", fontSize=11.5, leading=15)


def para(c, text, style, x, y, w):
    p = Paragraph(text, style)
    _, h = p.wrap(w, 1000)
    p.drawOn(c, x, y - h)
    return h


def logo(c, x, y, size=20):
    c.setFont("Helvetica-Bold", size); c.setFillColor(NAVY); c.drawString(x, y, "Strong")
    c.setFillColor(AMBER); c.drawString(x + c.stringWidth("Strong", "Helvetica-Bold", size), y, "M8")


def app_tile(c, x, y, s=44):
    """The home-screen icon: navy rounded square with M8."""
    c.setFillColor(NAVY); c.roundRect(x, y, s, s, s * 0.22, stroke=0, fill=1)
    fs = s * 0.42; c.setFont("Helvetica-Bold", fs)
    tw = c.stringWidth("M8", "Helvetica-Bold", fs)
    c.setFillColor(white); c.drawString(x + (s - tw) / 2, y + s * 0.33, "M")
    c.setFillColor(AMBER); c.drawString(x + (s - tw) / 2 + c.stringWidth("M", "Helvetica-Bold", fs), y + s * 0.33, "8")


# --- small drawn icons (built-in fonts lack these symbols) -------------------
def icon_share(c, x, y, s=20):  # iOS share: box with an up arrow
    c.setStrokeColor(NAVY); c.setLineWidth(1.6)
    c.lines([(x + s * .25, y + s * .55, x + s * .25, y + s * .05), (x + s * .25, y + s * .05, x + s * .75, y + s * .05), (x + s * .75, y + s * .05, x + s * .75, y + s * .55)])
    c.line(x + s * .5, y + s * .25, x + s * .5, y + s * .95)
    c.line(x + s * .5, y + s * .95, x + s * .33, y + s * .78); c.line(x + s * .5, y + s * .95, x + s * .67, y + s * .78)


def icon_plus_box(c, x, y, s=20):  # "Add to Home Screen"
    c.setStrokeColor(NAVY); c.setLineWidth(1.6); c.roundRect(x + 2, y + 2, s - 4, s - 4, 4)
    c.line(x + s / 2, y + s * .3, x + s / 2, y + s * .7); c.line(x + s * .3, y + s / 2, x + s * .7, y + s / 2)


def icon_dots(c, x, y, s=20):  # Android ⋮ menu
    c.setFillColor(NAVY)
    for k in (0.22, 0.5, 0.78):
        c.circle(x + s / 2, y + s * k, s * 0.09, stroke=0, fill=1)


def icon_install(c, x, y, s=20):  # phone with a down arrow
    c.setStrokeColor(NAVY); c.setLineWidth(1.6); c.roundRect(x + s * .25, y + 1, s * .5, s - 2, 3)
    c.line(x + s / 2, y + s * .72, x + s / 2, y + s * .32)
    c.line(x + s / 2, y + s * .32, x + s * .38, y + s * .45); c.line(x + s / 2, y + s * .32, x + s * .62, y + s * .45)


def icon_bell(c, x, y, s=20):
    c.setStrokeColor(NAVY); c.setLineWidth(1.6)
    p = c.beginPath(); p.moveTo(x + s * .22, y + s * .3); p.curveTo(x + s * .28, y + s * .55, x + s * .22, y + s * .85, x + s * .5, y + s * .85)
    p.curveTo(x + s * .78, y + s * .85, x + s * .72, y + s * .55, x + s * .78, y + s * .3); p.close(); c.drawPath(p)
    c.circle(x + s / 2, y + s * .18, s * .07, stroke=0, fill=1)


def icon_key(c, x, y, s=20):  # sign in
    c.setStrokeColor(NAVY); c.setLineWidth(1.6); c.circle(x + s * .32, y + s * .5, s * .18)
    c.line(x + s * .5, y + s * .5, x + s * .9, y + s * .5); c.line(x + s * .78, y + s * .5, x + s * .78, y + s * .35)


def icon_globe(c, x, y, s=20):
    c.setStrokeColor(NAVY); c.setLineWidth(1.6); c.circle(x + s / 2, y + s / 2, s * .4)
    c.ellipse(x + s * .32, y + s * .1, x + s * .68, y + s * .9); c.line(x + s * .1, y + s / 2, x + s * .9, y + s / 2)


def header(c, title, sub):
    c.setFillColor(PAPER); c.rect(0, H - 118, W, 118, stroke=0, fill=1)
    logo(c, M, H - 52, 22)
    app_tile(c, W - M - 46, H - 70, 46)
    c.setFont("Helvetica-Bold", 22); c.setFillColor(INK); c.drawString(M, H - 86, title)
    c.setFont("Helvetica", 10.5); c.setFillColor(MUTED); c.drawString(M, H - 104, sub)
    c.setStrokeColor(NAVY); c.setLineWidth(2); c.line(M, H - 118, W - M, H - 118)


def steps(c, items, y):
    """Numbered steps with an icon each. Returns the y below the last one."""
    x_num, x_icon, x_text = M, M + 34, M + 66
    w_text = W - M - x_text
    for i, (icon, title, text) in enumerate(items, 1):
        c.setFillColor(NAVY); c.circle(x_num + 11, y - 11, 11, stroke=0, fill=1)
        c.setFillColor(white); c.setFont("Helvetica-Bold", 11); c.drawCentredString(x_num + 11, y - 15, str(i))
        icon(c, x_icon, y - 21, 20)
        h = para(c, title, step_title, x_text, y, w_text)
        h += para(c, text, body, x_text, y - h - 2, w_text) + 2 if text else 0
        y -= max(h, 26) + 14
    return y


def callout(c, y, title, text, tone="navy"):
    bg, edge = (NAVY_TINT, NAVY) if tone == "navy" else (AMBER_TINT, AMBER)
    w = W - 2 * M
    t = Paragraph(f"<b>{title}</b><br/>{text}", body)
    _, h = t.wrap(w - 28, 1000)
    c.setFillColor(bg); c.roundRect(M, y - h - 20, w, h + 20, 8, stroke=0, fill=1)
    c.setFillColor(edge); c.rect(M, y - h - 20, 4, h + 20, stroke=0, fill=1)
    t.drawOn(c, M + 16, y - h - 10)
    return y - h - 32


def footer(c, n):
    c.setStrokeColor(LINE); c.setLineWidth(0.8); c.line(M, 50, W - M, 50)
    c.setFont("Helvetica", 8.5); c.setFillColor(MUTED)
    c.drawString(M, 36, "StrongM8 Coaching  ·  app.strongm8.com  ·  Stuck? Message Chirag on WhatsApp.")
    c.drawRightString(W - M, 36, f"{n} / 2")


def build(path):
    c = canvas.Canvas(path, pagesize=A4)
    c.setTitle("Install the StrongM8 app"); c.setAuthor("StrongM8 Coaching")

    # ---------------- Page 1: iPhone ----------------
    header(c, "Install the StrongM8 app", "It takes about a minute. No App Store needed: the app installs straight from the website.")
    y = H - 140
    y = callout(c, y, "Before you start", "Use the <b>same email address</b> you gave Chirag. That's how the app knows it's you and shows your plan.")
    y = callout(c, y, "Already training with Chirag?", "Your current week, your past weeks, weigh-ins and fitness tests have been moved into the app. From now on, <b>log everything in the app</b>: your Google Sheet is closed.", tone="amber")
    c.setFont("Helvetica-Bold", 15); c.setFillColor(NAVY); c.drawString(M, y - 4, "On an iPhone or iPad"); y -= 26
    y = steps(c, [
        (icon_globe, "Open Safari and go to <font color='#2B4C7E'>app.strongm8.com</font>", "Use Safari for this step (on recent iPhones Chrome works too)."),
        (icon_share, "Tap the Share button", "The square with an arrow pointing up: at the bottom of the screen on iPhone, at the top on iPad."),
        (icon_plus_box, "Scroll down and tap <i>Add to Home Screen</i>", "Can't see it? Scroll to the bottom of the list and tap <i>Edit Actions</i> to add it."),
        (icon_install, "Keep the name StrongM8 and tap <i>Add</i>", "The StrongM8 icon (below) appears on your home screen."),
        (icon_key, "Open StrongM8 from your home screen and sign in", "Always open it from the icon, not from Safari. See <i>Signing in</i> on page 2."),
        (icon_bell, "Allow notifications when asked", "So you hear about new weekly plans, messages from Chirag and reminders. You can also turn them on later under <i>Me</i>."),
    ], y)
    # what the icon looks like
    app_tile(c, M, y - 50, 46)
    para(c, "<b>This is the icon to look for.</b> Notifications on iPhone only work in the app opened from this icon (iOS 16.4 or later).", small, M + 60, y - 8, W - 2 * M - 60)
    footer(c, 1)
    c.showPage()

    # ---------------- Page 2: Android + signing in ----------------
    header(c, "Install the StrongM8 app", "Android phones, and signing in for the first time.")
    y = H - 146
    c.setFont("Helvetica-Bold", 15); c.setFillColor(NAVY); c.drawString(M, y, "On an Android phone"); y -= 22
    y = steps(c, [
        (icon_globe, "Open Chrome and go to <font color='#2B4C7E'>app.strongm8.com</font>", None),
        (icon_dots, "Tap the menu (three dots, top right)", "Or tap <i>Install</i> if a bar pops up at the bottom. Type the address yourself rather than opening it from a WhatsApp link."),
        (icon_install, "Tap <i>Add to Home screen</i> (or <i>Install app</i>), then tap <i>Install</i> in the box that opens", "Choose <i>Install</i>, not <i>Create shortcut</i>. StrongM8 then appears on your home screen and in your app list."),
        (icon_bell, "Open StrongM8 and allow notifications when asked", None),
    ], y)
    y -= 16
    c.setFont("Helvetica-Bold", 15); c.setFillColor(NAVY); c.drawString(M, y, "Signing in"); y -= 22
    y = steps(c, [
        (icon_key, "Gmail address? Tap <i>Continue with Google</i>", "Pick the Google account with the email you gave Chirag."),
        (icon_key, "Any other email: type it and tap <i>Email me a sign-in link</i>", "Check your inbox (and spam). <b>Type the code from the email into the app</b> and tap <i>Sign in</i>. The code is the most reliable way, especially on iPhone."),
    ], y)
    y = callout(c, y, "First time in?", "A short tour shows you around: your weekly plan, logging sessions, daily check-ins, chat with Chirag, form videos, progress photos and booking calls. You can skip it and come back to it later from <i>Me</i>.")
    y = callout(c, y, "Something not working?", "Message Chirag on WhatsApp with a screenshot. Most problems are fixed by opening the app from the home-screen icon, or asking for a new sign-in email.", tone="amber")
    footer(c, 2)
    c.save()


if __name__ == "__main__":
    build(sys.argv[1])
