import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

async function runBeta(overrides, exercise) {
  const dir = await mkdtemp(path.join(process.env.TMPDIR || tmpdir(), 'invoice-beta-'));
  const probe = createServer().listen(0,'127.0.0.1');
  await once(probe,'listening');
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const server = spawn(process.execPath, ['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)], { env: { ...process.env, INVOICE_MODE:'beta', INVOICE_DB_PATH:path.join(dir,'local.db'), NEON_AUTH_BASE_URL:'', NEON_AUTH_COOKIE_SECRET:'', INVOICE_BETA_DB_DIR:'', INVOICE_BETA_ORIGIN:`http://127.0.0.1:${port}`, ...overrides, ...(overrides.NEON_AUTH_BASE_URL ? { INVOICE_BETA_DB_DIR:path.join(dir,'accounts') } : {}) } });
  const closed = new Promise(resolve => server.once('close', resolve));
  try {
    const root = await new Promise((resolve, reject) => {
      let log = '';
      const timer = setTimeout(() => reject(new Error(log)), 15000);
      server.once('error', error => { clearTimeout(timer); reject(error); });
      server.once('exit', () => { clearTimeout(timer); reject(new Error(log)); });
      server.stdout.on('data', data => { log += data; const url = log.match(/http:\/\/127\.0\.0\.1:[1-9]\d*/); if (url && log.includes('Ready')) { clearTimeout(timer); resolve(url[0]); } });
    });
    await exercise(root);
  } finally {
    server.kill(); await closed; await rm(dir,{recursive:true,force:true});
  }
}

for (const mode of ['local', 'beta', 'public']) test(`Bantuan dan konfirmasi sesuai mode ${mode}`, () => runBeta({ INVOICE_MODE: mode }, async root => {
  const html = async path => {
    const response = await fetch(root + path, { redirect: 'manual' });
    assert.equal(response.status, 200, path);
    return response.text();
  };
  const help = await html('/bantuan');
  const guide = help.match(/<a[^>]*href="([^"]+)"[^>]*aria-labelledby="help-guide"/)?.[1];
  assert.equal(guide, mode === 'local' ? '#panduan' : '/#panduan');
  const target = mode === 'local' ? help : await html('/');
  assert.match(target, /<ol[^>]*id="panduan"[^>]*tabindex="-1"/i);
  assert.equal(target.match(/<img[^>]*alt="[^"]+"[^>]*src="\/panduan\//g)?.length, 3);
  const confirmation = await html('/konfirmasi');
  const login = await html('/masuk');
  if (mode === 'public') {
    assert.match(help, /href="\/konfirmasi"/);
    assert.match(login, /href="\/konfirmasi"/);
    assert.match(confirmation, /<form[^>]*action="\/api\/session\/confirm"/);
    assert.match(confirmation, /formaction="\/api\/session\/resend-confirmation"/i);
  } else {
    assert.doesNotMatch(help, /href="\/konfirmasi"|Kirim ulang kode/);
    assert.doesNotMatch(login, /href="\/konfirmasi"/);
    assert.doesNotMatch(confirmation, /<form|href="\/daftar"|Kirim ulang kode/i);
    assert.match(confirmation, /href="\/masuk"/);
  }
  if (mode === 'local') assert.doesNotMatch(help, /href="\/lupa-sandi"/);
  if (mode === 'beta') assert.match(help, /href="\/lupa-sandi"/);
}));

for (const [label, config] of [['beta tanpa konfigurasi', {}], ['Vercel dengan mode lokal', { INVOICE_MODE:'local', VERCEL:'1' }]]) test(`${label} tidak membuka data maupun dashboard lokal`, () => runBeta(config, async root => {
    const calls = [['GET','/api/invoices'],['POST','/api/invoices'],['GET','/api/invoices/1'],['PATCH','/api/invoices/1'],['DELETE','/api/invoices/1'],['GET','/api/invoices/backup'],['POST','/api/invoices/backup'],['GET','/api/invoices/report'],['GET','/api/clients/suggestions'],['POST','/api/invoices/1/payments'],['PATCH','/api/invoices/1/payments/1'],['POST','/api/invoices/1/revision']];
    for (const [method, endpoint] of calls) {
      const r = await fetch(root + endpoint, { method });
      assert.equal(r.status, 503, `${method} ${endpoint}`);
      assert.match(r.headers.get('cache-control') ?? '', /no-store/);
    }
    const landing = await fetch(root, {redirect:'manual'});
    assert.equal(landing.status,200);
    const publicHtml = await landing.text();
    assert.doesNotMatch(publicHtml, /<a[^>]*href="\/daftar"/);
    assert.match(publicHtml, /Coba contoh tanpa daftar/);
    assert.match(publicHtml,/href="#konten-utama"[^>]*>Lewati ke konten/);
    assert.match(publicHtml,/aria-label="Navigasi halaman depan"/);
    assert.match(publicHtml,/href="#cara-kerja"[^>]*>Cara kerja/);
    assert.match(publicHtml,/href="#faq"[^>]*>FAQ/);
    assert.match(publicHtml,/Demo · Data contoh, tidak disimpan/);
    assert.match(publicHtml,/Coba catat pembayaran Rp100\.000/);
    assert.match(publicHtml,/Pertanyaan umum/);
    assert.match(publicHtml,/property="og:image"/);
    assert.match(publicHtml,/<a(?=[^>]*class="footer-help")(?=[^>]*href="\/bantuan")[^>]*><svg[^>]*aria-hidden="true"[^>]*>.*?<\/svg>Bantuan<\/a>/);
    assert.match(publicHtml,/href="\/privasi"/);
    for (const [path, heading] of [['/bantuan','Bantuan'],['/privasi','Privasi']]) {
      const info = await fetch(root+path,{redirect:'manual'});
      assert.equal(info.status,200);
      const html = await info.text();
      assert.match(html,new RegExp(`<h1[^>]*>${heading}</h1>`));
      assert.match(html, new RegExp(`<a(?=[^>]*href="${path}")(?=[^>]*aria-current="page")[^>]*>`));
      if (path === '/bantuan') assert.match(html, /<a[^>]*href="\/#panduan"[^>]*>/);
    }
    for (const [path, href, label] of [['/masuk','/','beranda'],['/daftar','/','beranda'],['/lupa-sandi','/masuk','halaman masuk'],['/reset-sandi','/lupa-sandi','pemulihan'],['/konfirmasi','/masuk','halaman masuk'],['/bantuan','/','beranda'],['/privasi','/','beranda']]) {
      const html = await (await fetch(root + path)).text();
      const back = html.match(new RegExp(`<a[^>]*href="${href}"[^>]*>(?:(?!</a>)[\\s\\S])*?Kembali ke ${label}</a>`))?.[0];
      assert.ok(back?.includes('back-link') && back.includes('<svg') && back.includes('aria-hidden="true"'), `Tautan kembali di ${path}`);
      assert.match(html, /<nav[^>]*aria-label="Navigasi halaman"/);
    }
    const forgotHtml = await (await fetch(root + '/lupa-sandi')).text();
    assert.match(forgotHtml, /Kirim kode pemulihan/);
    assert.doesNotMatch(forgotHtml, /Sudah punya kode\?|href="\/reset-sandi"/);
    const resetPage = await fetch(root + '/reset-sandi');
    const resetHtml = await resetPage.text();
    assert.equal(resetPage.status, 200);
    assert.match(resetHtml, /Belum dapat kode\?/);
    assert.match(resetHtml, /<a[^>]*href="\/lupa-sandi"[^>]*>Minta kode baru<\/a>/);
    assert.match(publicHtml,/Panduan singkat/);
    // Native fragment navigation only reveals a closed disclosure if the target is inside it.
    assert.match(publicHtml, /<details(?![^>]*\bopen\b)[^>]*><summary[^>]*>Panduan singkat[^<]*<\/summary><ol[^>]*id="panduan"/);
    for (const img of ['buat-invoice','simpan-pdf','catat-dp']) {
      assert.match(publicHtml, new RegExp(`/panduan/${img}\\.webp`));
      const asset = await fetch(root + `/panduan/${img}.webp`);
      assert.equal(asset.status, 200);
      assert.match(asset.headers.get('content-type'), /^image\/webp/);
    }
    assert.match(publicHtml,/<summary[^>]*>Invoice dikirim otomatis\?<\/summary>/);
    assert.match(publicHtml,/<summary[^>]*>Bisa catat DP atau cicilan\?<\/summary>/);
    assert.match(publicHtml,/<summary[^>]*>Toko lain bisa melihat invoice saya\?<\/summary>/);
    assert.doesNotMatch(publicHtml, /Daftar invoice<\/h1>/);
    const workspace = await fetch(root+'/ruang-kerja',{redirect:'manual'});
    assert.equal(workspace.status,307);
    assert.equal(new URL(workspace.headers.get('location'),root).pathname,'/masuk');
    const page = await fetch(root + '/profil-bisnis', {redirect:'manual'});
    assert.equal(page.status, 307);
    assert.equal(new URL(page.headers.get('location'),root).pathname,'/masuk');
}));

for (const storage of ['beta','public']) test(`${storage}: memisahkan invoice, rekap, cadangan dan tab lama`, async () => {
  const users = ['a','b','c'].map((name,i) => ({ id:`00000000-0000-4000-8000-00000000000${i+1}`, aud:'authenticated', role:'authenticated', email:`${name}@example.test`, app_metadata:{}, user_metadata:{}, emailVerified:true, created_at:'2026-01-01T00:00:00Z' }));
  // Local Auth API fixture only. The real SDK, app routes, cookies and SQLite run end-to-end.
  const auth = createServer(async (request,response) => {
    const url = new URL(request.url,'http://127.0.0.1');
    const send = (status,data,headers={}) => { response.writeHead(status,{'Content-Type':'application/json',...headers}); response.end(JSON.stringify(data)); };
    if (['/email-otp/verify-email','/sign-up/email','/email-otp/send-verification-otp','/sign-out'].includes(url.pathname)) {
      for await (const ignored of request) { void ignored; }
      return send(200, {status:true, success:true});
    }
    if (url.pathname === '/email-otp/request-password-reset' || url.pathname === '/email-otp/reset-password') {
      const chunks = []; for await (const chunk of request) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString());
      if (url.pathname.endsWith('/request-password-reset')) return send(200,{success:true});
      if (body.email === users[0].email && body.otp === '123456' && body.password === 'new-fixture-password') return send(200,{success:true});
      return send(400,{code:'INVALID_OTP'});
    }
    if (url.pathname === '/sign-in/email' && request.method === 'POST') {
      const chunks = []; for await (const chunk of request) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString());
      const user = users.find(u => u.email === body.email);
      if (user && body.password === 'fixture-only') return send(200,{user}, {'Set-Cookie':`__Secure-neon-auth.session_token=${user.id}; Path=/; Secure; HttpOnly; SameSite=Lax`});
    }
    if (url.pathname === '/get-session') {
      const id = request.headers.cookie?.match(/neon-auth\.session_token=([^;]+)/)?.[1];
      const user = users.find(u => u.id === id);
      return send(200,user ? { user, session:{id:'fixture-session',userId:id,expiresAt:'2035-01-01T00:00:00Z'} } : null);
    }
    send(401,{code:'INVALID_CREDENTIALS'});
  }).listen(0,'127.0.0.1');
  await once(auth,'listening');
  let pg, listener;
  try {
    if (storage === 'public') {
      pg = await PGlite.create();
      await pg.exec(await readFile(new URL('../sql/invoice-postgres.sql', import.meta.url), 'utf8'));
      await pg.exec('CREATE ROLE invoice_runtime LOGIN IN ROLE invoice_app');
      listener = new PGLiteSocketServer({db:pg, port:0, host:'127.0.0.1',maxConnections:1});
      await listener.start();
    }
    await runBeta({ NEON_AUTH_BASE_URL:`http://127.0.0.1:${auth.address().port}`, NEON_AUTH_COOKIE_SECRET:'qa-only-cookie-secret-not-used-outside-tests', INVOICE_BETA_USERS:users.slice(0,2).map(x=>x.id).join(','), INVOICE_MODE:storage, ...(listener ? { INVOICE_DATABASE_URL:`postgres://invoice_runtime@${listener.getServerConn()}/postgres`, INVOICE_PG_POOL_MAX:'1' } : {}) }, async root => {
      const logIn = user => fetch(root+'/api/session/login',{ method:'POST', redirect:'manual', headers:{origin:root}, body:new URLSearchParams({email:user.email,password:'fixture-only'}) });
      const home = await (await fetch(root)).text();
      assert.match(home, storage === 'public' ? /href="\/daftar"[^>]*>Buat akun gratis/ : /href="\/masuk"[^>]*>Masuk ke akun/);
      if (storage === 'public') {
        const recover = (action, form, origin=root) => fetch(root+'/api/session/'+action,{method:'POST',redirect:'manual',headers:{origin,accept:'application/json'},body:new URLSearchParams(form)});
        const [known, unknown] = await Promise.all([recover('forgot',{email:users[0].email}),recover('forgot',{email:'unknown@example.test'})]);
        assert.equal(known.status,202);
        assert.equal(unknown.status,202);
        const expectedRecovery = { message: 'Kalau email ini terdaftar, kode pemulihan akan dikirim. Cek kotak masuk atau folder spam.', confirm: false, reset: true };
        assert.deepEqual(await known.json(), expectedRecovery);
        assert.deepEqual(await unknown.json(), expectedRecovery);
        assert.equal(known.headers.getSetCookie().length,0);
        const reset = {email:users[0].email,token:'123456',password:'new-fixture-password',confirmation:'new-fixture-password'};
        assert.equal((await recover('reset',reset,'https://other.example')).status,403);
        assert.equal((await recover('reset',{...reset,confirmation:'not-the-same'})).status,400);
        assert.equal((await recover('reset',{...reset,token:'111111'})).status,400);
        const changed = await recover('reset',reset);
        assert.equal(changed.status,303);
        assert.equal(new URL(changed.headers.get('location')).pathname,'/masuk');
        assert.equal(changed.headers.getSetCookie().length,0);
        const resend = (email, origin=root) => fetch(root+'/api/session/resend-confirmation',{method:'POST',headers:{origin,accept:'application/json'},body:new URLSearchParams({email})});
        assert.equal((await resend('not-email')).status,400);
        assert.equal((await resend('new@example.test','https://other.example')).status,403);
        const sent = await resend('new@example.test');
        assert.equal(sent.status,202);
        assert.deepEqual(await sent.json(),await (await resend('unknown@example.test')).json());
        assert.equal(sent.headers.getSetCookie().length,0);
        assert.match(sent.headers.get('cache-control'), /no-store/);
        const signup = await fetch(root+'/api/session/signup',{method:'POST',headers:{origin:root},body:new URLSearchParams({email:'new@example.test',password:'fixture-only-123'})});
        assert.equal(signup.status,202,await signup.text());
        assert.equal(signup.headers.getSetCookie().length,0);
        const confirmation = await fetch(root+'/api/session/confirm',{method:'POST',redirect:'manual',headers:{origin:root},body:new URLSearchParams({email:'new@example.test',token:'123456'})});
        assert.equal(confirmation.status,303);
        assert.equal(confirmation.headers.getSetCookie().length,0);
        assert.equal(new URL(confirmation.headers.get('location')).pathname,'/masuk');
        assert.equal(new URL(confirmation.headers.get('location')).searchParams.get('terkonfirmasi'),'1');
        assert.match(await (await fetch(root+'/daftar')).text(),/minlength="12"/i);
      }
      const inlineError = await fetch(root+'/api/session/login',{method:'POST',headers:{origin:root,accept:'application/json'},body:new URLSearchParams({email:'rusak',password:'fixture-only'})});
      assert.equal(inlineError.status,400);
      assert.equal((await inlineError.json()).message,'Periksa alamat email.');
      assert.match(inlineError.headers.get('cache-control'), /no-store/);
      const [ar,br,cr] = await Promise.all(users.map(logIn));
      assert.equal(ar.status,303,await ar.text());
      assert.equal(br.status,303,await br.text());
      assert.equal(cr.status,storage === 'beta' ? 403 : 303);
      assert.ok(ar.headers.getSetCookie().some(line => line.includes('HttpOnly') && line.includes('neon-auth.session_token')));
      const cookie = response => response.headers.getSetCookie().map(line=>line.split(';',1)[0]).join('; ');
      assert.equal(new URL(ar.headers.get('location'),root).pathname,'/ruang-kerja');
      const a=cookie(ar), b=cookie(br);
      const page = await fetch(root+'/invoices/new',{headers:{cookie:a}});
      assert.equal(page.status,200);
      const workspace = await page.text();
      assert.match(workspace,new RegExp(users[0].id));
      assert.match(workspace, /<form[^>]*action="\/api\/session\/logout"[^>]*>.*?Keluar<\/button>/);
      const logout = await fetch(root+'/api/session/logout',{method:'POST',redirect:'manual',headers:{origin:root,cookie:a}});
      assert.equal(logout.status,303);
      assert.equal(new URL(logout.headers.get('location')).pathname,'/masuk');
      assert.ok(logout.headers.getSetCookie().some(line => line.startsWith('invoice-workspace=') && /Max-Age=0/i.test(line)));
      assert.equal((await fetch(root+'/ruang-kerja',{redirect:'manual'})).status,307);
      assert.equal((await logIn(users[0])).status,303);
      const req=(who,endpoint,method='GET',body,origin=root,expected=who===a ? users[0].id : who===b ? users[1].id : '',headers={})=>fetch(root+endpoint,{method,headers:{cookie:who,origin,...(expected ? {'x-invoice-workspace':expected} : {}),...(body ? {'content-type':'application/json'} : {}),...headers},body:body && JSON.stringify(body)});
      const payload={client_name:'Nama Khusus A',issue_date:'2026-01-01',due_date:'2026-01-02',items:[{description:'Uji',quantity:1,unit_price:10}]};
      assert.equal((await req('', '/api/invoices')).status,401);
      assert.equal((await req(a, '/api/invoices','POST',payload,'https://different.example')).status,403);
      const created=await req(a,'/api/invoices','POST',payload);
      assert.equal(created.status,201); const {id}=await created.json();
      const other=`/api/invoices/${id}`;
      const [own,foreign,list,backup,suggestions,report] = await Promise.all([
        req(a,other),req(b,other),req(b,'/api/invoices'),req(b,'/api/invoices/backup'),req(b,'/api/clients/suggestions?q=Nama'),req(b,'/api/invoices/report?kind=issued&month=2026-01'),
      ]);
      assert.equal(own.status,200); assert.equal(foreign.status,404);
      assert.deepEqual(await list.json(),[]);
      assert.equal((await req(b,'/api/invoices','POST',payload,root,users[0].id)).status,409);
      const changedAccount = await req(b,'/api/invoices','GET',undefined,root,users[0].id);
      assert.equal(changedAccount.status,409);
      assert.equal(changedAccount.headers.get('x-invoice-workspace-changed'),'1');
      assert.equal((await req(b,'/api/invoices','POST',payload,root,'')).status,409);
      assert.deepEqual(await (await req(b,'/api/invoices')).json(),[]);
      assert.doesNotMatch(await backup.text(),/Nama Khusus A/);
      assert.deepEqual(await suggestions.json(),[]);
      assert.doesNotMatch(await report.text(),/Nama Khusus A/);
      assert.equal((await req(b,other,'PATCH',{client_name:'B'})).status,404);
      assert.equal((await req(b,other,'PATCH',{status:'archived',reason:'Uji'})).status,404);
      const verify=await req(a,other); assert.equal((await verify.json()).client_name,payload.client_name);
      assert.match(verify.headers.get('cache-control'),/private, no-store/);
      const altered = b.replace(/invoice-workspace=[^;]*/,`invoice-workspace=${users[0].id}`);
      assert.equal((await req(altered,other,'GET',undefined,root,users[1].id)).status,404);
      const editVersion = own.headers.get('Invoice-Edit-Version');
      assert.match(editVersion, /^[a-f0-9]{64}$/);
      const precondition = { 'If-Invoice-Version': editVersion };
      assert.equal((await req(b,other,'PATCH',{notes:'B'},root,users[1].id,precondition)).status,404);
      assert.equal((await req(a,other,'PATCH',{notes:'Terbaru',sender_country_code:'ID',client_country_code:'SG'},root,users[0].id,precondition)).status,200);
      const stale = await req(a,other,'PATCH',{notes:'Kedaluwarsa'},root,users[0].id,precondition);
      assert.equal(stale.status,409);
      assert.equal(stale.headers.get('x-invoice-workspace-changed'), null);
      assert.equal((await stale.json()).code,'invoice_edit_conflict');
      assert.equal((await (await req(a,other)).json()).notes,'Terbaru');
      const approve = { action: 'approve_price' };
      for (const status of ['sent','paid']) assert.equal((await req(a,'/api/invoices','POST',{...payload,status})).status,400);
      const second = await (await req(b,'/api/invoices','POST',payload)).json();
      const secondPath = `/api/invoices/${second.id}`;
      const secondDetail = await req(b,secondPath);
      assert.equal(secondDetail.headers.get('Invoice-Can-Approve'), '1');
      const secondVersion = secondDetail.headers.get('Invoice-Edit-Version');
      const secondHeaders = { 'If-Invoice-Version': secondVersion };
      // Separate SQLite workspaces can both assign id 1. Test isolation before B creates its own draft.
      assert.equal((await req(b,other,'PATCH',approve,root,users[0].id,precondition)).status,409);
      assert.equal((await req(b,other,'PATCH',approve,root,users[1].id,precondition)).status,secondPath === other ? 409 : 404);
      assert.equal((await req(b,secondPath,'PATCH',{status:'sent'})).status,400);
      const secondLock = await req(b,secondPath,'PATCH',approve,root,users[1].id,secondHeaders);
      assert.equal(secondLock.status,200);
      assert.equal((await secondLock.json()).price_approved_by,users[1].id);
      const lockedHeaders = { 'If-Invoice-Version': secondLock.headers.get('Invoice-Edit-Version') };
      assert.equal((await req(b,secondPath,'PATCH',{notes:'ubah'},root,users[1].id,lockedHeaders)).status,400);
      assert.equal((await req(b,secondPath,'PATCH',{status:'sent'},root,users[1].id,lockedHeaders)).status,200);
      const patch = (body, version) => req(a, other, 'PATCH', body, root, users[0].id, version ? { 'If-Invoice-Version': version } : {});
      const current = (await req(a,other)).headers.get('Invoice-Edit-Version');
      assert.equal((await patch({status:'sent'})).status,400);
      assert.equal((await patch(approve)).status,400);
      assert.equal((await patch(approve,editVersion)).status,409);
      assert.equal((await patch({...approve,notes:'ubah'},current)).status,400);
      const locked = await patch(approve,current);
      assert.equal(locked.status,200,await locked.clone().text());
      const next = locked.headers.get('Invoice-Edit-Version');
      assert.notEqual(next,current);
      const approval = await locked.json();
      assert.ok(approval.price_approved_at);
      assert.equal(approval.sender_country_code,'ID');
      assert.equal(approval.client_country_code,'SG');
      assert.equal((await patch({client_country_code:'JP'},next)).status,400);
      assert.equal(approval.price_approved_by, users[0].id);
      const snapshot = await (await req(a,'/api/invoices/backup')).json();
      const draft = snapshot.invoices.find(row => row.id === id);
      const restoreDraft = (who, row) => req(who, '/api/invoices/backup', 'POST', { ...snapshot, invoices: [row] });
      const same = await restoreDraft(a, draft);
      assert.equal(same.status, 200, await same.clone().text());
      assert.deepEqual(await same.json(), { restored: 0, skipped: 1 });
      assert.equal((await restoreDraft(b, draft)).status, 400);
      assert.equal((await restoreDraft(a, { ...draft, notes: 'ubah' })).status, 400);
      for (const key of ['sender_country_code','client_country_code']) {
        assert.equal((await restoreDraft(a, { ...draft, [key]:'JP' })).status, 400);
      }
      assert.equal((await restoreDraft(a, { ...draft, price_approved_at: '' })).status, 400);
      assert.equal((await restoreDraft(a, { ...draft, price_audit: '' })).status, 400);
      const { draft_proof: proof, ...unsigned } = draft;
      assert.match(proof, /^[0-9a-f]{64}$/);
      assert.equal((await restoreDraft(a, unsigned)).status, 400);
      assert.equal((await restoreDraft(a, { ...draft, items: [{ ...draft.items[0], unit_price: 1 }] })).status, 400);
      if (storage === 'beta') {
        await runBeta({ NEON_AUTH_BASE_URL:`http://127.0.0.1:${auth.address().port}`, NEON_AUTH_COOKIE_SECRET:'qa-only-cookie-secret-not-used-outside-tests', INVOICE_BETA_USERS:users[0].id }, async fresh => {
          const call = (endpoint, method, body) => fetch(fresh + endpoint, { method, headers: { cookie:a, origin:fresh, 'x-invoice-workspace':users[0].id, 'content-type':'application/json' }, body: JSON.stringify(body) });
          const result = await call('/api/invoices/backup', 'POST', snapshot);
          assert.equal(result.status, 200, await result.clone().text());
          assert.equal((await result.json()).restored, 1);
          const [saved] = await (await call('/api/invoices', 'GET')).json();
          assert.equal(saved.price_approved_at, draft.price_approved_at);
          assert.equal((await call(`/api/invoices/${saved.id}`, 'PATCH', { notes:'ubah' })).status, 400);
        });
      }
      assert.equal((await patch({notes:'ubah'},current)).status,409);
      for (const change of [{notes:'ubah'}, {tax_rate:0.5}, {items:payload.items}, {status:'archived',reason:'Uji'}, {price_approved_at:''}, {status:'sent',notes:'ubah'}]) {
        assert.equal((await patch(change,next)).status,400);
      }
      assert.equal((await patch({status:'sent'})).status,400);
      assert.equal((await patch({status:'sent'},next)).status,200);
      const replacement = await (await req(a,other+'/revision','POST')).json();
      const pathRevision = `/api/invoices/${replacement.id}`;
      const edit = await req(a,pathRevision,'PATCH',{tax_rate:0.2,reason:'Koreksi pajak'});
      assert.equal((await edit.json()).price_history[0].actor,users[0].id);
      const archiveRevision = await (await req(a,'/api/invoices/backup')).json();
      const row = archiveRevision.invoices.find(i=>i.id===replacement.id);
      const restoreRevision = item => req(a,'/api/invoices/backup','POST',{...archiveRevision,invoices:[item]});
      assert.equal((await restoreRevision({...row,price_audit:''})).status,400);
      assert.equal((await restoreRevision({...row,items:[{...row.items[0],unit_price:99}]})).status,400);
      assert.equal((await restoreRevision(row)).status,200);
      assert.equal((await req(a,pathRevision,'PATCH',approve,root,users[0].id,{'If-Invoice-Version':edit.headers.get('Invoice-Edit-Version')})).status,200);
      assert.equal((await req(a,pathRevision,'PATCH',{tax_rate:0.3,reason:'Koreksi lagi'})).status,400);
      assert.equal((await req(a,other+'/revision','POST')).status,400);
      if (storage === 'public') {
        const payment = await req(a,other+'/payments','POST',{amount:4,paid_date:'2026-01-02',request_key:'payment-example-01'});
        assert.equal(payment.status,201,await payment.clone().text());
        assert.equal((await payment.json()).balance_due,6);
        assert.match(await (await req(a,'/api/invoices/report?kind=paid&month=2026-01')).text(),/4\.00/);
        const archive = await (await req(a,'/api/invoices/backup')).json();
        assert.ok(!('owner_id' in archive.invoices[0]));
        const c = cookie(cr);
        assert.equal((await req(c,'/api/invoices/backup','POST',archive,root,users[2].id)).status,400);
        const legacy = archive.invoices.find(i=>i.id===id);
        const {price_audit,price_approved_at,draft_proof,...portable} = legacy;
        const restore = await req(c,'/api/invoices/backup','POST',{...archive,invoices:[portable]},root,users[2].id);
        assert.equal(restore.status,200,await restore.clone().text());
        assert.equal((await restore.json()).restored,1);
        const restored = await (await req(c,'/api/invoices','GET',undefined,root,users[2].id)).json();
        assert.equal(restored[0].balance_due,6);
        assert.notEqual(restored[0].id,id);
        assert.equal((await (await req(c,`/api/invoices/${restored[0].id}`,'GET',undefined,root,users[2].id)).json()).price_approved_by,undefined);
        assert.equal((await req(c,other,'GET',undefined,root,users[2].id)).status,404);
      }
    });
  } finally { await listener?.stop(); await pg?.close(); await new Promise(resolve => auth.close(resolve)); }
});
