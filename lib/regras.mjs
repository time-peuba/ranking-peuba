// Quem dá os pontos do dia é o capitão. A conta daqui é só a sugestão, tirada das estatísticas.
export const REGRAS = {
  nota: 16, funcao: 10, resultado: { V: 4, E: 2, D: 0 }, vermelho: { primeiro: 2, seguintes: 3 }, minutoMinimo: 70, minimoPartidas: 3, minimoDias: 3,
  maxDestaques: 2, presenca: 3,
  // Quanto cada ação vale em cada posição. "sofridos" = bônus com 0, 1 e 2 gols sofridos.
  posicao: {
    ATA: { gol: 3, assist: 2.5, desarme: 0.75, passe: 3, sofridos: [0, 0, 0], defesa: 0 },
    MEI: { gol: 2.5, assist: 2.5, desarme: 1, passe: 4, sofridos: [1, 0.5, 0], defesa: 0 },
    DEF: { gol: 2.5, assist: 2.5, desarme: 1.25, passe: 3, sofridos: [3, 2, 1], defesa: 0 },
    GL: { gol: 2.5, assist: 2.5, desarme: 1, passe: 1, sofridos: [6, 4, 2], defesa: 1 },
  },
};
const entre = (v, a, b) => Math.min(b, Math.max(a, v));
const soma = (l, f) => l.reduce((s, x) => s + f(x), 0);
export const resultado = m => (m.pro > m.contra ? 'V' : m.pro < m.contra ? 'D' : 'E');

export function pontosNoJogo(p, m) {
  const w = REGRAS.posicao[p.pos];
  // Passe: acerto conta cheio a partir de 10 tentativas, para 1/1 não virar 100%.
  const passe = p.tentados ? (p.passes / p.tentados) * Math.min(1, p.tentados / 10) : 0;
  const nota = entre((p.nota - 4) / 6, 0, 1) * REGRAS.nota;
  const funcao = entre(p.gols * w.gol + p.assist * w.assist + p.desarmes * w.desarme + passe * w.passe
    + (w.sofridos[m.contra] ?? 0) + m.defesas * w.defesa, 0, REGRAS.funcao);
  return entre(nota + funcao + REGRAS.resultado[resultado(m)], 0, 30);
}

// Desconto direto no total do dia: não se dilui na média de quem jogou muitas partidas.
export const punicaoVermelho = n => (n > 0 ? REGRAS.vermelho.primeiro + (n - 1) * REGRAS.vermelho.seguintes : 0);

// A EA não informa minutos jogados. Quem tentou muito menos passes que os colegas pode ter caído cedo:
// isto só gera um alerta, quem decide é o capitão. Expulso não entra, porque não caiu.
export function suspeitos(m) {
  const linha = m.jogadores.filter(p => p.pos !== 'GL');
  const t = linha.map(p => p.tentados).sort((a, b) => a - b);
  const mediana = t.length ? t[Math.floor(t.length / 2)] : 0;
  return linha.filter(p => !p.vermelhos && p.tentados <= mediana * 0.35).map(p => p.id);
}

const ordenar = l => l.sort((a, b) => b.pts - a.pts || b.nota - a.nota || (b.gols + b.assist) - (a.gols + a.assist) || a.id.localeCompare(b.id));

