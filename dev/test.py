#!/usr/bin/env python3
"""Submits every test form on the Local site and checks what the plugin sent.

Run through dev/test.sh. Each form is posted the way its own front end posts it
(REST for Contact Form 7, admin-ajax for WPForms / Fluent Forms / Elementor, a
page post for Gravity Forms), with tracking cookies set, so the lead the plugin
builds can be compared with what was filled in.

  dev/test.sh                 all builders
  dev/test.sh wpforms cf7     only these (any part of the builder name)
  dev/test.sh -v              also print each captured payload
"""

import http.cookiejar
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from html.parser import HTMLParser

SITE = os.environ["SITE_URL"].rstrip("/")
DEV_DIR = os.path.dirname(os.path.abspath(__file__))
HOST = urllib.parse.urlparse(SITE).hostname
RUN = str(int(time.time()))

PERSON = {
    "first": "Testy",
    "last": "McLead",
    "phone": "+31612345678",
    "company": "Dev Test BV",
    "message": "Automated test submission.",
}

# Cookies a real visitor would carry. The values are made up.
COOKIES = {
    "_gcl_aw": "GCL.1700000000.TEST-GCLID-" + RUN,
    "_fbp": "fb.1.1700000000000.1234567890",
    "_ga": "GA1.1.1111111111.1700000000",
    "lt_channelflow": json.dumps(
        [{"source": "google", "medium": "cpc", "campaign": "dev-test", "timestamp": int(RUN)}]
    ),
}


class FormParser(HTMLParser):
    """Collects every form on a page: its attributes and its named controls."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.forms = []
        self._form = None
        self._textarea = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "form":
            self._form = {"attrs": a, "fields": []}
            self.forms.append(self._form)
        elif self._form is not None and a.get("name"):
            if tag == "input":
                kind = (a.get("type") or "text").lower()
                if kind in ("submit", "button", "image", "file"):
                    return
                if kind in ("checkbox", "radio") and "checked" not in a:
                    return
                self._form["fields"].append([a["name"], a.get("value") or "", kind])
            elif tag == "textarea":
                self._textarea = [a["name"], "", "textarea"]
                self._form["fields"].append(self._textarea)
            elif tag == "select":
                self._form["fields"].append([a["name"], "", "select"])

    def handle_data(self, data):
        if self._textarea is not None:
            self._textarea[1] += data

    def handle_endtag(self, tag):
        if tag == "textarea":
            self._textarea = None
        elif tag == "form":
            self._form = None


# What a proxy such as Cloudflare would pass on as the visitor's address.
VISITOR_IP = "93.184.216.34"


def new_session():
    jar = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    opener.addheaders = [
        ("User-Agent", "Mozilla/5.0 (LeadTrackr dev test)"),
        ("CF-Connecting-IP", VISITOR_IP),
        ("Cookie", "; ".join(k + "=" + urllib.parse.quote(v, safe="") for k, v in COOKIES.items())),
    ]
    return opener


def multipart(data):
    """multipart/form-data body, which Contact Form 7's REST route insists on."""
    boundary = "----ltdev" + RUN
    parts = []
    for name, value in (data.items() if isinstance(data, dict) else data):
        parts.append('--%s\r\nContent-Disposition: form-data; name="%s"\r\n\r\n%s\r\n' % (boundary, name, value))
    parts.append("--%s--\r\n" % boundary)
    return "".join(parts).encode(), {"Content-Type": "multipart/form-data; boundary=" + boundary}


def request(opener, url, data=None, headers=None, as_multipart=False):
    body = None
    if data is not None and as_multipart:
        body, multipart_headers = multipart(data)
        headers = dict(headers or {}, **multipart_headers)
    elif data is not None:
        body = urllib.parse.urlencode(data).encode()
    req = urllib.request.Request(url, body, headers or {})
    try:
        with opener.open(req, timeout=40) as res:
            return res.status, res.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")


def find_form(html, predicate):
    parser = FormParser()
    parser.feed(html)
    for form in parser.forms:
        if predicate(form["attrs"]):
            return form
    return None


def fill(form, values):
    """Scraped controls (hidden fields, nonces) with the test values laid over them."""
    data = [(name, value) for name, value, _ in form["fields"] if name not in values]
    return data + list(values.items())


