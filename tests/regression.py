"""Run with Python 3.10+ and Playwright: python tests/regression.py [--url URL].
Install once: pip install playwright && python -m playwright install chromium.
Optional CHROMIUM_EXECUTABLE selects an installed Chromium.
No third-party network services are needed: the delay geocoder is mocked.
"""
import argparse
import csv
import io
import math
import os
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

CASES=[]
def case(name):
    def register(fn):
        CASES.append((name,fn))
        return fn
    return register

def text(page, selector):
    return page.locator(selector).inner_text()

def number(page, selector):
    return float(text(page, selector).replace(",","").replace("ms","").strip())

def near(actual, expected, tolerance=.05):
    assert abs(actual-expected)<=tolerance, f"{actual} != {expected} (±{tolerance})"

def responsive(page):
    for width in (1440,768,390,320):
        page.set_viewport_size({"width":width,"height":900})
        result=page.evaluate("""() => ({
            over:document.documentElement.scrollWidth>innerWidth+1,
            duplicate:[...document.querySelectorAll('[id]')].map(e=>e.id).filter((id,i,a)=>a.indexOf(id)!==i),
            unlabelled:[...document.querySelectorAll('input,select,textarea')].filter(e=>e.offsetParent&&!e.labels?.length&&!e.hasAttribute('aria-label')).map(e=>e.id)
        })""")
        assert not result["over"] and not result["duplicate"] and not result["unlabelled"], (width,result)
    page.keyboard.press("Tab")
    assert page.locator(".wuw-skip").evaluate("el => el===document.activeElement")

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass

def run():
    cli=argparse.ArgumentParser()
    cli.add_argument("--url",help="Test an existing URL instead of the repository's local server.")
    args=cli.parse_args()
    server=None
    if args.url:
        url=args.url
    else:
        server=ThreadingHTTPServer(("127.0.0.1",0),partial(QuietHandler,directory=str(Path(__file__).resolve().parents[1])))
        threading.Thread(target=server.serve_forever,daemon=True).start()
        url=f"http://127.0.0.1:{server.server_port}/"
    failures=[]
    try:
        with sync_playwright() as p:
            executable=os.environ.get("CHROMIUM_EXECUTABLE")
            browser=p.chromium.launch(executable_path=executable, args=["--no-sandbox"] if executable else [])
            for index,(name,test) in enumerate(CASES,1):
                context=browser.new_context(viewport={"width":1440,"height":900},accept_downloads=True,permissions=["clipboard-read","clipboard-write"])
                page=context.new_page()
                errors=[]
                page.on("pageerror",lambda error:errors.append(str(error)))
                try:
                    page.goto(url,wait_until="domcontentloaded")
                    test(page)
                    assert not errors,errors
                    print(f"PASS {index:02d} {name}",flush=True)
                except Exception as e:
                    failures.append(name)
                    print(f"FAIL {index:02d} {name}: {e}",flush=True)
                finally:
                    context.close()
            browser.close()
    finally:
        if server: server.shutdown()
    print(f"{len(CASES)-len(failures)}/{len(CASES)} passed")
    if failures: raise SystemExit(1)

def fill(page, **values):
    for key,value in values.items():
        page.locator(f'input[name="{key}"]').fill(str(value))
    page.locator("#results-title").click()
def describe(page, description):
    page.fill("#collision-description",description)
    page.locator("#description-form button[type=submit]").click()
def force(page,expected):
    near(number(page,"#force-duration"),expected,.6)

@case("Baseline, original SI defaults")
def baseline(p):
    force(p,6105); near(number(p,"#closing-speed"),11.1); near(number(p,"#force-distance"),2941,.6)

@case("Zero motion returns zero force, energy, and impulse")
def stationary(p):
    fill(p,speedA=0,speedB=0)
    for id in ("force-duration","force-distance","impulse","initial-energy","final-energy","energy-lost"):
        near(number(p,"#"+id),0)

@case("Equal mass, inelastic head-on collision")
def inelastic(p):
    fill(p,massA=100,massB=100,speedA="3.6 km/h",speedB="3.6 km/h",restitution=0,duration=1,deformation=1)
    force(p,100);near(number(p,"#force-distance"),100);near(number(p,"#initial-energy"),100);near(number(p,"#final-energy"),0)

@case("Perfectly elastic collision conserves kinetic energy")
def elastic(p):
    fill(p,massA=100,massB=100,speedA="1 m/s",speedB="1 m/s",restitution=1,duration=1,deformation=1)
    force(p,200);near(number(p,"#energy-lost"),0);near(number(p,"#final-energy"),100)