// Dia: média por jogo, puxada para a média do time com peso de 1 jogo.
// Assim jogar mais não dá vantagem automática, e um único jogo brilhante não passa quem foi bem o dia todo.
function partidasValidas(jogos, { ignorados = {} } = {}) {
  const por = new Map(), quedas = {}, vermelhosFora = {};
  for (const m of jogos) for (const p of m.jogadores) {
    if (!por.has(p.id)) por.set(p.id, []);
    if (ignorados[`${m.id}|${p.id}`]) {
      quedas[p.id] = (quedas[p.id] ?? 0) + 1;
      // A partida sai da conta, mas o vermelho continua descontando: sair do jogo não apaga a punição.
      vermelhosFora[p.id] = (vermelhosFora[p.id] ?? 0) + p.vermelhos;
      continue;
    }
    por.get(p.id).push({ ...p, jogo: m.id, pts: pontosNoJogo(p, m), res: resultado(m) });
  }
  return { por, quedas, vermelhosFora };
}
// Quem jogou, mas não chegou ao mínimo de partidas válidas do dia.
export function abaixoDoMinimo(jogos, opcoes = {}) {
  const { por, quedas } = partidasValidas(jogos, opcoes), min = opcoes.minimo ?? REGRAS.minimoPartidas;
  return [...por].filter(([, l]) => l.length < min).map(([id, l]) => ({ id, validas: l.length, quedas: quedas[id] ?? 0 }));
}
export function calcularDia(jogos, { ajustes = {}, minimo = REGRAS.minimoPartidas, ...filtros } = {}) {
  const { por, vermelhosFora } = partidasValidas(jogos, filtros);
  for (const [id, l] of por) if (l.length < Math.max(1, minimo)) por.delete(id);
  const todos = [...por.values()].flat();
  if (!todos.length) return [];
  const mediaTime = soma(todos, x => x.pts) / todos.length;
  return ordenar([...por].map(([id, l]) => {
    const base = (soma(l, x => x.pts) + mediaTime) / (l.length + 1);
    const vermelhos = soma(l, x => x.vermelhos) + (vermelhosFora[id] ?? 0), punicao = punicaoVermelho(vermelhos);
    return {
      id, base, punicao, motivo: String(ajustes[id]?.motivo ?? '').trim(),
      pts: Math.max(0, base - punicao), jogos: l.length, vitorias: l.filter(x => x.res === 'V').length,
      gols: soma(l, x => x.gols), assist: soma(l, x => x.assist), desarmes: soma(l, x => x.desarmes),
      passes: soma(l, x => x.passes), tentados: soma(l, x => x.tentados), vermelhos,
      nota: soma(l, x => x.nota) / l.length, posicoes: [...new Set(l.map(x => x.pos))],
    };
  }));
}

// A tabela que vale: só os pontos do capitão. Empate segue a ordem que ele escolheu e, sem escolha, a sugestão.
// `linhas` vem de calcularDia, então já chega ordenada pela sugestão.
export function tabelaDoCapitao(linhas, { pontos = {}, desempate = [] } = {}) {
  const vez = id => { const i = desempate.indexOf(id); return i < 0 ? desempate.length : i; };
  return linhas.filter(r => Number.isInteger(pontos[r.id])).map(r => ({ ...r, sugestao: r.pts, pts: pontos[r.id] }))
    .sort((a, b) => b.pts - a.pts || vez(a.id) - vez(b.id));
}

// Números de cada um no dia, com o jogo a jogo. Mostra todo mundo que jogou, até quem não chegou ao mínimo.
// Os totais só somam partidas válidas, para bater com a tabela. O vermelho conta sempre, como na punição.
export function estatisticas(jogos, { ignorados = {} } = {}) {
  const por = new Map();
  for (const m of [...jogos].sort((a, b) => a.quando - b.quando)) for (const p of m.jogadores) {
    if (!por.has(p.id)) por.set(p.id, []);
    por.get(p.id).push({ ...p, jogo: m.id, rival: m.rival, pro: m.pro, contra: m.contra, res: resultado(m), pts: pontosNoJogo(p, m), fora: !!ignorados[`${m.id}|${p.id}`] });
  }
  return [...por].map(([id, partidas]) => {
    const l = partidas.filter(x => !x.fora), t = k => soma(l, x => x[k]), r = v => l.filter(x => x.res === v).length;
    return {
      id, partidas, jogos: l.length, vitorias: r('V'), empates: r('E'), derrotas: r('D'), gols: t('gols'), assist: t('assist'), chutes: t('chutes'),
      desarmes: t('desarmes'), passes: t('passes'), tentados: t('tentados'), vermelhos: soma(partidas, x => x.vermelhos),
      nota: l.length ? t('nota') / l.length : null, melhorNota: l.length ? Math.max(...l.map(x => x.nota)) : null,
      posicoes: [...new Set(partidas.map(x => x.pos))],
    };
  }).sort((a, b) => (b.nota ?? 0) - (a.nota ?? 0) || a.id.localeCompare(b.id));
}

