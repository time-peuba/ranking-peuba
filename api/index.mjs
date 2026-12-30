import { randomUUID } from 'node:crypto';
import { abrir, Erro, visaoJogador } from '../lib/nucleo.mjs';
import { ler, gravar, porNoAr, noAr, esperarMudar, pedirBusca, verBusca, pegarPedido, responderBusca, ErroBanco } from '../lib/banco.mjs';
import { capitao, cookie, semCookie, entrar, temSenha, podeEnviar, chaveEnvio, ErroAcesso } from '../lib/acesso.mjs';

const json = (status, corpo, mais = {}) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...mais } });
const LIMITE = 5e5, DO_PC = ['receber', 'pegarPedido', 'responderBusca'];

async function mudar(a, b) {
  for (let vez = 0; vez < 5; vez++) {
    const { versao, db } = await ler(), app = abrir(db);
    if (!Object.hasOwn(app.acoes, a)) return null;
    const r = app.acoes[a](b);
    if (!await gravar(versao, db)) continue;
    // O que o capitão fez já está salvo: se só o aviso falhar, não vira erro para ele.
    if (a !== 'receber') await porNoAr(app.vivo()).catch(e => console.error(e));
    return { app, r };
  }
}
async function responder(p) {
  const a = new URL(p.url).searchParams.get('a') ?? '', chefe = capitao(p);
  if (p.method === 'GET' && a === 'sessao') return json(200, { capitao: chefe, temSenha: temSenha() });
  if (p.method === 'GET' && a === 'estado') {
    const e = abrir((await ler()).db).estado();
    return json(200, chefe ? { ...e, capitao: true } : visaoJogador({ ...e, vivo: await noAr() }));
  }
  // Quem já está vendo o ao vivo manda o placar que tem, e a resposta só sai quando ele muda.
  const tem = new URL(p.url).searchParams.get('tem');
  if (p.method === 'GET' && a === 'aovivo' && /^\d{1,3}-\d{1,3}$/.test(tem ?? '')) return json(200, { vivo: await esperarMudar(tem, { sinal: p.signal }) });
  // Igual para todo mundo, então a Vercel guarda por 1 segundo: o time inteiro com a página aberta vira poucos pedidos ao banco.
  if (p.method === 'GET' && a === 'aovivo') return json(200, { vivo: await noAr() }, { 'vercel-cdn-cache-control': 'max-age=1' });
  if (p.method !== 'POST') return json(404, { erro: 'Não encontrado.' });
  if (!p.headers.get('content-type')?.startsWith('application/json')) return json(415, { erro: 'Formato inválido.' });
  const texto = await p.text();
  if (texto.length > LIMITE) return json(413, { erro: 'Muito grande.' });
  let b; try { b = JSON.parse(texto || '{}'); } catch { return json(400, { erro: 'Formato inválido.' }); }
  if (!b || typeof b !== 'object' || Array.isArray(b)) return json(400, { erro: 'Formato inválido.' });
  if (a === 'entrar') { await entrar(p, b.senha); return json(200, { capitao: true }, { 'set-cookie': cookie() }); }
  if (a === 'chaveEnvio') { await entrar(p, b.senha); return json(200, { chave: chaveEnvio() }); }
  if (a === 'sair') {
    // Tira o aviso ao vivo junto. Se o banco falhar, a saída vale do mesmo jeito.
    if (chefe) try { await mudar('pausar', {}); } catch (e) { console.error(e); }
    return json(200, { capitao: false }, { 'set-cookie': semCookie });
  }
  const doPc = DO_PC.includes(a);
  if (doPc ? !podeEnviar(p) : !chefe) return json(401, { erro: doPc ? 'A senha mudou. Digite de novo.' : 'Só o capitão pode mexer. Entre com a senha.' });
  if (a === 'aqui') { await porNoAr(abrir((await ler()).db).vivo()); return json(200, {}); }
  if (a === 'pegarPedido') return json(200, { id: await pegarPedido() });
  if (a === 'responderBusca') { await responderBusca(b); return json(200, {}); }
  if (a === 'pedirBusca') return json(200, await pedirBusca(randomUUID()));
  if (a === 'verBusca') return json(200, { busca: await verBusca() });
  const feito = await mudar(a, b);
  if (feito === null) return json(404, { erro: 'Não encontrado.' });
  if (!feito) return json(409, { erro: 'Muita coisa mudando ao mesmo tempo. Tente de novo.' });
  if (a === 'receber') return json(200, feito.r);
  return json(200, { ...feito.app.estado(), capitao: true });
}
export default {
  async fetch(p) {
    try { return await responder(p); } catch (e) {
      if (e instanceof Erro || e instanceof ErroAcesso) return json(400, { erro: e.message });
      if (e instanceof ErroBanco) return json(503, { erro: e.message });
      console.error(e); return json(500, { erro: 'Deu erro no site. Tente de novo.' });
    }
  },
};
