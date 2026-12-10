# xssverify

**Real-browser XSS execution checker.**

Most XSS scanners (Dalfox, XSStrike, and similar tools) flag a finding by checking whether your payload comes back *reflected* in the HTTP response. That's a useful signal, but it produces a lot of false positives: the payload might be HTML-escaped, sitting inert inside a JSON blob (common with React/Next.js server-rendered data), stripped by a WAF and partially re-assembled, etc. None of that means the script actually *ran*.

`xssverify` takes a different approach: it loads each URL in a real (headless) Chromium browser via [Playwright](https://playwright.dev) and listens for an actual JavaScript dialog event (`alert`/`confirm`/`prompt`) firing. If a dialog fires, the payload genuinely executed — full stop. If it doesn't, the page loaded fine but nothing ran, regardless of what the raw response body looked like.

This is meant to slot in **after** a payload-generating tool (Dalfox, XSStrike, ffuf with custom payloads, manual Burp testing, whatever) as a confirmation step — not to replace payload discovery itself.

## Install

```bash
git clone https://github.com/Harmonical-hash/XSS-verification-tool.git
cd XSS-verification-tool
npm install
```

The `postinstall` step downloads a Playwright-managed Chromium build the first time (a few hundred MB). If you already have Playwright's browsers installed elsewhere, set `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1` before `npm install` to skip it.

### Make it a global command (optional)

```bash
sudo ln -s "$(pwd)/xss-verify.js" /usr/local/bin/xssverify
sudo chmod +x /usr/local/bin/xssverify
```

Now `xssverify` works from anywhere.

### Optional: nicer banner

The intro animation uses `figlet` if it's installed (falls back to plain text if not):

```bash
sudo apt install figlet   # Debian/Kali/Ubuntu
```

Set `XSSVERIFY_NO_BANNER=1` to skip the animation entirely — useful in CI or when piping output.

## Usage

```bash
# Test one or more URLs directly
xssverify 'https://target.tld/search?q=<script>alert(1)</script>'

# Test a batch of candidate/POC URLs from a file (one per line)
xssverify --file poc_urls.txt
```

A common workflow is to pull the proof-of-concept URLs a payload-generating tool already found and pipe them straight in. For example, with Dalfox:

```bash
grep -oP '(?<=\[POC\]\[R\]\[GET\]\[inHTML\] ).*' dalfox_results.txt > poc_urls.txt
xssverify --file poc_urls.txt
```

### Output

```
[CONFIRMED XSS]  -> a real dialog fired. Genuine, working XSS.
[no execution]   -> loaded fine, nothing executed. Not exploitable here.
[ERROR]          -> page failed to load (timeout, DNS error, etc).
```

Exit code is `2` if anything was confirmed (useful for gating a CI step), `0` otherwise.

## Why this matters

A real example from testing a Next.js app: a payload like `</script><svg onload=alert(1)>` would show up as "reflected" in several scanners' output, because the string technically appeared in the response. But it was actually sitting inside a server-rendered JSON blob with its `<`/`>` characters Unicode-escaped (`\u003c`/`\u003e`) specifically to prevent script-tag breakout — a deliberate framework protection, not a bug. `xssverify` against the same URL correctly reports `[no execution]`, because nothing runs. This kind of false positive is common enough with pure reflection-based scanners that a real-browser confirmation step is worth having in the pipeline.

## Legal / responsible use

**Only run this against systems you own, or have explicit written authorization to test** (e.g. a bug bounty program's in-scope assets). Running active security tooling against systems without authorization is illegal in most jurisdictions. The author takes no responsibility for misuse.

## License

MIT — see [LICENSE](LICENSE). Created by **Harmonical**.