@case("Unequal masses preserve signed center-of-mass velocity")
def momentum(p):
    fill(p,massA=100,massB=300,speedA="36 km/h",speedB=0,restitution=0,duration=1)
    force(p,750);near(number(p,"#net-velocity"),9,.001)

@case("Mass conversion: lb, grams, ounces, tonnes")
def mass(p):
    for raw,expected in [("1,000 lbs",453.59237),("1,000 g",1),("16 oz",.45359237),("1.2 tonnes",1200)]:
        near(p.evaluate(f"CollisionUnits.parseMeasurement({raw!r}, 'massA')"),expected,1e-8)
    fill(p,massA="1,000 lb");assert "453.59237 kg" in text(p,"#massA-conversion")

@case("Speed conversion: mph, m/s, feet/s, knots")
def speed(p):
    for raw,expected in [("12 mph",19.312128),("2 m/s",7.2),("10 ft/s",10.9728),("5 knots",9.26)]:
        near(p.evaluate(f"CollisionUnits.parseMeasurement({raw!r}, 'speedA')"),expected,1e-8)
    fill(p,speedA="12 mph"); assert "19.312128 km/h" in text(p,"#speedA-conversion")

@case("Time, compression, and restitution percentage conversion")
def conditions(p):
    fill(p,duration="200 ms",deformation="4 inches",restitution="30%")
    assert text(p,"#duration-conversion")=="= 0.2 s";assert text(p,"#deformation-conversion")=="= 0.1016 m";assert text(p,"#restitution-conversion")=="= 0.3 (0–1)"
    near(float(p.locator("#restitution-slider").input_value()),.3,.001)

@case("Plain-English shared speed and independent masses")
def natural_example(p):
    p.click("#example-button");p.locator("#description-form button[type=submit]").click()
    force(p,21236);near(number(p,"#force-lbf"),4774,.6);near(number(p,"#closing-mph"),24)
    assert "Unspecified conditions retained" in text(p,"#parse-status")

@case("Plain-English mixed units and explicit conditions")
def natural_mixed(p):
    describe(p,"Camel A 450 kg at 10 mph, Camel B 1,000 lb at 5 m/s. Contact time 200 ms; total compression 40 cm; restitution 20%.")
    assert "7 values filled" in text(p,"#parse-status")
    near(number(p,"#closing-speed"),34.1,.1);assert "0.2 s" in text(p,"#duration-conversion")

@case("Both/each shorthand; ambiguous and same-direction inputs rejected without mutation")
def ambiguous(p):
    describe(p,"Both camels weigh 100 kg and each travels at 10 mph.")
    assert "4 values filled" in text(p,"#parse-status")
    previous=text(p,"#force-duration")
    for bad in ("A camel weighs 450 kg and both travel at 12 mph","Two camels weighing 400 and 500 kg each traveling at 10 mph in the same direction","Camel B 550 kg at 5 mph, Camel A 450 kg at 5 mph"):
        describe(p,bad);assert "values filled" not in text(p,"#parse-status");assert text(p,"#force-duration")==previous

@case("Invalid input and recovery")
def invalid(p):
    for key,raw in [("massA","-1 kg"),("speedA","cat"),("duration","0 ms"),("deformation","0 m"),("restitution","120%")]:
        p.click("#reset-button"); fill(p,**{key:raw})
        assert text(p,"#force-duration")=="—";assert p.locator(f'[name="{key}"]').get_attribute("aria-invalid")=="true";assert p.locator("#copy-summary").is_disabled()
    p.click("#reset-button");force(p,6105)

@case("Reset restores all seven defaults")
def reset(p):
    fill(p,massA="1 lb",duration="1 s",restitution=1)
    p.click("#reset-button");force(p,6105)
    assert p.locator("#mass-a").input_value()=="450 kg"
    assert p.locator("#duration").input_value()=="150 ms"

@case("Copy summary and replay canonical URL")
def share(p):
    fill(p,massA="1,000 lb",speedA="12 mph")
    previous=text(p,"#force-duration")
    p.click("#copy-summary");p.wait_for_function("document.querySelector('#copy-status').textContent.includes('copied')")
    summary=p.evaluate("navigator.clipboard.readText()")
    assert "Peak force is unknown" in summary
    url=summary.split("Explore these inputs: ")[1].strip()
    p.goto(url);assert text(p,"#force-duration")==previous

@case("Responsive layouts, unique IDs, labels, and keyboard entry")
def layout(p): responsive(p)

if __name__=="__main__": run()
