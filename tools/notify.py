"""notify.py - send a Telegram message/photo.
Usage: python tools/notify.py "text"      |      python tools/notify.py --photo file.jpg "caption"
Needs env TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID. If missing, it only prints (never crashes a workflow)."""
import mimetypes
import os
import sys
import urllib.parse
import urllib.request
import uuid


def send(text):
    tok, chat = os.environ.get("TELEGRAM_BOT_TOKEN"), os.environ.get("TELEGRAM_CHAT_ID")
    print("[notify]", text)
    if not tok or not chat:
        return False
    try:
        data = urllib.parse.urlencode({"chat_id": chat, "text": text[:4000]}).encode()
        urllib.request.urlopen("https://api.telegram.org/bot%s/sendMessage" % tok, data, timeout=20).read()
        return True
    except Exception as e:  # never break the workflow because of a notification
        print("[notify] failed:", type(e).__name__)
        return False


def photo(path, caption=""):
    tok, chat = os.environ.get("TELEGRAM_BOT_TOKEN"), os.environ.get("TELEGRAM_CHAT_ID")
    if not tok or not chat or not os.path.exists(path):
        return False
    try:
        b = uuid.uuid4().hex
        body = b""
        for k, v in {"chat_id": chat, "caption": caption[:900]}.items():
            body += ('--%s\r\nContent-Disposition: form-data; name="%s"\r\n\r\n%s\r\n' % (b, k, v)).encode()
        ctype = mimetypes.guess_type(path)[0] or "image/jpeg"
        body += ('--%s\r\nContent-Disposition: form-data; name="photo"; filename="shot.jpg"\r\nContent-Type: %s\r\n\r\n' % (b, ctype)).encode()
        body += open(path, "rb").read() + ("\r\n--%s--\r\n" % b).encode()
        req = urllib.request.Request("https://api.telegram.org/bot%s/sendPhoto" % tok, body,
                                     {"Content-Type": "multipart/form-data; boundary=" + b})
        urllib.request.urlopen(req, timeout=30).read()
        return True
    except Exception as e:
        print("[notify] photo failed:", type(e).__name__)
        return False


if __name__ == "__main__":
    a = sys.argv[1:]
    if a and a[0] == "--photo":
        photo(a[1], " ".join(a[2:]))
    else:
        send(" ".join(a) or "RideWorld Live: hello")
