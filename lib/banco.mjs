// Guarda tudo no Redis (Upstash). Cada gravação confere a versão, para dois cliques juntos não apagarem um ao outro.
import { readFileSync } from 'node:fs';
export class ErroBanco extends Error {}
const URL_ = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
export async function redis(...cmd) {
  if (!URL_() || !TOKEN()) throw new ErroBanco('Falta ligar o banco de dados na Vercel.');
  let r, j;
  try {
    r = await fetch(URL_(), { method: 'POST', headers: { authorization: `Bearer ${TOKEN()}`, 'content-type': 'application/json' }, body: JSON.stringify(cmd), signal: AbortSignal.timeout(10000) });
    j = await r.json();
  } catch { throw new ErroBanco('Não deu para falar com o banco de dados. Tente de novo.'); }
  if (!r.ok || j.error) { console.error('banco', r.status, j.error); throw new ErroBanco('O banco de dados recusou o pedido. Tente de novo mais tarde.'); }
  return j.result;
}
const VERSAO = 'peuba:versao', DADOS = 'peuba:dados', ANTES = 'peuba:antes';
export const LER = "local v=redis.call('GET',KEYS[1]) or '0' if v==ARGV[1] then return {v} end return {v,redis.call('GET',KEYS[2])}";
export const GRAVAR = "local v=redis.call('GET',KEYS[1]) or '0' if v~=ARGV[1] then return 0 end local a=redis.call('GET',KEYS[2]) if a then redis.call('SET',KEYS[3],a) end redis.call('SET',KEYS[2],ARGV[2]) return redis.call('INCR',KEYS[1])";
export const CONTAR = "local n=redis.call('INCR',KEYS[1]) if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end return n";

const inicial = () => readFileSync(new URL('./inicial.json', import.meta.url), 'utf8');
let guardado = { versao: '', texto: '' }; // evita baixar tudo de novo quando nada mudou
export async function ler() {
  const [versao, texto] = await redis('EVAL', LER, 2, VERSAO, DADOS, guardado.versao);
  if (String(versao) !== guardado.versao) guardado = { versao: String(versao), texto: texto || inicial() };
  return { versao: guardado.versao, db: JSON.parse(guardado.texto) };
}
export async function gravar(versao, db) {
  const texto = JSON.stringify(db), nova = await redis('EVAL', GRAVAR, 3, VERSAO, DADOS, ANTES, versao, texto);
  if (!nova) return false;
  guardado = { versao: String(nova), texto };
  return true;
}
// Placar do ao vivo, separado dos dados para a consulta ser leve. Vence sozinho se a página do capitão parar de renovar,
// então some mesmo se o PC desligar ou a internet cair.
const VIVO = 'peuba:vivo', VIVO_SEG = 70;
export const porNoAr = vivo => (vivo ? redis('SET', VIVO, JSON.stringify(vivo), 'EX', VIVO_SEG) : redis('DEL', VIVO));
export const noAr = async () => JSON.parse(await redis('GET', VIVO) || 'null');
// Segura a resposta até o placar ficar diferente do que a pessoa já tem, por no máximo 20 segundos.
// Quem espera junto divide a mesma leitura, então o time inteiro custa quase o mesmo que uma pessoa.
let lida = { quando: 0, valor: null };
const reler = () => { lida = { quando: Date.now(), valor: noAr() }; return lida.valor; };
export const placar = v => (v ? `${v.feitos}-${v.total}` : '');
export async function esperarMudar(tem, { sinal, limite = 20000, passo = 400 } = {}) {
  const fim = Date.now() + limite;
  let v = await reler();
  while (placar(v) === tem && Date.now() < fim && !sinal?.aborted) {
    await new Promise(r => setTimeout(r, passo));
    v = await (Date.now() - lida.quando >= passo - 20 ? reler() : lida.valor);
  }
  return v;
}
export const contar = (chave, segundos) => redis('EVAL', CONTAR, 1, chave, segundos);

// Botão "Atualizar jogos": o site deixa um pedido, e o programa aberto no PC pega, busca na EA e responde.
// O pedido vence em 15 s: se o PC estiver desligado, ele não fica esperando para rodar mais tarde.
const PEDIDO = 'peuba:pedido', BUSCA = 'peuba:busca';
const anotarBusca = b => redis('SET', BUSCA, JSON.stringify(b), 'EX', 120);
export const verBusca = async () => JSON.parse(await redis('GET', BUSCA) || 'null');
export async function pedirBusca(id) {
  const b = await verBusca();
  if (b?.fase === 'buscando') return b; // já tem uma em andamento: acompanha a mesma
  const nova = { id, fase: 'pedida' };
  await anotarBusca(nova); await redis('SET', PEDIDO, id, 'EX', 15);
  return nova;
}
export async function pegarPedido() {
  const id = await redis('GETDEL', PEDIDO);
  if (id) await anotarBusca({ id, fase: 'buscando' });
  return id;
}
export async function responderBusca({ id, novos, aviso, erro }) {
  if ((await verBusca())?.id !== id) return;
  const t = v => String(v ?? '').slice(0, 300);
  await anotarBusca(erro ? { id, fase: 'erro', erro: t(erro) } : { id, fase: 'pronta', novos: Number(novos) || 0, aviso: t(aviso) });
}