def wp(*args):
    out = subprocess.run([os.path.join(DEV_DIR, "wp"), *args], capture_output=True, text=True)
    if out.returncode != 0:
        sys.exit("dev/wp " + " ".join(args) + " failed:\n" + out.stderr[-800:])
    return out.stdout


def marked(*args):
    """The answer of a dev/wp lt-dev command, without the notices around it."""
    raw = wp(*args, "--marked")
    return raw[raw.index("<<<LTDEV") + 8:raw.index("LTDEV>>>")]


def captures():
    return json.loads(marked("lt-dev", "captures"))


# --- one function per builder: returns (ok, detail) -------------------------


def submit_cf7(opener, page_url, html, email):
    form = find_form(html, lambda a: "wpcf7-form" in a.get("class", ""))
    if not form:
        return False, "form not found on the page"
    values = {
        "first-name": PERSON["first"], "last-name": PERSON["last"], "email": email,
        "phone": PERSON["phone"], "company": PERSON["company"], "message": PERSON["message"],
    }
    data = dict(fill(form, values))
    url = "%s/wp-json/contact-form-7/v1/contact-forms/%s/feedback" % (SITE, data.get("_wpcf7", ""))
    status, body = request(opener, url, data, as_multipart=True)
    try:
        result = json.loads(body)
    except ValueError:
        return False, "HTTP %s, no JSON" % status
    return result.get("status") == "mail_sent", "%s: %s" % (result.get("status"), result.get("message", ""))


def submit_wpforms(opener, page_url, html, email):
    form = find_form(html, lambda a: "wpforms-form" in a.get("class", ""))
    if not form:
        return False, "form not found on the page"
    values = {
        "wpforms[fields][1][first]": PERSON["first"], "wpforms[fields][1][last]": PERSON["last"],
        "wpforms[fields][2]": email, "wpforms[fields][3]": PERSON["phone"],
        "wpforms[fields][4]": PERSON["company"], "wpforms[fields][5]": PERSON["message"],
        "action": "wpforms_submit", "page_url": page_url,
    }
    token = form["attrs"].get("data-token")
    if token:
        values["wpforms[token]"] = token
    status, body = request(opener, SITE + "/wp-admin/admin-ajax.php", fill(form, values))
    try:
        result = json.loads(body)
    except ValueError:
        return False, "HTTP %s, no JSON" % status
    return bool(result.get("success")), "success" if result.get("success") else json.dumps(result)[:200]


def submit_fluent(opener, page_url, html, email):
    form = find_form(html, lambda a: "frm-fluent-form" in a.get("class", ""))
    if not form:
        return False, "form not found on the page"
    values = {
        "names[first_name]": PERSON["first"], "names[last_name]": PERSON["last"],
        "email": email, "subject": "Dev test", "message": PERSON["message"],
    }
    post = {
        "action": "fluentform_submit",
        "form_id": form["attrs"].get("data-form_id", ""),
        "data": urllib.parse.urlencode(fill(form, values)),
    }
    status, body = request(opener, SITE + "/wp-admin/admin-ajax.php", post)
    try:
        result = json.loads(body)
    except ValueError:
        return False, "HTTP %s, no JSON" % status
    ok = status == 200 and "errors" not in result
    return ok, "success" if ok else json.dumps(result)[:200]


def submit_gravity(opener, page_url, html, email):
    form = find_form(html, lambda a: a.get("id", "").startswith("gform_"))
    if not form:
        return False, "form not found on the page"
    values = {
        "input_1": PERSON["first"], "input_2": PERSON["last"], "input_3": email,
        "input_4": PERSON["phone"], "input_5": PERSON["company"], "input_6": PERSON["message"],
    }
    status, body = request(opener, page_url, fill(form, values))
    ok = "gform_confirmation" in body
    return ok, "confirmation shown" if ok else "HTTP %s, no confirmation (validation error?)" % status


