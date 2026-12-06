const { chromium } = require('playwright');
const fs = require('fs');
const OUT = process.argv[2];
let step = '';
(async () => {
  const b = await chromium.launch();
  const smsCode = async () => { const s = await b.newPage(); await s.goto('http://localhost:8080/sms'); const c = (await s.locator('.code').first().textContent()).trim(); await s.close(); return c; };
  const rec = async (name, fn) => {
    if (process.env.ONLY && !process.env.ONLY.split(',').includes(name)) return;
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const p = await ctx.newPage();
    // Capture des images de l'écran en haute définition (780x1688), horodatées.
    const dir = `${OUT}/${name}_frames`;
    fs.mkdirSync(dir, { recursive: true });
    const frames = [];
    let recording = true;
    const errs = [];
    let loop = Promise.resolve();
    const startCapture = () => { loop = (async () => {
      while (recording) {
        try {
          const buf = await p.screenshot({ type: 'jpeg', quality: 92, timeout: 3000 });
          const file = `${dir}/f${String(frames.length).padStart(5, '0')}.jpg`;
          fs.writeFileSync(file, buf);
          frames.push({ file, t: Date.now() / 1000 });
        } catch (e) { errs.push(String(e.message).split('\n')[0]); await new Promise((r) => setTimeout(r, 50)); }
      }
    })(); };
    const marks = [];
    const mark = (label) => { if (!marks.length) startCapture(); marks.push({ label, abs: Date.now() / 1000 }); };
    const wait = (ms) => p.waitForTimeout(ms);
    const btn = (n) => { step = n; return p.getByRole('button', { name: n, exact: true }).first(); };
    const typeIn = async (hint, text) => { await p.locator(`input[aria-label="${hint}"]`).first().click(); await wait(400); await p.keyboard.type(text, { delay: 110 }); await wait(400); };
    const keys = async (s, d = 320) => { for (const c of s) { await btn(c).click(); await wait(d); } };
    const tab = async (i) => { await p.mouse.click(390 * (2 * i + 1) / 8, 844 - 38); };
    const sem = async () => { await p.evaluate(() => document.querySelector('flt-semantics-placeholder')?.click()); await wait(800); };
    await fn({ p, wait, btn, typeIn, keys, tab, mark, sem });
    mark('end');
    await wait(300);
    recording = false;
    await loop;
    if (errs.length) console.log(name, 'erreurs de capture :', errs.length, [...new Set(errs)].slice(0, 3));
    await ctx.close();
    // Temps relatifs à la première image ; fichier ffconcat avec la durée de chaque image.
    const t0 = frames[0].t;
    for (const m of marks) m.t = m.abs - t0;
    const endT = marks[marks.length - 1].t;
    let list = 'ffconcat version 1.0\n';
    frames.forEach((fr, i) => {
      const next = i + 1 < frames.length ? frames[i + 1].t - t0 : endT + 0.5;
      list += `file '${fr.file}'\nduration ${Math.max(next - (fr.t - t0), 0.001).toFixed(3)}\n`;
    });
    list += `file '${frames[frames.length - 1].file}'\n`;
    fs.writeFileSync(`${OUT}/${name}.ffconcat`, list);
    fs.writeFileSync(`${OUT}/${name}.json`, JSON.stringify(marks, null, 1));
    console.log(name, marks.map((m) => `${m.label}@${m.t.toFixed(1)}`).join(' '));
  };

  await rec('pompiste', async ({ p, wait, btn, typeIn, keys, mark, sem }) => {
    await p.goto('http://localhost:8080/pompiste/'); await wait(6000); await sem();
    mark('login');
    await typeIn('ex. 104', '104'); await typeIn('4 chiffres', '2580'); await wait(500);
    await btn('Commencer mon service').click(); await wait(2200);
    mark('search');
    await typeIn('07 08 45 12 12', '07 08 45 12 12'); await btn('Rechercher').click(); await wait(2200);
    mark('amount');
    await btn('Gasoil').click(); await wait(700);
    await keys('1'); await btn('000').click(); await wait(350); await keys('0'); await wait(2500);
    mark('pinWrong');
    await btn('Faire valider par le client').click(); await wait(2200);
    await keys('9999'); await wait(2500);
    mark('success');
    await keys('4827'); await wait(3500);
    mark('next');
    await btn('Client suivant').click(); await wait(2500);
  });

  await rec('cadeau', async ({ p, wait, btn, typeIn, keys, mark, sem }) => {
    await p.goto('http://localhost:8080/pompiste/'); await wait(6000); await sem();
    await typeIn('ex. 104', '104'); await typeIn('4 chiffres', '2580'); await btn('Commencer mon service').click(); await wait(2000);
    await typeIn('07 08 45 12 12', '0708451212'); await btn('Rechercher').click(); await wait(2000);
    await btn('Gasoil').click(); await wait(300);
    mark('unlock');
    await keys('40'); await btn('000').click(); await wait(1500);
    await btn('Faire valider par le client').click(); await wait(1500);
    await keys('4827'); await wait(3500);
    mark('give');
    await btn('Remettre maintenant').click(); await wait(2500);
    await keys('4827'); await wait(4000);
  });

  await rec('client', async ({ p, wait, btn, typeIn, tab, mark, sem }) => {
    await p.goto('http://localhost:8080/client/'); await wait(6000); await sem();
    mark('welcome');
    await typeIn('07 08 45 12 12', '07 08 45 12 12'); await btn('Recevoir mon code par SMS').click(); await wait(1800);
    await typeIn('6 chiffres', await smsCode()); await wait(400);
    await btn('Valider le code').click(); await wait(1500);
    mark('card'); await wait(3500);
    mark('history'); await tab(1); await wait(4000);
    mark('rewards'); await tab(2); await wait(3500);
    mark('offers'); await tab(3); await wait(4500);
  });
  await b.close();
})().catch((e) => { console.error('ECHEC à « ' + step + ' »', e.message.split('\n')[0]); process.exit(1); });
