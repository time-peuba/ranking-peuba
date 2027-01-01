// Análise das partidas de campeonato. Tudo sai dos números da EA, comparados com o normal do próprio time.
// O que número nenhum mostra (como saiu o gol, o porquê) o capitão completa, e entra na mesma conta.
import { resultado } from './regras.mjs';

const soma = (l, f) => l.reduce((a, x) => a + f(x), 0), media = l => (l.length ? soma(l, x => x) / l.length : 0);
const v1 = n => n.toFixed(1).replace('.', ','), pl = (n, a, b) => `${n} ${n === 1 ? a : b}`, pct = r => (r.tentados ? r.passes / r.tentados * 100 : 0), int = Math.round;
const SETOR = { GL: 'no gol', DEF: 'na defesa', MEI: 'no meio', ATA: 'no ataque' }, O_SETOR = { GL: 'O gol', DEF: 'A defesa', MEI: 'O meio', ATA: 'O ataque' };
const MINIMO = 5; // partidas de histórico para poder dizer o que é "normal"

// Como saiu o gol que o time tomou. Quem marca é o capitão.
export const CAUSAS = {
  saida: ['Perda na saída de bola', 'Sair tocando só com duas opções livres. Sem isso, tirar a bola dali.'],
  contra: ['Contra-ataque', 'Deixar sempre dois atrás da linha da bola quando o time ataca.'],
  costas: ['Bola nas costas da defesa', 'Recuar a linha um pouco e não subir dois defensores juntos.'],
  cruzamento: ['Cruzamento', 'Fechar quem cruza e marcar o segundo pau.'],
  marcacao: ['Ninguém marcou', 'Combinar antes do jogo quem marca quem.'],
  longe: ['Chute de longe', 'Encurtar a marcação na entrada da área.'],
  parada: ['Bola parada', 'Definir um marcador para cada adversário no escanteio e na falta.'],
  rebote: ['Rebote', 'Um fica de sobra na frente da área para pegar a segunda bola.'],
  penalti: ['Pênalti', 'Dentro da área, cercar em vez de dar o bote.'],
  outro: ['Outro', ''],
};
export const METAS = {
  passe: { nome: 'Acertar pelo menos', un: '% dos passes', max: 100, mais: true, vale: a => int(a.nos.pc) },
  sofrer: { nome: 'Sofrer no máximo', un: 'gols', max: 20, mais: false, vale: (a, m) => m.contra },
  chutes: { nome: 'Chutar pelo menos', un: 'vezes', max: 60, mais: true, vale: a => a.nos.chutes },
  desarmes: { nome: 'Desarmar pelo menos', un: 'vezes', max: 99, mais: true, vale: a => a.nos.desarmes },
  vermelho: { nome: 'Nenhum cartão vermelho', un: '', max: 0, mais: false, vale: a => a.nos.vermelhos },
};
const textoMeta = ({ k, v }) => (k === 'vermelho' ? METAS[k].nome : `${METAS[k].nome} ${v}${k === 'passe' ? '' : ' '}${k === 'sofrer' && v === 1 ? 'gol' : k !== 'sofrer' && k !== 'passe' && v === 1 ? 'vez' : METAS[k].un}`);

function totais(l) {
  const t = k => soma(l, p => p[k]), r = { n: l.length, gols: t('gols'), assist: t('assist'), chutes: t('chutes'), desarmes: t('desarmes'), passes: t('passes'), tentados: t('tentados'), vermelhos: t('vermelhos'), nota: media(l.map(p => p.nota)) };
  return { ...r, pc: pct(r) };
}
// O adversário guardado em poucos números, para não encher o banco: os totais e os 3 que mais decidiram.
export function resumirRival(l) {
  const { pc, ...r } = totais(l);
  return { ...r, top: [...l].sort((a, b) => b.gols + b.assist - a.gols - a.assist || b.nota - a.nota).slice(0, 3).map(({ id, pos, nota, gols, assist }) => ({ id, pos, nota, gols, assist })) };
}
// O normal do time: outras partidas guardadas. Volume é por jogador em campo, porque o time nem sempre joga com a mesma gente.
function normal(jogos, m) {
  const h = jogos.filter(x => x.id !== m.id && x.jogadores.length >= 3).sort((a, b) => b.quando - a.quando).slice(0, 40), t = h.map(x => totais(x.jogadores));
  if (h.length < MINIMO) return null;
  const tt = k => soma(t, x => x[k]), n = tt('n');
  const setor = p => { const l = h.flatMap(x => x.jogadores.filter(j => j.pos === p)); return l.length >= MINIMO ? media(l.map(j => j.nota)) : null; };
  return { jogos: h.length, n: n / h.length, pc: tt('passes') / (tt('tentados') || 1) * 100, chutes: tt('chutes') / n, desarmes: tt('desarmes') / n, tentados: tt('tentados') / n, nota: media(h.flatMap(x => x.jogadores.map(j => j.nota))),
    conv: tt('gols') / (tt('chutes') || 1), pro: media(h.map(x => x.pro)), contra: media(h.map(x => x.contra)), setor };
}

