// Roda na Cloudflare. Quando o capitão clica em "Atualizar jogos", o site chama aqui, e aqui se lê a página pública do clube na EA.
// Não guarda senha: a chave que chega é conferida com o próprio site antes de qualquer consulta.
import { buscarJogos, buscarElenco } from './ea.mjs';
const SITE = 'https://ranking-peuba.vercel.app', CLUBE = { clubId: '52459', plataforma: 'common-gen5' };
export default {
  async fetch(pedido) {
    const authorization = pedido.headers.get('authorization') ?? '';
    if (pedido.method !== 'POST' || !/^Bearer [\w-]{43}$/.test(authorization)) return Response.json({ erro: 'Não encontrado.' }, { status: 404 });
    try {
      const r = await fetch(`${SITE}/api?a=conferirChave`, { method: 'POST', headers: { 'content-type': 'application/json', authorization }, body: '{}', signal: AbortSignal.timeout(8000) });
      if (!r.ok) return Response.json({ erro: 'Não autorizado.' }, { status: 401 });
      const [lista, membros] = await Promise.all([buscarJogos(CLUBE), buscarElenco(CLUBE).catch(() => null)]);
      return Response.json({ lista, membros });
    } catch (e) { return Response.json({ erro: e.message }, { status: 502 }); }
  },
};
