// Disputa por posição: quem entra, sorteio e chaveamento.
import { randomInt } from 'node:crypto';

export const TOP_PADRAO = 4;
const LINHA = '━━━━━━━━━━━━━━━━━━';

// Falta de participação: entrou em menos da metade das tabelas da semana.
// Abaixo do TOP: participou, mas ficou fora do TOP em todos os dias que jogou.
export function quemDisputa(dias, ids, top) {
  const falta = [], abaixo = [];
  for (const id of ids) {
    const pos = dias.map(d => d.linhas.findIndex(l => l.id === id)).filter(i => i >= 0);
    if (pos.length * 2 < dias.length) falta.push({ id, dias: pos.length, total: dias.length });
    else if (pos.length && pos.every(i => i >= top)) abaixo.push({ id, vezes: pos.length, dias: pos.length });
  }
  falta.sort((a, b) => b.dias - a.dias || a.id.localeCompare(b.id));
  abaixo.sort((a, b) => b.dias - a.dias || a.id.localeCompare(b.id));
  return { falta, abaixo };
}

export function textoDisputa({ falta, abaixo }, { periodo, top }, nome, posicao) {
  if (!falta.length && !abaixo.length) return '';
  const n = id => nome(id).toUpperCase(), p = id => (posicao(id) ? ` (${posicao(id)})` : '');
  const out = ['⚔️ DISPUTA POR POSIÇÃO', `⚽ PERÍODO: ${periodo}`, '', LINHA];
  if (falta.length) out.push('', '🔴 POR FALTA DE PARTICIPAÇÃO', '', ...falta.map(r => `* ${n(r.id)}${p(r.id)} — ${r.dias}/${r.total} dias`));
  if (abaixo.length) out.push('', '🔴 POR NÃO ATINGIREM O TOP MÍNIMO', '', ...abaixo.map(r => `* ${n(r.id)}${p(r.id)} — ${r.vezes}/${r.dias} abaixo do TOP ${top}`));
  return out.join('\n');
}

export function embaralhar(lista, sorteio = randomInt) {
  const l = [...lista];
  for (let i = l.length - 1; i > 0; i--) { const j = sorteio(i + 1); [l[i], l[j]] = [l[j], l[i]]; }
  return l;
}

// Cada confronto recebe um jogador; os que sobram completam confrontos sorteados.
// Assim quem passa direto também sai no sorteio e nunca há confronto vazio.
export function sortearPares(ids, sorteio = randomInt) {
  let total = 1;
  while (total * 2 < ids.length) total *= 2;
  const l = embaralhar(ids, sorteio), pares = l.slice(0, total).map(id => [id, null]);
  const vagas = embaralhar(pares.map((_, i) => i), sorteio);
  l.slice(total).forEach((id, i) => { pares[vagas[i]][1] = id; });
  return pares;
}

const NOMES = { 1: 'FINAL', 2: 'SEMIFINAL', 4: 'QUARTAS DE FINAL', 8: 'OITAVAS DE FINAL' };
export function montarRodadas({ pares, vencedores }) {
  const rodadas = [];
  let atual = pares.map(([a, b]) => ({ a, b, direto: b === null })), numero = 0;
  for (let r = 0; ; r++) {
    const jogos = atual.map((c, i) => {
      const v = vencedores[`${r}-${i}`];
      return { ...c, r, i, numero: c.direto ? null : ++numero, vencedor: c.direto ? c.a : (c.a && c.b && [c.a, c.b].includes(v) ? v : null) };
    });
    rodadas.push({ nome: NOMES[jogos.length] ?? `FASE DE ${jogos.length * 2}`, jogos });
    if (jogos.length === 1) return { rodadas, campeao: jogos[0].vencedor };
    atual = [];
    for (let i = 0; i < jogos.length; i += 2) {
      const [x, y] = [jogos[i], jogos[i + 1]];
      atual.push({ a: x.vencedor, b: y.vencedor, deA: x.numero, deB: y.numero, direto: false });
    }
  }
}