function avisosDe(m, nos, N) {
  const l = [], sem = m.pro - nos.gols;
  if (!N) l.push(`Ainda há poucas partidas guardadas para saber o normal do time. Com ${MINIMO} ou mais, a comparação aparece.`);
  if (sem > 0) l.push(`${pl(sem, 'gol nosso não aparece', 'gols nossos não aparecem')} para ninguém na EA. Pode ser gol contra, de jogador da máquina ou placar de quem caiu.`);
  if (curta(nos, N)) l.push('Esta partida tem bem menos passes que o normal. Parece que acabou antes, então os números valem pouco.');
  return l;
}
const curta = (nos, N) => !!N && nos.n > 0 && nos.tentados / nos.n < N.tentados * 0.35;

function errosDe(m, nos, N, eles, gols) {
  const e = [], add = (k, peso, t, n, a) => e.push({ k, peso, t, n, a }), breve = curta(nos, N), er = nos.tentados - nos.passes;
  const cau = {}; for (const g of gols) cau[g.causa] = (cau[g.causa] ?? 0) + 1;
  for (const [c, n] of Object.entries(cau)) if (n >= 2 && c !== 'outro') add('gol-' + c, 5 + n, CAUSAS[c][0], `${n} dos ${m.contra} gols deles saíram assim.`, CAUSAS[c][1]);
  if (nos.vermelhos) add('vermelho', 5, 'Cartão vermelho', `Teve ${pl(nos.vermelhos, 'expulsão', 'expulsões')}, e o time ficou com gente a menos.`, 'Com risco de cartão, cercar e esperar ajuda em vez de dar o bote.');
  if (eles?.chutes && m.contra >= 2 && m.contra / eles.chutes >= 0.45) add('facil', 4 + m.contra / 4, 'Gol tomado fácil', `Eles fizeram ${pl(m.contra, 'gol', 'gols')} em só ${pl(eles.chutes, 'chute', 'chutes')}.`, 'Fechar o meio da área primeiro. Um marca a bola e o outro cobre.');
  else if (m.contra >= 3 && (!N || m.contra >= N.contra + 1)) add('sofridos', 3 + m.contra / 3, 'Muitos gols sofridos', `Tomamos ${m.contra} gols${N ? `. O normal do time é ${v1(N.contra)} por partida` : ''}.`, 'Rever como saiu cada gol e combinar quem marca quem.');
  if (!breve && nos.tentados >= 30 && (nos.pc < 70 || (N && N.pc - nos.pc >= 4))) {
    const s = ['DEF', 'MEI', 'ATA'].map(p => ({ p, ...totais(m.jogadores.filter(j => j.pos === p)) })).filter(x => x.tentados >= 10).sort((a, b) => a.pc - b.pc)[0];
    add('passe', 2.5 + Math.max(0, (N?.pc ?? 75) - nos.pc) / 4, 'Passe errado', `Erramos ${er} de ${nos.tentados} passes: ${int(nos.pc)}% de acerto${N ? `, e o normal é ${int(N.pc)}%` : ''}.${s ? ` Onde mais erramos foi ${SETOR[s.p]}: ${s.tentados - s.passes} de ${s.tentados}.` : ''}`, 'Tocar mais curto e ter sempre duas opções perto de quem está com a bola.');
  }
  if (!breve && N) {
    const esp = N.chutes * nos.n;
    if (nos.chutes < esp * 0.65 && m.pro <= 2) add('chutes', 3, 'Chutamos pouco', `Foram ${pl(nos.chutes, 'chute', 'chutes')}. Com ${nos.n} em campo, o normal seria perto de ${int(esp)}.`, 'Chegar com mais gente na área e arriscar quando abrir espaço.');
    if (nos.chutes >= 6 && nos.gols / nos.chutes < N.conv * 0.6) add('conversao', 2.5 + nos.chutes / 10, 'Chute sem gol', `Foram ${nos.chutes} chutes para ${pl(nos.gols, 'gol', 'gols')}. No normal do time, sairiam perto de ${int(N.conv * nos.chutes)}.`, 'Trocar o chute forçado por mais um passe dentro da área.');
    const dz = N.desarmes * nos.n;
    if (nos.desarmes < dz * 0.6 && m.contra >= 2) add('desarmes', 2.6, 'Roubamos pouca bola', `Foram ${pl(nos.desarmes, 'desarme', 'desarmes')}, e o normal seria perto de ${int(dz)}.`, 'Apertar em dupla: um cerca e o outro rouba.');
    const s = ['DEF', 'MEI', 'ATA', 'GL'].map(p => { const l = m.jogadores.filter(j => j.pos === p), b = N.setor(p); return { p, b, nota: media(l.map(j => j.nota)), ok: l.length && b }; }).filter(x => x.ok && x.b - x.nota >= 0.5).sort((a, b) => b.b - b.nota - a.b + a.nota)[0];
    if (s) add('setor-' + s.p, 2 + (s.b - s.nota), `${O_SETOR[s.p]} abaixo do normal`, `Nota média ${v1(s.nota)} ${SETOR[s.p]}. Costuma ser ${v1(s.b)}.`, { DEF: 'Conversar sobre a linha: quem sobe, quem fica e quem cobre.', MEI: 'Aproximar o meio do ataque e da defesa, sem deixar buraco.', ATA: 'Voltar para buscar a bola quando ela não chega.', GL: 'Combinar com a defesa quem sai em cada bola.' }[s.p]);
  }
  if (eles && !breve) {
    const pcE = pct(eles);
    if (eles.chutes >= nos.chutes * 1.5 && eles.chutes - nos.chutes >= 4) add('espaco', 3.2, 'Muito espaço para chutar', `Eles chutaram ${eles.chutes} vezes e a gente ${nos.chutes}.`, 'Encurtar a marcação na entrada da área.');
    if (eles.desarmes >= nos.desarmes * 1.4 && eles.desarmes - nos.desarmes >= 4) add('perdida', 2.8, 'Bola perdida no pé', `Eles roubaram ${eles.desarmes} bolas e a gente ${nos.desarmes}.`, 'Soltar a bola antes de o marcador chegar.');
    if (eles.tentados >= nos.tentados * 1.5 && m.pro <= m.contra) add('posse', 2.2, 'Corremos atrás da bola', `Eles tentaram ${eles.tentados} passes, com ${int(pcE)}% de acerto, e a gente ${nos.tentados}.`, 'Recuperou, segura: dois ou três passes simples antes de atacar.');
    const x = eles.top[0]; if (x && x.gols + x.assist >= 2) add('solto', 3 + (x.gols + x.assist) / 3, `${x.id} jogou solto`, `Participou de ${x.gols + x.assist} gols deles: ${[x.gols && pl(x.gols, 'gol', 'gols'), x.assist && pl(x.assist, 'assistência', 'assistências')].filter(Boolean).join(' e ')}.`, `Se pegar esse time de novo, deixar alguém fixo em ${x.id}.`);
  }
  if (!e.length && m.pro < m.contra) add('detalhe', 1, 'Decidido no detalhe', 'Os números ficaram perto do normal. A diferença foi nos lances dos gols.', 'Rever os gols e o capitão marcar como cada um saiu.');
  return e.sort((a, b) => b.peso - a.peso);
}