def submit_elementor(opener, page_url, html, email):
    form = find_form(html, lambda a: "elementor-form" in a.get("class", ""))
    if not form:
        return False, "form not found on the page"
    values = {
        "form_fields[name]": PERSON["first"] + " " + PERSON["last"], "form_fields[email]": email,
        "form_fields[phone]": PERSON["phone"], "form_fields[company]": PERSON["company"],
        "form_fields[message]": PERSON["message"],
        "action": "elementor_pro_forms_send_form", "referrer": page_url,
    }
    status, body = request(opener, SITE + "/wp-admin/admin-ajax.php", fill(form, values))
    try:
        result = json.loads(body)
    except ValueError:
        return False, "HTTP %s, no JSON" % status
    return bool(result.get("success")), "success" if result.get("success") else json.dumps(result)[:200]


def submit_ninja(opener, page_url, html, email):
    nonce = re.search(r'"ajaxNonce":"([^"]+)"', html)
    form_id = re.search(r'\[ninja_form id=.?(\d+)|nfForms\.push|form\.id=\'(\d+)\'', html)
    form_id = re.search(r"form\.id='(\d+)'", html)
    fields = re.search(r"form\.fields=(\[.*?\]);nfForms", html, re.S)
    if not (nonce and form_id and fields):
        return False, "form not found on the page"
    values = {"name": PERSON["first"] + " " + PERSON["last"], "email": email, "message": PERSON["message"]}
    posted = {}
    for field in json.loads(fields.group(1)):
        posted[str(field["id"])] = {"id": field["id"], "value": values.get(field.get("key"), "")}
    form_data = {"id": form_id.group(1), "fields": posted, "settings": {}, "extra": {}}
    status, body = request(opener, SITE + "/wp-admin/admin-ajax.php", {
        "action": "nf_ajax_submit", "security": nonce.group(1), "formData": json.dumps(form_data),
    })
    try:
        result = json.loads(body)
    except ValueError:
        return False, "HTTP %s, no JSON" % status
    ok = not result.get("errors")
    return ok, "success" if ok else json.dumps(result.get("errors"))[:200]


def submit_formidable(opener, page_url, html, email):
    form = find_form(html, lambda a: "frm-show-form" in a.get("class", ""))
    if not form:
        return False, "form not found on the page"
    values = {
        "item_meta[1]": PERSON["first"], "item_meta[2]": PERSON["last"], "item_meta[3]": email,
        "item_meta[4]": "Dev test", "item_meta[5]": PERSON["message"],
    }
    status, body = request(opener, page_url, fill(form, values))
    ok = "frm_message" in body
    return ok, "confirmation shown" if ok else "HTTP %s, no confirmation (validation error?)" % status


def submit_forminator(opener, page_url, html, email):
    form = find_form(html, lambda a: "forminator-custom-form" in a.get("class", ""))
    if not form:
        return False, "form not found on the page"
    values = {
        "name-1-first-name": PERSON["first"], "name-1-last-name": PERSON["last"], "email-1": email,
        "phone-1": PERSON["phone"], "text-1": PERSON["company"], "textarea-1": PERSON["message"],
        "current_url": page_url,
    }
    status, body = request(opener, SITE + "/wp-admin/admin-ajax.php", fill(form, values), as_multipart=True)
    try:
        result = json.loads(body)
    except ValueError:
        return False, "HTTP %s, no JSON" % status
    ok = bool(result.get("success")) and bool((result.get("data") or {}).get("success", True))
    return ok, "success" if ok else json.dumps(result)[:200]


def submit_sureforms(opener, page_url, html, email):
    form = find_form(html, lambda a: "srfm-form" in a.get("class", ""))
    if not form:
        return False, "form not found on the page"
    by_slug = {
        "-first-name": PERSON["first"], "-last-name": PERSON["last"], "-email": email,
        "-phone": PERSON["phone"], "-company": PERSON["company"], "-message": PERSON["message"],
    }
    values = {}
    for name, _, _ in form["fields"]:
        for slug, value in by_slug.items():
            if name.startswith("srfm-") and name.endswith(slug):
                values[name] = value
    status, body = request(
        opener, SITE + "/wp-json/sureforms/v1/submit-form", fill(form, values),
        headers={"X-WP-Submit-Token": form["attrs"].get("data-submit-token", "")}, as_multipart=True,
    )
    try:
        result = json.loads(body)
    except ValueError:
        return False, "HTTP %s, no JSON" % status
    return bool(result.get("success")), "success" if result.get("success") else json.dumps(result)[:200]


