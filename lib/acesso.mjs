// O capitão entra com a senha escrita nas configurações da Vercel. Trocar a senha lá derruba todas as entradas.
import { createHash, createHmac, scryptSync, timingSafeEqual } from 'node:crypto';
import { contar, redis } from './banco.mjs';
export class ErroAcesso extends Error {}
const VALE = 12 * 3600, TENTATIVAS = 8, JANELA = 900, MINIMO = 10;
const resumo = t => createHash('sha256').update(t).digest(), igual = (a, b) => timingSafeEqual(resumo(a), resumo(b));
let base = { senha: null, chave: null };
function chave() {
  const s = process.env.SENHA_CAPITAO ?? '';
  if (s.length < MINIMO) return null;
  if (base.senha !== s) base = { senha: s, chave: scryptSync(s, 'ranking-peuba-fc', 32) };
  return base.chave;
}
const assinar = t => createHmac('sha256', chave()).update(t).digest('base64url');
export const temSenha = () => !!chave();
export function capitao(pedido, agora = Date.now()) {
  const m = /(?:^|;\s*)peuba=(\d{10})\.([\w-]{43})(?:;|$)/.exec(pedido.headers.get('cookie') ?? '');
  return !!m && temSenha() && Number(m[1]) * 1000 > agora && igual(m[2], assinar(`capitao.${m[1]}`));
}
// Chave do atalho do PC: só serve para mandar jogos, não para mexer nas tabelas.
export const chaveEnvio = () => assinar('envio');
export const podeEnviar = p => { const m = /^Bearer ([\w-]{43})$/.exec(p.headers.get('authorization') ?? ''); return !!m && temSenha() && igual(m[1], chaveEnvio()); };
export async function entrar(pedido, senha) {
  if (!temSenha()) throw new ErroAcesso(`Falta configurar a senha do capitão na Vercel, com pelo menos ${MINIMO} caracteres.`);
  const ip = pedido.headers.get('x-real-ip') || pedido.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'sem-ip';
  const k = 'peuba:erros:' + createHmac('sha256', chave()).update(ip).digest('hex').slice(0, 24);
  if (await contar(k, JANELA) > TENTATIVAS) throw new ErroAcesso('Muitas tentativas. Espere 15 minutos e tente de novo.');
  if (!igual(String(senha ?? ''), process.env.SENHA_CAPITAO)) throw new ErroAcesso('Senha errada.');
  await redis('DEL', k);
}
const fixo = 'HttpOnly; Secure; SameSite=Strict; Path=/';
export const cookie = (agora = Date.now()) => { const f = Math.floor(agora / 1000) + VALE; return `peuba=${f}.${assinar(`capitao.${f}`)}; ${fixo}; Max-Age=${VALE}`; };
export const semCookie = `peuba=; ${fixo}; Max-Age=0`;
