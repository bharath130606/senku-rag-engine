"""Measure two local production builds with Chromium and a disposable learner profile."""

import argparse
import subprocess
import tempfile
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from io import BytesIO
import json, statistics, re
from PIL import Image
from playwright.sync_api import sync_playwright


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def serve(directory):
    server = ThreadingHTTPServer(
        ("127.0.0.1", 0), partial(QuietHandler, directory=str(directory))
    )
    Thread(target=server.serve_forever, daemon=True).start()
    return "http://127.0.0.1:" + str(server.server_port)


def rgb(color):
    return tuple(map(int, re.findall(r"\d+", color)[:3]))


def lum(color):
    c = [value / 255 for value in color[:3]]
    a = [
        value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4
        for value in c
    ]
    return sum(v * w for v, w in zip(a, [0.2126, 0.7152, 0.0722]))


def contrast(foreground, background):
    l1, l2 = sorted([lum(foreground), lum(background)])
    return (l2 + 0.05) / (l1 + 0.05)


def text_contrast(page, label, css):
    node = page.locator(css).first
    node.scroll_into_view_if_needed()
    page.mouse.move(0, 0)
    metrics = node.evaluate("""el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const rect = range.getClientRects()[0];
      const {color,fontSize}=getComputedStyle(el);
      const saved = el.style.color;
      el.style.color='transparent';
      return {color,fontSize,saved,box:[rect.x,rect.y,rect.width,rect.height]};
    }""")
    img = Image.open(BytesIO(page.screenshot())).convert("RGB")
    node.evaluate("(el, color) => { el.style.color=color; }", metrics["saved"])
    x, y, w, h = metrics["box"]
    ratios = [
        contrast(
            rgb(metrics["color"]), img.getpixel((int(x + w * xf), int(y + h * yf)))
        )
        for xf in [0.15, 0.4, 0.7, 0.9]
        for yf in [0.3, 0.6, 0.8]
    ]
    return dict(
        label=label,
        foreground=metrics["color"],
        px=metrics["fontSize"],
        lowest_ratio=round(min(ratios), 2),
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--baseline",
        type=Path,
        required=True,
        help="Built experimental checkpoint dist directory",
    )
    parser.add_argument(
        "--candidate", type=Path, required=True, help="Built Orbit dist directory"
    )
    parser.add_argument(
        "--out",
        type=Path,
        required=True,
        help="Directory for the measurements and icon capture",
    )
    parser.add_argument(
        "--chromium",
        help="Chromium executable path, or use Playwright's installed Chromium",
    )
    args = parser.parse_args()
    for directory in (args.baseline, args.candidate):
        if not (directory / "index.html").is_file():
            parser.error(f"Missing production build in {directory}")
    work = args.out
    work.mkdir(parents=True, exist_ok=True)
    after = serve(args.candidate)
    before = serve(args.baseline)
    report = {"cold_local_runs": {}, "rendered_contrast": [], "zoom": []}
    with (
        tempfile.TemporaryDirectory(prefix="arizon-zoom-") as profile,
        sync_playwright() as pw,
    ):
        browser = pw.chromium.launch(executable_path=args.chromium)
        for name in ["baseline", "orbit"]:
            report["cold_local_runs"][name] = {"observations": []}
        for i in range(6):
            pair = [("baseline", before), ("orbit", after)]
            for name, url in pair if i % 2 == 0 else reversed(pair):
                ctx = browser.new_context(
                    viewport={"width": 1366, "height": 768}, reduced_motion="reduce"
                )
                page = ctx.new_page()
                page.goto(url + "/#home")
                page.wait_for_function(
                    "document.fonts.status==='loaded' && document.querySelector('h1') && performance.getEntriesByName('first-contentful-paint').length"
                )
                report["cold_local_runs"][name]["observations"].append(
                    page.evaluate("""() => ({ fcp:performance.getEntriesByName('first-contentful-paint')[0].startTime,
                    transfer:performance.getEntriesByType('resource').reduce((sum,r)=>sum+r.encodedBodySize,0),
                    fonts:performance.getEntriesByType('resource').filter(r=>r.name.endsWith('.woff2')).length })""")
                )
                ctx.close()
        for group in report["cold_local_runs"].values():
            group["median_fcp_ms"] = statistics.median(
                r["fcp"] for r in group["observations"]
            )
        pg = browser.new_page(
            viewport={"width": 1366, "height": 900}, reduced_motion="reduce"
        )
        pg.goto(after + "/#home")
        pg.evaluate("document.fonts.ready")
        for label, selector in [
            ("Home headline", ".hero-copy em"),
            ("Home introduction", ".hero-copy p"),
            ("Active navigation", ".orbit-link[aria-current] .orbit-link-copy"),
            ("Primary action", ".resume-detail .primary"),
            ("Calendar caption", ".activity-caption span"),
        ]:
            report["rendered_contrast"].append(text_contrast(pg, label, selector))
        pg.goto(after + "/#generator")
        pg.get_by_label("What do you want to learn?").focus()
        report["control"] = pg.locator("#subject").evaluate(
            """el=>{const c=getComputedStyle(el);return {border:c.borderColor,fill:c.backgroundColor,outer:getComputedStyle(el.parentElement).backgroundColor,focus:c.outlineColor,focusWidth:c.outlineWidth,offset:c.outlineOffset}}"""
        )
        control = report["control"]
        control["edge_ratio_to_outer"] = round(
            contrast(rgb(control["outer"]), rgb(control["border"])), 2
        )
        control["focus_ratio_to_outer"] = round(
            contrast(rgb(control["outer"]), rgb(control["focus"])), 2
        )
        pg.emulate_media(reduced_motion="no-preference")
        pg.goto(after + "/#home")
        gateway = pg.locator(".gateway").first
        gateway.hover()
        pg.wait_for_timeout(340)
        report["motion"] = (
            pg.evaluate("""()=>({hero:getComputedStyle(document.querySelector('.eclipse-signature')).animationDuration,
            gateway:getComputedStyle(document.querySelector('.gateway')).transitionDuration,lift:getComputedStyle(document.querySelector('.gateway')).transform,
            shell:getComputedStyle(document.querySelector('.orbit-shell')).transitionDuration,press:getComputedStyle(document.querySelector('.primary')).transitionDuration})""")
        )
        # Inspect optical framing at the native sizes used by browser tabs and shortcuts.
        pg.set_content(
            '<!doctype html><body style="background:#8090a7"><div id="optics" style="display:inline-flex;align-items:center;gap:12px;padding:8px">'
            + "".join(
                '<img src="'
                + after
                + '/favicon.svg" width="'
                + str(s)
                + '" height="'
                + str(s)
                + '">'
                for s in [16, 24, 32, 48]
            )
            + "</div>"
        )
        pg.evaluate("Promise.all([...document.images].map(img=>img.decode()))")
        pg.locator("#optics").screenshot(path=str(work / "favicon-sizes.png"))
        browser.close()

        ctx = pw.chromium.launch_persistent_context(
            profile,
            executable_path=args.chromium,
            headless=True,
            no_viewport=True,
            args=["--window-size=1280,820"],
        )
        page = ctx.pages[0]
        fixture_module = (
            Path(__file__).resolve().parents[2] / "frontend/tests/fixtures/orbit.mjs"
        ).as_uri()
        seed = "const {visualRecord,lessonRoute}=await import(process.argv[1]); console.log(JSON.stringify({record:visualRecord(),route:lessonRoute}));"
        fixture = json.loads(
            subprocess.check_output(
                ["node", "--input-type=module", "-e", seed, fixture_module], text=True
            )
        )
        page.goto(after + "/#home")
        page.evaluate(
            "value=>localStorage.setItem('arizon.learning.v2',JSON.stringify(value))",
            fixture["record"],
        )
        page.reload()
        settings = ctx.new_page()
        settings.goto("chrome://settings/appearance")
        for zoom in [1, 2, 4]:
            settings.evaluate(
                "factor => chrome.settingsPrivate.setDefaultZoom(factor)", zoom
            )
            page.bring_to_front()
            page.wait_for_function(
                "zoom => Math.abs(devicePixelRatio-zoom)<.02", arg=zoom, timeout=5000
            )
            for route in [
                "home",
                "analyzer",
                "generator",
                "courses",
                "tutor",
                "roadmaps",
                "practice",
                "assessments",
                "workspace",
            ]:
                page.evaluate(
                    "(name)=>{ location.hash=name }",
                    fixture["route"] if route == "workspace" else route,
                )
                page.wait_for_selector('.orbit-shell[data-destination="' + route + '"]')
                report["zoom"].append(
                    page.evaluate(
                        """([route,zoom])=>({route,zoom,width:innerWidth,ratio:devicePixelRatio,overflow:document.documentElement.scrollWidth-innerWidth})""",
                        [route, zoom],
                    )
                )
        settings.evaluate("chrome.settingsPrivate.setDefaultZoom(1)")
        ctx.close()
    (work / "measurements.json").write_text(json.dumps(report, indent=2))
    print(f"Saved {work / 'measurements.json'}")
    for name, sample in report["cold_local_runs"].items():
        print(f"{name} median first contentful paint = {sample['median_fcp_ms']} ms")
    overflowing = [row for row in report["zoom"] if row["overflow"] > 0]
    if overflowing:
        raise SystemExit(f"Horizontal overflow detected: {overflowing}")


if __name__ == "__main__":
    main()