// Destaques: até dois escolhidos pelo capitão depois de fechar. Sem escolha, valem o 2º e o 3º.
// O craque do dia (1º) também pode ser escolhido e ocupa uma das vagas. Destaque não dá ponto.
export function destaquesDe(linhas, escolhidos = []) {
  const e = escolhidos.filter(id => linhas.some(r => r.id === id)).slice(0, REGRAS.maxDestaques);
  return e.length ? e : linhas.slice(1, 1 + REGRAS.maxDestaques).map(r => r.id);
}
export function textoDestaques(linhas, ids, data, nome) {
  const q = (n, um, varios) => (n ? [`${n} ${n === 1 ? um : varios}`] : []);
  const bloco = (r, selo) => [`${selo}: ${nome(r.id).toUpperCase()}`,
    [`Nota ${r.nota.toFixed(1).replace('.', ',')} em ${r.jogos} jogo${r.jogos === 1 ? '' : 's'}`, ...q(r.gols, 'gol', 'gols'), ...q(r.assist, 'assistência', 'assistências'), ...q(r.desarmes, 'desarme', 'desarmes')].join(' | '),
    ...(r.motivo ? [`📝 ${r.motivo}`] : [])].join('\n');
  return [`⭐ DESTAQUES DO DIA — ${br(data)}`, bloco(linhas[0], ids.includes(linhas[0].id) ? '👑 CRAQUE DO DIA E DESTAQUE' : '👑 CRAQUE DO DIA'),
    ...ids.filter(id => id !== linhas[0].id).map(id => bloco(linhas.find(r => r.id === id), '👏 DESTAQUE'))].join('\n\n');
}

// Semana: média dos dias fechados (mesma proteção) + até 3 pontos de presença.
export function calcularPeriodo(dias) {
  const por = new Map();
  for (const d of dias) for (const r of d.linhas) {
    if (!por.has(r.id)) por.set(r.id, []);
    por.get(r.id).push(r);
  }
  const todos = [...por.values()].flat();
  if (!todos.length) return [];
  const media = soma(todos, r => r.pts) / todos.length;
  return ordenar([...por].map(([id, l]) => {
    const jogos = soma(l, r => r.jogos), t = k => soma(l, r => r[k]);
    const base = (t('pts') + media) / (l.length + 1), presenca = REGRAS.presenca * l.length / dias.length;
    return {
      id, base, presenca, pts: base + presenca, dias: l.length, jogos, vitorias: t('vitorias'), gols: t('gols'),
      assist: t('assist'), desarmes: t('desarmes'), passes: t('passes'), tentados: t('tentados'),
      vermelhos: t('vermelhos'), nota: soma(l, r => r.nota * r.jogos) / jogos, posicoes: [...new Set(l.flatMap(r => r.posicoes))],
    };
  }));
}

// Só entra na tabela da semana quem jogou o mínimo de dias. Os outros vão em "fora", com os mesmos números.
export function calcularSemana(dias, minimo = REGRAS.minimoDias) {
  const l = calcularPeriodo(dias).map(r => ({ ...r, total: dias.length })), dentro = r => r.dias >= minimo;
  return { linhas: l.filter(dentro), fora: l.filter(r => !dentro(r)).sort((a, b) => b.dias - a.dias || a.id.localeCompare(b.id)) };
}

