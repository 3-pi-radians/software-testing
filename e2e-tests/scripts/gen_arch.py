# Generates architecture.svg from a small data model (boxes + edges).
boxes = [  # id, x, y, w, h, style, title, lines, tag
  ("runner", 20, 30, 200, 100, "test", "Playwright Test runner", ["UI specs x 3 engines", "API specs (plain HTTP)", "mysql2 DB oracle", "jsonwebtoken (forged tokens)"], None),
  ("browser", 20, 190, 200, 86, "box", "Browser", ["Chromium / Firefox / WebKit", "localStorage: mc_token, mc_user", "page.route / setOffline"], None),
  ("fe", 280, 190, 200, 86, "box", "Next.js 14 frontend", [":3001, React 18", "/proxy/* rewrite to :8081", "Login, Register, route guard"], None),
  ("svc", 540, 160, 220, 146, "box", "PatientService", [":8081, Express + TypeScript", "/api/patients  CRUD (original)", "/api/auth  register, login, me", "JWT verify (HS256 pinned)", "401 missing/invalid/expired", "403 DELETE unless ADMIN"], "AUTH NEW"),
  ("db", 820, 170, 160, 126, "box", "MySQL", ["database patientdb", "", "patients", "users (bcrypt hashes)"], None),
]
edges = [  # path, class, label, label_x, label_y
  ("M220,233 H278", "l", None, 0, 0),
  ("M480,233 H538", "l", "HTTP", 492, 226),
  ("M760,233 H818", "l", "SQL", 776, 226),
  ("M220,80 H650 V158", "l", "API tests (direct HTTP)", 380, 74),
  ("M120,130 V188", "l", "drives", 126, 162),
  ("M220,50 H235 V16 H900 V168", "p", "DB assertions (oracle)", 600, 11),
]
style = """
.box{fill:#f4f8f7;stroke:#5b7f78;stroke-width:1.3}
.test{fill:#efe9fb;stroke:#6c3fb5;stroke-width:1.5}
.t{font-size:12.5px;font-weight:700;fill:#1b2430}
.s{font-size:10px;fill:#4a5a63}
.lbl{font-size:9.5px;fill:#3d4f58;font-style:italic}
.l{stroke:#3d4f58;stroke-width:1.3;fill:none;marker-end:url(#a)}
.p{stroke:#6c3fb5;stroke-width:1.3;fill:none;stroke-dasharray:2 3;marker-end:url(#ap)}
.tag{font-size:8.5px;font-weight:700;fill:#fff}
"""
def marker(i, color):
    return f'<marker id="{i}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="{color}"/></marker>'
out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 330" font-family="Helvetica Neue, Arial, sans-serif">',
       "<defs>", marker("a", "#3d4f58"), marker("ap", "#6c3fb5"), f"<style>{style}</style>", "</defs>"]
for path, cls, label, lx, ly in edges:
    out.append(f'<path class="{cls}" d="{path}"/>')
for _id, x, y, w, h, cls, title, lines, tag in boxes:
    out.append(f'<rect class="{cls}" x="{x}" y="{y}" width="{w}" height="{h}" rx="7"/>')
    out.append(f'<text class="t" x="{x+10}" y="{y+18}">{title}</text>')
    for i, line in enumerate(lines):
        if line:
            out.append(f'<text class="s" x="{x+10}" y="{y+34+i*15}">{line.replace("&","&amp;").replace("<","&lt;").replace(">","&gt;")}</text>')
    if tag:
        tw = 7 * len(tag) + 6
        out.append(f'<rect x="{x+w-tw-6}" y="{y+5}" width="{tw}" height="13" rx="3" fill="#0b7a68"/><text class="tag" x="{x+w-tw-1}" y="{y+15}">{tag}</text>')
for path, cls, label, lx, ly in edges:
    if label:
        color = "#6c3fb5" if cls == "p" else "#3d4f58"
        out.append(f'<text class="lbl" x="{lx}" y="{ly}" style="fill:{color}">{label}</text>')
out.append('<text class="lbl" x="540" y="324">solid = HTTP / SQL   dotted purple = test oracle</text>')
out.append("</svg>")
open("architecture.svg", "w").write("\n".join(out))
print("ok", len(out))