function bonsDe(m, nos, N, eles) {
  const b = [], add = (t, n) => b.push({ t, n });
  if (!m.contra) add('Defesa sem tomar gol', 'O adversário não marcou.');
  if (N && !curta(nos, N)) {
    if (nos.pc - N.pc >= 3) add('Passe acima do normal', `${int(nos.pc)}% de acerto. O normal é ${int(N.pc)}%.`);
    if (m.pro >= 3 && m.pro >= N.pro + 1) add('Ataque forte', `Fizemos ${m.pro} gols. O normal é ${v1(N.pro)}.`);
    if (nos.gols >= 2 && nos.chutes >= 4 && nos.gols / nos.chutes >= N.conv * 1.3) add('Boa pontaria', `${pl(nos.gols, 'gol', 'gols')} em ${nos.chutes} chutes.`);
    if (nos.desarmes >= N.desarmes * nos.n * 1.3) add('Marcação forte', `${nos.desarmes} desarmes. O normal seria perto de ${int(N.desarmes * nos.n)}.`);
  }
  if (eles && eles.chutes <= 3 && m.contra <= 1) add('Quase não deixamos chutar', eles.chutes ? `Eles chutaram só ${pl(eles.chutes, 'vez', 'vezes')}.` : 'Eles não chutaram nenhuma vez.');
  if (soma(m.jogadores, p => (p.gols ? 1 : 0)) >= 3) add('Gols divididos', `${m.jogadores.filter(p => p.gols).length} pessoas marcaram.`);
  return b;
}

