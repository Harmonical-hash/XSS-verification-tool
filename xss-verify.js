#!/usr/bin/env node
/*
 * xssverify — real-browser XSS execution checker
 *
 * Unlike scanners that just check whether a payload is *reflected* in a
 * response, xssverify loads each URL in a real (headless) browser and
 * listens for an actual JS dialog (alert/confirm/prompt) firing. That is
 * the difference between "the string showed up in the HTML" and "the
 * payload genuinely executed" — the former is frequently a false
 * positive (escaped output, a payload sitting inert inside a JSON blob,
 * a WAF-mangled copy, etc).
 *
 * created by Harmonical
 * https://github.com/Harmonical-hash/xssverify
 */

const { chromium } = require('playwright');
const fs = require('fs');
const { execSync } = require('child_process');

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function matrixRain() {
  const rows = process.stdout.rows || 24;
  const cols = process.stdout.columns || 80;
  const chars = 'アイウエオカキクケコサシスセソタチツテト0123456789XSS';
  const numCols = Math.floor(cols / 2);
  const dropY = new Array(numCols).fill(0).map(() => -Math.floor(Math.random() * rows));

  console.clear();
  process.stdout.write('\x1b[?25l');

  for (let frame = 0; frame < 60; frame++) {
    const grid = Array.from({ length: rows }, () => new Array(cols).fill(' '));
    for (let c = 0; c < numCols; c++) {
      const y = dropY[c];
      if (y >= 0 && y < rows) {
        const ch = chars[Math.floor(Math.random() * chars.length)];
        grid[y][c * 2] = `\x1b[1m\x1b[32m${ch}\x1b[0m`;
      }
      if (y - 1 >= 0 && y - 1 < rows) {
        const ch = chars[Math.floor(Math.random() * chars.length)];
        grid[y - 1][c * 2] = `\x1b[2m\x1b[32m${ch}\x1b[0m`;
      }
      dropY[c]++;
      if (dropY[c] > rows + Math.random() * 10) {
        dropY[c] = -Math.floor(Math.random() * 10);
      }
    }
    const output = grid.map(row => row.join('')).join('\n');
    process.stdout.write('\x1b[H' + output);
    await sleep(45);
  }
  console.clear();
  process.stdout.write('\x1b[?25h');
}

async function printBanner() {
  if (process.env.XSSVERIFY_NO_BANNER) return;
  await matrixRain();
  let banner;
  try {
    banner = execSync('figlet -f big "XSS Verify"', { encoding: 'utf-8' });
  } catch (e) {
    banner = '===== XSS VERIFY =====\n';
  }
  const lineCount = banner.split('\n').length;
  const glitchStyles = ['\x1b[2m\x1b[37m', '\x1b[1m\x1b[37m', '\x1b[2m\x1b[97m', '\x1b[1m\x1b[97m'];
  for (let i = 0; i < 20; i++) {
    const style = glitchStyles[Math.floor(Math.random() * glitchStyles.length)];
    process.stdout.write(style + banner + '\x1b[0m');
    await sleep(55);
    process.stdout.write('\x1b[' + lineCount + 'A\x1b[J');
  }
  process.stdout.write('\x1b[1m\x1b[97m' + banner + '\x1b[0m\n');

  const credit = ' created by Harmonical ';
  for (let i = 0; i < 4; i++) {
    process.stdout.write('\x1b[2m\x1b[30m\x1b[47m' + credit + '\x1b[0m');
    await sleep(90);
    process.stdout.write('\r' + ' '.repeat(credit.length) + '\r');
    await sleep(90);
  }
  process.stdout.write('\x1b[1m\x1b[30m\x1b[47m' + credit + '\x1b[0m\n');
  console.log('\x1b[1m\x1b[37mReal-browser XSS execution checker\x1b[0m\n');
}

function printUsage() {
  console.log(`\x1b[1mUSAGE:\x1b[0m
  xssverify <url1> [url2] [url3] ...
  xssverify --file <path-to-file.txt>

\x1b[1mOPTIONS:\x1b[0m
  --file <path>   Read newline-separated URLs from a file instead of argv
  --help, -h      Show this message

\x1b[1mOUTPUT:\x1b[0m
  \x1b[1m\x1b[92m[CONFIRMED XSS]\x1b[0m  -> a real dialog fired. Genuine, working XSS.
  \x1b[90m[no execution]\x1b[0m   -> loaded fine, nothing executed. Not exploitable here.
  \x1b[1m\x1b[91m[ERROR]\x1b[0m          -> page failed to load (timeout, DNS error, etc).

Set XSSVERIFY_NO_BANNER=1 to skip the intro animation (useful in CI/scripts).

\x1b[1mLEGAL:\x1b[0m Only run this against targets you own or are explicitly
authorized to test. See LICENSE / README for the full disclaimer.
`);
}

async function testUrl(browser, url) {
  const page = await browser.newPage();
  let fired = false;
  let dialogMessage = '';
  page.on('dialog', async (dialog) => {
    fired = true;
    dialogMessage = dialog.message();
    await dialog.dismiss();
  });
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.waitForTimeout(3000);
  } catch (e) {
    console.log(`  \x1b[1m\x1b[91m[ERROR]\x1b[0m ${url} -> ${e.message}`);
    await page.close();
    return { url, status: 'error', error: e.message };
  }
  if (fired) {
    console.log(`  \x1b[1m\x1b[92m[CONFIRMED XSS]\x1b[0m ${url}`);
    console.log(`      dialog said: "${dialogMessage}"`);
  } else {
    console.log(`  \x1b[90m[no execution]\x1b[0m  ${url}`);
  }
  await page.close();
  return { url, status: fired ? 'confirmed' : 'no_execution', dialogMessage: fired ? dialogMessage : undefined };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args[0] === '--help' || args[0] === '-h') {
    await printBanner();
    printUsage();
    process.exit(0);
  }

  await printBanner();

  let urls;
  if (args[0] === '--file') {
    if (!args[1]) {
      console.log('Error: --file needs a path.');
      process.exit(1);
    }
    urls = fs.readFileSync(args[1], 'utf-8').split('\n').map(l => l.trim()).filter(l => l.length > 0);
  } else {
    urls = args;
  }

  console.log(`Testing ${urls.length} URL(s) for real dialog execution...\n`);
  const browser = await chromium.launch({ headless: true });
  const results = [];
  for (const url of urls) {
    results.push(await testUrl(browser, url));
  }
  await browser.close();

  const confirmed = results.filter(r => r.status === 'confirmed').length;
  const errors = results.filter(r => r.status === 'error').length;
  console.log(`\nDone. ${confirmed} confirmed, ${results.length - confirmed - errors} clean, ${errors} errored.`);

  process.exit(confirmed > 0 ? 2 : 0);
}

main();