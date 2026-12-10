import re, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
app = (root/'app.js').read_text()
app = re.sub(r"^import .*\n", "", app, flags=re.M)
app = app.replace("const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);\n", "")
app = app.replace("localStorage.", "safeLS.")
app = app.replace("await navigator.mediaDevices.getUserMedia({ audio: true })", "await getMic()")
assert "createClient" not in app and "getMic()" in app
mock = (root/'playground/mock.js').read_text()
css = (root/'style.css').read_text()
html = (root/'index.html').read_text()
head_extra = '<meta name="claude:search" content="A design playground for Family Tapes, a weekly family voice-tape app. Join with a family code, ask questions, record answers with a live waveform, and play released tapes on a cassette deck. Runs on sample data in the browser.">\n'
html = html.replace('<link rel="manifest" href="manifest.json">\n', '').replace('<link rel="icon" href="icon.svg" type="image/svg+xml">\n', '').replace('<link rel="apple-touch-icon" href="icon.svg">\n', '')
html = html.replace('</title>\n', '</title>\n' + head_extra, 1)
html = re.sub(r'<link rel="stylesheet" href="style.css[^"]*">', '<style>\n' + css + '\n.pg-banner{max-width:760px;margin:12px auto 0;padding:8px 20px;font-size:12px;color:var(--ink-2)}\n</style>', html)
html = html.replace('<header class="top">', '<p class="pg-banner">Design playground · sample family, nothing is saved · use family code <b>DEMO</b> to see sample tapes</p>\n<header class="top">', 1)
html = re.sub(r'<script type="module" src="app.js[^"]*"></script>', '<script type="module">\n' + mock + '\n' + app + '\n</script>', html)
(root/'playground/index.html').write_text(html)
print(len(html))