// Cada um é comparado só com o que costuma fazer, na mesma posição. Ninguém é comparado com os outros.
function individual(p, m, jogos) {
  const todas = jogos.filter(x => x.id !== m.id).flatMap(x => x.jogadores.filter(j => j.id === p.id)), mesma = todas.filter(j => j.pos === p.pos), h = mesma.length >= 3 ? mesma : todas;
  const base = { ...p, pc: pct(p), costuma: null, bom: '', ajuste: null }; if (h.length < 3) return base;
  const t = totais(h), md = k => t[k] / h.length, pc = pct(p), er = p.tentados - p.passes, aj = [], bom = [];
  if (p.vermelhos) aj.push([9, 'Tomou cartão vermelho.', 'Cercar e esperar ajuda antes do bote.']);
  if (p.tentados >= 8 && er >= 3 && t.pc - pc >= 7) aj.push([(t.pc - pc) / 4, `Errou ${er} de ${p.tentados} passes: ${int(pc)}% de acerto, e costuma ter ${int(t.pc)}%.`, 'Jogar mais simples e tocar antes da pressão.']);
  if (p.chutes >= 4 && !p.gols) aj.push([p.chutes / 2, `Chutou ${p.chutes} vezes e não fez gol.`, 'Procurar o passe quando estiver com marcação.']);
  if (p.pos === 'ATA' && md('chutes') >= 2 && p.chutes < md('chutes') * 0.5) aj.push([2, `${p.chutes ? `Chutou ${pl(p.chutes, 'vez', 'vezes')}` : 'Não chutou'}. Costuma chutar ${v1(md('chutes'))}.`, 'Aparecer mais perto da área e pedir a bola.']);
  if (['DEF', 'MEI'].includes(p.pos) && md('desarmes') >= 1.5 && p.desarmes < md('desarmes') * 0.5) aj.push([1.8, `${p.desarmes ? `Fez ${pl(p.desarmes, 'desarme', 'desarmes')}` : 'Não fez desarme'}. Costuma fazer ${v1(md('desarmes'))}.`, 'Chegar mais perto de quem recebe a bola.']);
  if (!aj.length && t.nota - p.nota >= 0.8) aj.push([1, `Nota ${v1(p.nota)}. A média é ${v1(t.nota)}.`, 'Rever a partida com o capitão para achar o que mudou.']);
  if (p.gols) bom.push(pl(p.gols, 'gol', 'gols'));
  if (p.assist) bom.push(pl(p.assist, 'assistência', 'assistências'));
  if (p.desarmes >= 3 && p.desarmes >= md('desarmes') * 1.5) bom.push(`${p.desarmes} desarmes (acima da média)`);
  if (p.tentados >= 8 && pc - t.pc >= 5) bom.push(`${int(pc)}% de acerto no passe (acima da média)`);
  if (!bom.length && p.nota - t.nota >= 0.5) bom.push(`nota ${v1(p.nota)} (acima da média)`);
  const a = aj.sort((x, y) => y[0] - x[0])[0];
  return { ...base, costuma: { jogos: h.length, nota: t.nota, pc: t.pc }, bom: bom.join(' · '), ajuste: a ? { n: a[1], a: a[2] } : null };
}