// Troca o resultado e apaga os das fases seguintes que dependiam dele.
export function definirVencedor(chave, r, i, id) {
  const jogo = montarRodadas(chave).rodadas[r]?.jogos[i];
  if (!jogo || jogo.direto || !jogo.a || !jogo.b || ![jogo.a, jogo.b].includes(id)) return false;
  const k = `${r}-${i}`;
  if (chave.vencedores[k] === id) delete chave.vencedores[k]; else chave.vencedores[k] = id;
  for (let f = r + 1, c = i >> 1; f < montarRodadas(chave).rodadas.length; f++, c >>= 1) delete chave.vencedores[`${f}-${c}`];
  return true;
}

export function textoChave(chave, nome) {
  const { rodadas, campeao } = montarRodadas(chave), n = id => nome(id).toUpperCase();
  const out = [`⚔️ DISPUTA POR POSIÇÃO: ${chave.posicao}`, '🎲 CONFRONTOS SORTEADOS', '', LINHA];
  for (const { nome: fase, jogos } of rodadas) {
    out.push('', `🔴 ${fase}`, '');
    for (const j of jogos) {
      if (j.direto) { out.push(`* ${n(j.a)} passa direto`); continue; }
      const lado = (id, de) => (id ? n(id) : `VENCEDOR DO JOGO ${de}`);
      out.push(`* Jogo ${j.numero}: ${lado(j.a, j.deA)} x ${lado(j.b, j.deB)}${j.vencedor ? ` ✅ ${n(j.vencedor)}` : ''}`);
    }
  }
  if (campeao) out.push('', LINHA, `👑 A POSIÇÃO É DE: ${n(campeao)}`);
  return out.join('\n');
}

// Disputa sem sorteio: o capitão compara os números e escolhe direto quem fica com a vaga.
export const participantes = c => c.ids ?? c.pares.flat().filter(Boolean);
export const situacao = c => (c.pares ? montarRodadas(c) : { rodadas: [], campeao: c.vaga ?? null });

// Mensagem para o grupo: quem ganhou, quem não ganhou, os números da semana e as anotações.
export function textoResultado(c, { linhas, dias, periodo }, nome) {
  const ids = participantes(c), { campeao } = situacao(c), n = id => nome(id).toUpperCase(), v = x => x.toFixed(1).replace('.', ',');
  const q = (x, um, varios) => `${x} ${x === 1 ? um : varios}`;
  const out = [campeao ? `⚔️ RESULTADO DA DISPUTA: ${c.posicao}` : `⚔️ EM DISPUTA: ${c.posicao}`, '', LINHA, ''];
  if (campeao) out.push(`✅ GANHOU A VAGA: ${n(campeao)}`, ...ids.filter(id => id !== campeao).map(id => `❌ NÃO GANHOU: ${n(id)}`));
  else out.push(...ids.map(id => `* ${n(id)}`));
  if (dias) out.push('', `📊 NÚMEROS DA SEMANA (${periodo})`, '', ...ids.map(id => {
    const r = linhas.find(l => l.id === id);
    return `* ${n(id)}: ${r ? [`${Math.round(r.pts)} pts`, `${r.dias}/${dias} dias`, `nota ${v(r.nota)}`, q(r.gols, 'gol', 'gols'), q(r.assist, 'assistência', 'assistências'), q(r.desarmes, 'desarme', 'desarmes')].join(' | ') : 'não entrou em nenhuma tabela'}`;
  }));
  const notas = ids.filter(id => c.notas?.[id]).map(id => `${n(id)}: ${c.notas[id]}`);
  if (notas.length || c.nota) out.push('', '📝 ANOTAÇÕES DO CAPITÃO', '', ...notas, ...(c.nota ? [c.nota] : []));
  return out.join('\n');
}
