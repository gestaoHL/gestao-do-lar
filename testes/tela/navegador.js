// Controla um Edge/Chrome sem janela pelo protocolo de depuração. Só Supabase local e dados fictícios.
// Rode antes: npx supabase functions serve  e  npm run build && npx vite preview --port 4173
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const base = 'http://127.0.0.1:4173/';
export const pasta = join(tmpdir(), 'gestao-tela');
mkdirSync(pasta, { recursive: true });
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

export async function abrirNavegador() {
  const porta = 9300 + (process.pid % 600);
  const edge = spawn(process.env.NAVEGADOR ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    ['--headless=new', '--disable-gpu', `--remote-debugging-port=${porta}`, `--user-data-dir=${pasta}/perfil-${Date.now()}`, 'about:blank']);
  let alvo;
  for (let i = 0; i < 50 && !alvo; i++) {
    await esperar(200);
    alvo = await fetch(`http://127.0.0.1:${porta}/json`).then((r) => r.json()).then((l) => l.find((a) => a.type === 'page')).catch(() => null);
  }
  const ws = new WebSocket(alvo.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let id = 0;
  const pendentes = new Map();
  const problemas = [];
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) pendentes.get(m.id)?.(m);
    if (m.method === 'Runtime.exceptionThrown') problemas.push(m.params.exceptionDetails.exception?.description);
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') problemas.push(`${m.params.entry.text} ${m.params.entry.url ?? ''}`);
  };
  const cdp = (method, params = {}) => new Promise((r) => { pendentes.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const js = async (expression) => (await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;

  async function ate(expressao, rotulo) {
    for (let i = 0; i < 60; i++) {
      if (await js(expressao)) return;
      await esperar(200);
    }
    throw new Error(`Não apareceu: ${rotulo}\nTela: ${await js('document.body.innerText')}`);
  }
  const titulo = (t) => ate(`document.querySelector('h1')?.textContent === ${JSON.stringify(t)}`, t);
  const preencher = (rotulo, valor) => js(`(() => { const l = [...document.querySelectorAll('label')].find((l) => l.firstChild.textContent.startsWith(${JSON.stringify(rotulo)}));
    l.querySelector('input,select').value = ${JSON.stringify(valor)}; })()`);
  const clicar = (texto) => js(`[...document.querySelectorAll('button,a')].find((b) => b.textContent === ${JSON.stringify(texto)}).click()`);
  async function foto(nome, largura = 390, altura = 844) {
    await cdp('Emulation.setDeviceMetricsOverride', { width: largura, height: altura, deviceScaleFactor: 1, mobile: largura < 800 });
    await esperar(300);
    const r = await cdp('Page.captureScreenshot', { format: 'png' });
    writeFileSync(`${pasta}/${nome}.png`, Buffer.from(r.result.data, 'base64'));
  }

  await cdp('Runtime.enable');
  await cdp('Log.enable');
  const fechar = () => { ws.close(); edge.kill(); };
  const anexar = async (rotulo, caminho) => {
    const r = await cdp('Runtime.evaluate', { expression: `[...document.querySelectorAll('label')].find((l) => l.firstChild.textContent.startsWith(${JSON.stringify(rotulo)})).querySelector('input')` });
    await cdp('DOM.setFileInputFiles', { files: [caminho], objectId: r.result.result.objectId });
  };
  const ir = (rota) => cdp('Page.navigate', { url: `${base}${rota}` });
  return { cdp, js, ate, titulo, preencher, clicar, foto, anexar, ir, fechar, problemas, esperar };
}