// A meta automática nasce do erro que mais pesou. O capitão pode trocar.
function sugerirMeta(m, nos, N, erros) {
  for (const { k } of erros) {
    if (k === 'vermelho') return { k, v: 0 };
    if (k === 'passe') return { k, v: Math.min(95, int(Math.max(nos.pc + 3, Math.min(N?.pc ?? 75, nos.pc + 8)))) };
    if (k === 'chutes' || k === 'conversao') return { k: 'chutes', v: Math.max(nos.chutes + 1, int((N?.chutes ?? 1) * nos.n)) };
    if (k === 'desarmes' || k === 'perdida') return { k: 'desarmes', v: Math.max(nos.desarmes + 1, int((N?.desarmes ?? 1) * nos.n)) };
    if (k.startsWith('gol-') || ['facil', 'sofridos', 'espaco', 'solto'].includes(k)) return { k: 'sofrer', v: Math.max(1, Math.min(m.contra - 1, 2)) };
  }
  return { k: 'sofrer', v: Math.max(1, m.contra) };
}

export function analisar(m, jogos, x = {}) {
  const nos = totais(m.jogadores), N = normal(jogos, m), eles = m.eles ?? null, gols = x.gols ?? [], erros = errosDe(m, nos, N, eles, gols);
  const auto = sugerirMeta(m, nos, N, erros), meta = x.meta ?? auto;
  const linha = (nome, a, n, r) => ({ nome, nos: a, normal: n, eles: r });
  return {
    nos, avisos: avisosDe(m, nos, N), erros, bons: bonsDe(m, nos, N, eles),
    individual: m.jogadores.map(p => individual(p, m, jogos)).sort((a, b) => b.nota - a.nota || a.id.localeCompare(b.id)),
    meta: { ...meta, texto: textoMeta(meta), doCapitao: !!x.meta },
    comparacao: [
      linha('Gols', m.pro, N && v1(N.pro), m.contra), linha('Chutes', nos.chutes, N && int(N.chutes * nos.n), eles?.chutes), linha('Passes tentados', nos.tentados, N && int(N.tentados * nos.n), eles?.tentados),
      linha('Acerto de passe', int(nos.pc) + '%', N && int(N.pc) + '%', eles && int(pct(eles)) + '%'), linha('Desarmes', nos.desarmes, N && int(N.desarmes * nos.n), eles?.desarmes),
      linha('Nota média', v1(nos.nota), N && v1(N.nota), eles && v1(eles.nota)), linha('Jogadores', nos.n, N && v1(N.n), eles?.n), linha('Vermelhos', nos.vermelhos, null, eles?.vermelhos),
    ].map(l => ({ ...l, normal: l.normal ?? null, eles: l.eles ?? null })),
  };
}

