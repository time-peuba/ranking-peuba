// Botão "Atualizar jogos": pede os jogos ao serviço da pasta busca/, que roda na Cloudflare e lê a página da EA.
import { contar } from './banco.mjs';
import { chaveEnvio } from './acesso.mjs';
export class ErroBusca extends Error {}
const URL_ = () => process.env.BUSCA_URL || 'https://peuba-jogos.meowing-street-5e9.workers.dev';
export async function buscarNaEA() {
  // No máximo uma consulta por minuto na EA, mesmo com vários cliques.
  if (await contar('peuba:limite-busca', 60) > 1) throw new ErroBusca('As partidas acabaram de ser buscadas. Espere 1 minuto e clique de novo.');
  let r, j;
  try {
    r = await fetch(URL_(), { method: 'POST', headers: { authorization: `Bearer ${chaveEnvio()}` }, signal: AbortSignal.timeout(25000) });
    j = await r.json();
  } catch (e) { console.error('busca', e); throw new ErroBusca('Não deu para buscar as partidas agora. Tente de novo em 1 minuto.'); }
  if (r.status === 502 && j.erro) throw new ErroBusca(j.erro);
  if (!r.ok || !Array.isArray(j.lista)) { console.error('busca', r.status); throw new ErroBusca('Não deu para buscar as partidas agora. Tente de novo em 1 minuto.'); }
  return { lista: j.lista, membros: j.membros ?? null };
}