const p2 = n => String(n).padStart(2, '0');
const iso = d => `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
export const br = s => s.split('-').reverse().join('/');
export function semanaDe(data) { // segunda a domingo
  const d = new Date(data + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
  const ini = iso(d); d.setUTCDate(d.getUTCDate() + 6);
  return { ini, fim: iso(d) };
}
// O mês do Peuba vai de um dia de fechamento ao outro, como 28/10 a 28/11. O dia do fechamento encerra um mês e abre o seguinte.
// Com "inicio", nenhum mês começa antes dele: a estreia do ranking em 28/12 já cai em 28/12 a 28/01, e não no mês que acabava ali.
export function mesDe(data, fecha, inicio = '') {
  const [y, m, d] = data.split('-').map(Number), f = d <= fecha ? m - 1 : m;
  const ini = iso(new Date(Date.UTC(y, f - 1, fecha))), fim = iso(new Date(Date.UTC(y, f, fecha)));
  if (inicio && fim <= inicio) return { ini: inicio, fim: iso(new Date(Date.UTC(y, f + 1, fecha))) };
  return { ini: ini < inicio ? inicio : ini, fim };
}

// Mês: média da colocação de cada dia jogado, e a menor média ganha. Os pontos não entram.
// Quem não jogou o mínimo de dias, ou jogou menos da metade deles, fica de fora, para um único dia bom não virar título.
export function calcularMes(dias, minimo = REGRAS.minimoDias) {
  const total = dias.length, dentro = r => r.dias >= minimo && r.dias * 2 >= total;
  const l = calcularPeriodo(dias).map(({ pts, base, presenca, ...r }) => {
    const c = dias.map(d => d.linhas.findIndex(x => x.id === r.id) + 1).filter(Boolean);
    return { ...r, total, media: Math.round(soma(c, x => x) / c.length * 100) / 100, vezes1: c.filter(x => x === 1).length, melhor: Math.min(...c), pior: Math.max(...c) };
  });
  const linhas = l.filter(dentro).sort((a, b) => a.media - b.media || b.dias - a.dias || b.jogos - a.jogos || a.id.localeCompare(b.id));
  // Média igual divide o lugar, e o próximo pula: 8º, 8º, 10º.
  for (const r of linhas) r.lugar = linhas.findIndex(x => x.media === r.media) + 1;
  return { linhas, fora: l.filter(r => !dentro(r)).sort((a, b) => b.dias - a.dias || a.id.localeCompare(b.id)) };
}

export function textoMes(linhas, { ini, fim }, nome) {
  if (!linhas.length) return '';
  const L = '━━━━━━━━━━━━━━━━━━', M = ['🥇', '🥈', '🥉'], n = r => nome(r.id).toUpperCase();
  const junta = l => (l.length > 1 ? `${l.slice(0, -1).map(n).join(', ')} E ${n(l.at(-1))}` : n(l[0]));
  const linha = (rotulo, l) => (l.length ? [`${rotulo}: ${junta(l)}`] : []), lugar = x => linhas.filter(r => r.lugar === x);
  const presente = linhas.reduce((a, b) => (b.dias - a.dias || b.jogos - a.jogos) > 0 ? b : a), ultimo = linhas.at(-1).lugar;
  return ['🏆 *RANKING MENSAL PEUBA FC* 🏆', `⚽ PERÍODO: ${br(ini).slice(0, 5)} A ${br(fim)}`, '', L, '',
    ...linhas.map(r => `${M[r.lugar - 1] ?? '🏅'} ${r.lugar}º — ${n(r)}${r.lugar === 1 ? ' 👑' : ''} | Média: ${r.media.toFixed(2).replace('.', ',')}`),
    '', L, '', ...linha('👑 CAMPEÃO DO MÊS', lugar(1)), ...linha('🥈 VICE-CAMPEÃO', lugar(2)), ...linha('🥉 TERCEIRO LUGAR', lugar(3)),
    ...linha('⚡ DESTAQUE DE PARTICIPAÇÃO', linhas.filter(r => r.dias === presente.dias && r.jogos === presente.jogos)),
    ...(ultimo > 3 ? linha('🫏 MULA DO MÊS', lugar(ultimo)) : []),
    '', L, '', '🔥 *NO PEUBA FC, A REGULARIDADE FAZ A DIFERENÇA!*'].join('\n');
}

// Mensagem separada do ranking, só com os comentários do capitão. Vazia quando não há nenhum.
export function textoCapitao(linhas, nome) {
  const l = linhas.filter(r => r.motivo).map(r => `${nome(r.id).toUpperCase()}: ${r.motivo}`);
  return l.length ? ['📝 AVALIAÇÃO DO CAPITÃO', ...l].join('\n') : '';
}

export function textoTabela(linhas, { titulo, craque, destaques }, nome) {
  const L = '━━━━━━━━━━━━━━━━━━', M = ['🥇', '🥈', '🥉'], n = r => nome(r.id).toUpperCase();
  const itens = linhas.map((r, i) => `${M[i] ?? '🏅'} ${i + 1}º — ${n(r)}${i ? '' : ' 👑'} (${Math.round(r.pts)} PTS)`);
  const out = ['🏆 RANKING PEUBA FC 🏆', `⚽ ${titulo}`, '', L, '', ...itens.slice(0, 3)];
  if (itens.length > 3) out.push('', ...itens.slice(3));
  out.push('', L, `🔥 ${craque}: ${n(linhas[0])} 🏆`);
  const ids = destaquesDe(linhas, destaques), dest = ids.map(id => n({ id }));
  if (dest.length) out.push(`👏 DESTAQUE${dest.length > 1 ? 'S' : ''}: ${dest.join(' E ')}`);
  if (linhas.length > 3 && !ids.includes(linhas.at(-1).id)) out.push(`🫏 MULA DA BOLA: ${n(linhas.at(-1))}`);
  return out.join('\n');
}