// Monta um campeonato inteiro. "todos" mostra também o que o capitão ainda não publicou.
export function montarCamp(c, db, nome, todos) {
  const jogos = Object.values(db.jogos), L = c.jogos.filter(x => db.jogos[x.id] && (todos || x.publicada)).map(x => ({ x, m: db.jogos[x.id] })).sort((a, b) => a.m.quando - b.m.quando);
  const partidas = L.map(({ x, m }) => {
    const a = analisar(m, jogos, x);
    return { id: m.id, rival: m.rival, quando: m.quando, pro: m.pro, contra: m.contra, res: resultado(m), fase: x.fase ?? '', publicada: !!x.publicada, geral: x.geral ?? '', notas: x.notas ?? {}, gols: x.gols ?? [], eles: m.eles ?? null, ...a };
  });
  // A meta de uma partida é conferida na seguinte do mesmo campeonato.
  partidas.forEach((p, i) => { const q = partidas[i + 1]; if (!q) return; const M = METAS[p.meta.k], v = M.vale(q, q); p.meta.feita = { valor: v, ok: M.mais ? v >= p.meta.v : v <= p.meta.v, rival: q.rival }; });
  for (const p of partidas) p.texto = textoAnalise(p, c.nome, nome);
  return { id: c.id, nome: c.nome, partidas: [...partidas].reverse(), resumo: resumir(partidas), rivais: rivais(partidas, jogos, c.rivais ?? {}), jogadores: porJogador(partidas) };
}
function resumir(P) {
  const q = r => P.filter(p => p.res === r).length, vezes = new Map();
  for (const p of P) for (const e of p.erros.filter(x => x.k !== 'solto')) { const v = vezes.get(e.k) ?? { k: e.k, t: e.t, a: e.a, n: 0, contra: [] }; v.n++; v.contra.push(p.rival); vezes.set(e.k, v); }
  const gols = P.flatMap(p => p.gols), cau = Object.keys(CAUSAS).map(k => ({ k, nome: CAUSAS[k][0], a: CAUSAS[k][1], n: gols.filter(g => g.causa === k).length })).filter(x => x.n).sort((a, b) => b.n - a.n);
  const metas = P.filter(p => p.meta.feita);
  return { jogos: P.length, v: q('V'), e: q('E'), d: q('D'), pro: soma(P, p => p.pro), contra: soma(P, p => p.contra),
    // Com menos de 3 partidas, repetir pode ser só coincidência.
    repetem: P.length >= 3 ? [...vezes.values()].filter(x => x.n >= 2).sort((a, b) => b.n - a.n) : [], causas: cau, marcados: gols.length,
    metas: { feitas: metas.filter(p => p.meta.feita.ok).length, total: metas.length }, evolucao: P.map(p => ({ id: p.id, rival: p.rival, res: p.res, pc: int(p.nos.pc), nota: p.nos.nota, chutes: p.nos.chutes, desarmes: p.nos.desarmes, contra: p.contra })) };
}
function porJogador(P) {
  const por = new Map(); for (const p of P) for (const j of p.individual) por.has(j.id) ? por.get(j.id).push({ ...j, p }) : por.set(j.id, [{ ...j, p }]);
  return [...por].map(([id, l]) => { const t = totais(l); return { id, jogos: l.length, vitorias: l.filter(x => x.p.res === 'V').length, ...t, posicoes: [...new Set(l.map(x => x.pos))],
    partidas: l.map(x => ({ rival: x.p.rival, nota: x.nota, bom: x.bom, ajuste: x.ajuste, capitao: x.p.notas[id] ?? '' })).reverse() }; }).sort((a, b) => b.nota - a.nota || a.id.localeCompare(b.id));
}
// Ficha de cada adversário, com tudo que já se jogou contra ele, dentro ou fora do campeonato.
function rivais(P, jogos, notas) {
  return [...new Set(P.map(p => p.rival))].map(r => {
    const l = jogos.filter(m => m.rival === r).sort((a, b) => b.quando - a.quando), E = l.filter(m => m.eles).map(m => m.eles), t = E.length ? { chutes: soma(E, e => e.chutes) / E.length, pc: pct({ passes: soma(E, e => e.passes), tentados: soma(E, e => e.tentados) }), desarmes: soma(E, e => e.desarmes) / E.length } : null;
    const top = new Map(); for (const e of E) for (const x of e.top) { const v = top.get(x.id) ?? { id: x.id, pos: x.pos, gols: 0, assist: 0, notas: [] }; v.gols += x.gols; v.assist += x.assist; v.notas.push(x.nota); top.set(x.id, v); }
    return { nome: r, jogos: l.map(m => ({ quando: m.quando, pro: m.pro, contra: m.contra, res: resultado(m) })), numeros: t, nota: notas[r] ?? '',
      perigo: [...top.values()].map(({ notas: n, ...x }) => ({ ...x, nota: media(n) })).sort((a, b) => b.gols + b.assist - a.gols - a.assist || b.nota - a.nota).slice(0, 3) };
  });
}

function textoAnalise(p, camp, nome) {
  const L = '━━━━━━━━━━━━━━━━━━', o = ['📋 *ANÁLISE DA PARTIDA*', `🏆 ${camp}${p.fase ? ` — ${p.fase}` : ''}`, `⚽ PEUBA FC ${p.pro} x ${p.contra} ${p.rival}`, '', L];
  if (p.erros.length) o.push('', '🔴 *O QUE AJEITAR*', '', ...p.erros.slice(0, 3).flatMap((e, i) => [`${i + 1}. *${e.t}*: ${e.n}`, `➡️ ${e.a}`]));
  if (p.bons.length) o.push('', '🟢 *O QUE DEU CERTO*', '', ...p.bons.map(b => `* ${b.t}: ${b.n}`));
  if (p.geral) o.push('', '📝 *RECADO DO CAPITÃO*', '', p.geral);
  const n = p.individual.filter(j => p.notas[j.id]); if (n.length) o.push('', ...n.map(j => `* ${nome(j.id)}: ${p.notas[j.id]}`));
  o.push('', L, '', `🎯 *META DO PRÓXIMO JOGO:* ${p.meta.texto}`);
  return o.join('\n');
}