# Builders whose test form has one "Name" field instead of first and last name.
SINGLE_NAME = ("elementor", "ninja-forms")

BUILDERS = [
    ("contact-form-7", submit_cf7),
    ("wpforms", submit_wpforms),
    ("fluent-forms", submit_fluent),
    ("gravity-forms", submit_gravity),
    ("elementor", submit_elementor),
    ("ninja-forms", submit_ninja),
    ("formidable", submit_formidable),
    ("forminator", submit_forminator),
    ("sureforms", submit_sureforms),
]


def find_value(node, wanted):
    """True when the value appears anywhere in the payload."""
    if isinstance(node, dict):
        return any(find_value(v, wanted) for v in node.values())
    if isinstance(node, list):
        return any(find_value(v, wanted) for v in node)
    return isinstance(node, str) and wanted in node


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("-")]
    verbose = "-v" in sys.argv[1:]
    chosen = [b for b in BUILDERS if not args or any(a.replace("cf7", "contact-form-7") in b[0] for a in args)]
    if not chosen:
        sys.exit("No builder matches: " + " ".join(args))

    mode = marked("lt-dev", "mode").strip()
    print("Site %s, mode: %s" % (SITE, mode))
    if mode == "live":
        print("Live mode: these test leads are sent to app.leadtrackr.io.")

    failed = 0
    for name, submit in chosen:
        page_url = "%s/test-%s/" % (SITE, name)
        email = "lt-test+%s-%s@example.com" % (name, RUN)
        opener = new_session()
        status, html = request(opener, page_url + "?gclid=" + COOKIES["_gcl_aw"].split(".")[-1])
        if status == 404:
            print("\n%-15s SKIP  no test page (builder not installed)" % name)
            continue

        ok, detail = submit(opener, page_url, html, email)
        # Matched on this run's own address, not on position: the capture log
        # is capped, so its length stops growing once it is full.
        sent = [c for c in captures() if find_value(c.get("payload"), email)]

        problems = []
        if not ok:
            problems.append("form submit failed: " + detail)
        if not sent:
            problems.append("the plugin sent no lead for this submission")
        payload = sent[-1]["payload"] if sent else {}
        user = payload.get("userData") or {}
        attribution = payload.get("attributionData") or {}
        if sent:
            if user.get("email") != email:
                problems.append("userData.email is %r" % user.get("email"))
            if not payload.get("channelFlow"):
                problems.append("channelFlow missing")
            if not attribution.get("gclid"):
                problems.append("attributionData.gclid missing")
            if name not in SINGLE_NAME and (user.get("firstName"), user.get("lastName")) != (PERSON["first"], PERSON["last"]):
                problems.append("userData name is %r %r" % (user.get("firstName"), user.get("lastName")))
            if (payload.get("deviceData") or {}).get("ipAddress") != VISITOR_IP:
                problems.append("deviceData.ipAddress is %r, expected the forwarded visitor IP" % (payload.get("deviceData") or {}).get("ipAddress"))
            if not str((payload.get("formData") or {}).get("uniqueEventId", "")).startswith("wp-"):
                problems.append("formData.uniqueEventId missing")
            internal = [k for k in (payload.get("formData") or {}).get("formFields", {}) if "nonce" in k or k.startswith("_wp")]
            if internal:
                problems.append("internal fields sent as form fields: " + ", ".join(internal))

        print("\n%-15s %s" % (name, "FAIL" if problems else "OK"))
        for problem in problems:
            print("   ! " + problem)
        if sent:
            form = payload.get("formData") or {}
            print("   form:        %s (id %s)" % (form.get("formName"), form.get("formId")))
            print("   userData:    " + ", ".join("%s=%s" % kv for kv in user.items() if kv[1]))
            print("   attribution: " + ", ".join(k for k, v in attribution.items() if v))
            print("   endpoint:    %s%s" % (sent[-1]["endpoint"], ", with API token" if sent[-1]["apiKeySent"] else ""))
            if len(sent) > 1:
                print("   ! sent %d times" % len(sent))
            if verbose:
                print(json.dumps(payload, indent=2, ensure_ascii=False))
        failed += bool(problems)

    print("\n%d of %d passed." % (len(chosen) - failed, len(chosen)))
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
