import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import config from './vercel.json' with { type: 'json' };
const files = new Map([['/','text/html'],['/index.html','text/html'],['/styles.css','text/css'],['/demo.js','text/javascript'],['/contact.js','text/javascript'],['/favicon.svg','image/svg+xml']]);
createServer(async (req,res) => {
  const route = new URL(req.url,'http://localhost').pathname;
  if (!files.has(route) || !['GET','HEAD'].includes(req.method)) { res.writeHead(404).end('Tidak ditemukan'); return; }
  const headers = Object.fromEntries(config.headers[0].headers.map(({key,value})=>[key,value]));
  try {
    const content = await readFile(fileURLToPath(new URL(`./public${route === '/' ? '/index.html' : route}`, import.meta.url)));
    res.writeHead(200,{...headers,'Content-Type':files.get(route)+'; charset=utf-8'}).end(req.method === 'HEAD' ? undefined : content);
  } catch { res.writeHead(500).end('File tidak tersedia'); }
}).listen(Number(process.argv[2] || 5071),'127.0.0.1', function () { console.log(`http://127.0.0.1:${this.address().port}`); });
