import { randomUUID } from 'node:crypto';
import { TOP_PADRAO, quemDisputa, textoDisputa, sortearPares, montarRodadas, definirVencedor, textoChave, participantes, situacao, textoResultado } from './disputa.mjs';
import { REGRAS, calcularDia, tabelaDoCapitao, abaixoDoMinimo, calcularSemana, resultado, suspeitos, semanaDe, mesDe, calcularMes, textoMes, br, textoTabela, textoCapitao, estatisticas, destaquesDe, textoDestaques } from './regras.mjs';
import { montarCamp, resumirRival, CAUSAS, METAS } from './analise.mjs';

export class Erro extends Error {}
// Dia em que o time começou a usar o ranking. Tabela de antes disso aparece no Dia, mas não conta na semana nem no mês.
export const INICIO = '2026-12-28';
const VIVO_MS = 5 * 6e4;
const rascunhoVazio = () => ({ marcados: {}, pontos: {}, auto: {}, desempate: [], ajustes: {}, ignorados: {}, destaques: [] });
const PROIBIDOS = ['__proto__', 'constructor', 'prototype'];
function limparEnvio(lista, membros) {
  const ruim = () => { throw new Erro('Os jogos vieram em um formato inesperado.'); };
  const n = v => (Number.isFinite(v) && Math.abs(v) < 1e15 ? v : ruim()), t = (v, max) => (typeof v === 'string' && v && v.length <= max && !PROIBIDOS.includes(v) ? v : ruim());
  if (!Array.isArray(lista) || lista.length > 100 || (membros !== null && (!Array.isArray(membros) || membros.length > 200))) ruim();
  const nums = (o, ks) => Object.fromEntries(ks.map(k => [k, n(o[k])]));
  const time = l => (Array.isArray(l) && l.length <= 11 ? l.map(p => ({ id: t(p?.id, 40), pos: t(p.pos, 5), ...nums(p, ['nota', 'gols', 'assist', 'chutes', 'desarmes', 'passes', 'tentados', 'vermelhos']) })) : ruim());
  return {
    lista: lista.map(j => ({ id: /^\d{1,30}$/.test(j?.id) ? String(j.id) : ruim(), tipo: t(j.tipo, 20), ...nums(j, ['quando', 'pro', 'contra', 'defesas']), rival: String(j.rival ?? '').slice(0, 60),
      jogadores: time(j.jogadores), ...(j.rivais?.length ? { eles: resumirRival(time(j.rivais)) } : {}) })),
    membros: membros && membros.map(m => ({ id: t(m?.id, 40), pos: String(m.pos ?? '').slice(0, 5), ...nums(m, ['geral', 'jogos', 'gols', 'assist', 'nota']) })),
  };
}

// Tudo do ranking em cima de um conjunto de dados. Quem chama lê e grava.
export function abrir(db) {
db.disputa ??= { top: TOP_PADRAO, fora: {} };
db.chaves ??= [];
db.camps ??= [];
db.fechaMes ??= 28;
db.inicio ??= INICIO;
const contam = () => db.dias.filter(d => d.data >= db.inicio);
db.rascunho.pontos ??= {};
db.rascunho.auto ??= {};
const nome = id => db.jogadores[id]?.apelido || id;
// O servidor não roda no horário do Brasil, então as 3 horas entram na conta. O "dia de jogo" vira às 6h da manhã: partida de 0h30 ainda é da noite anterior.
const noite = t => new Date(t - 9 * 36e5).toISOString().slice(0, 10);
// Partida de campeonato tem análise própria, então não entra sozinha na tabela do dia. O capitão ainda pode marcar.
const emCamp = id => db.camps.some(c => c.jogos.some(x => x.id === id));
function abertos() {
  const usados = new Set(db.dias.flatMap(d => d.jogos));
  const l = Object.values(db.jogos).filter(m => !usados.has(m.id)).sort((a, b) => b.quando - a.quando);
  return l.map(m => ({ ...m, res: resultado(m), suspeitos: suspeitos(m), ...(emCamp(m.id) ? { camp: true } : {}),
    marcado: db.rascunho.marcados[m.id] ?? (!emCamp(m.id) && noite(m.quando) === noite(l[0].quando)) }));
}
const calcularRascunho = () => calcularDia(abertos().filter(m => m.marcado), db.rascunho);
// Aviso ao vivo para os jogadores. Liga quando o capitão mexe nos jogos do dia ou dá pontos, e as outras mudanças só mantêm ligado.
// Desliga quando ele sai, fecha a página, fecha o dia ou para por 5 minutos. Mostra quantos já têm pontos, nunca quem nem quanto.
const ligado = () => !!db.montando && Date.now() - db.montando <= VIVO_MS;
const mexeu = liga => { if (liga || ligado()) db.montando = Date.now(); };
function vivo() {
  if (!ligado() || !abertos().some(m => m.marcado)) return null;
  const previa = calcularRascunho();
  return { feitos: tabelaDoCapitao(previa, db.rascunho).length, total: previa.length };
}
const calcularFora = () => abaixoDoMinimo(abertos().filter(m => m.marcado), db.rascunho);
// Quantos lugares cada um subiu (+) ou caiu (-) desde o dia anterior. Quem não estava na tabela de antes fica sem seta.
const mediu = (linhas, antes, lugar = (r, i) => i + 1) => {
  const de = new Map(antes.map((r, i) => [r.id, lugar(r, i)]));
  return linhas.map((r, i) => ({ ...r, mov: de.has(r.id) ? de.get(r.id) - lugar(r, i) : null }));
};
const semUltimo = dias => { const ult = dias.reduce((m, d) => (d.data > m ? d.data : m), ''); return dias.filter(d => d.data !== ult); };
function grupos(chaveDe, titulo, craque) {
  const g = new Map();
  for (const d of contam()) { const k = chaveDe(d.data); g.has(k) ? g.get(k).push(d) : g.set(k, [d]); }
  return [...g].sort((a, b) => b[0].localeCompare(a[0])).map(([chave, dias]) => {
    const { linhas: l, fora } = calcularSemana(dias), linhas = mediu(l, calcularSemana(semUltimo(dias)).linhas);
    return { chave, titulo: titulo(chave), dias: dias.length, linhas, fora, texto: linhas.length ? textoTabela(linhas, { titulo: titulo(chave), craque }, nome) : '' };
  });
}
const membro = id => db.elenco?.membros.find(m => m.id === id);
function meses() {
  const m = new Map(contam().map(d => mesDe(d.data, db.fechaMes, db.inicio)).map(x => [x.ini, x]));
  return [...m.values()].sort((a, b) => b.ini.localeCompare(a.ini)).map(({ ini, fim }) => {
    const dias = contam().filter(d => d.data >= ini && d.data <= fim);
    const { linhas: l, fora } = calcularMes(dias), linhas = mediu(l, calcularMes(semUltimo(dias)).linhas, r => r.lugar);
    return { chave: ini, titulo: `RANKING MENSAL — ${br(ini).slice(0, 5)} A ${br(fim)}`, dias: dias.length, linhas, fora, texto: textoMes(linhas, { ini, fim }, nome) };
  });
}
const jogou = id => Object.values(db.jogos).some(m => m.jogadores.some(p => p.id === id));
function posicaoDe(id) {
  if (db.jogadores[id]?.posicao) return db.jogadores[id].posicao;
  // Sem posição escrita, usa a que ele mais jogou segundo a EA.
  const n = {};
  for (const m of Object.values(db.jogos)) for (const p of m.jogadores) if (p.id === id) n[p.pos] = (n[p.pos] ?? 0) + 1;
  return Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0] ?? membro(id)?.pos ?? '';
}
function disputas(semanas) {
  const { top, fora } = db.disputa;
  return semanas.map(s => {
    const dias = contam().filter(d => semanaDe(d.data).ini === s.chave);
    const periodo = s.titulo.split('— ')[1], q = quemDisputa(dias, Object.keys(db.jogadores), top);
    const marca = l => l.map(r => ({ ...r, posicao: posicaoDe(r.id), marcado: !fora[`${s.chave}|${r.id}`] }));
    const falta = marca(q.falta), abaixo = marca(q.abaixo), so = l => l.filter(r => r.marcado);
    return { chave: s.chave, periodo, dias: dias.length, falta, abaixo, texto: textoDisputa({ falta: so(falta), abaixo: so(abaixo) }, { periodo, top }, nome, posicaoDe) };
  });
}
// Disputas criadas antes de guardar a semana usam a semana em que foram sorteadas.
const semanaDaChave = c => c.semana ?? semanaDe(new Date(c.criada - 3 * 36e5).toISOString().slice(0, 10)).ini;
// Jogador só recebe a análise que o capitão publicou.
function campeonatos(chefe) {
  return { lista: db.camps.map(c => montarCamp(c, db, nome, chefe)), causas: Object.fromEntries(Object.entries(CAUSAS).map(([k, [n]]) => [k, n])), metas: Object.fromEntries(Object.entries(METAS).map(([k, { nome: n, un }]) => [k, { nome: n, un }])),
    escolher: chefe ? Object.values(db.jogos).filter(m => !emCamp(m.id) && m.jogadores.length).sort((a, b) => b.quando - a.quando).slice(0, 40).map(m => ({ id: m.id, rival: m.rival, pro: m.pro, contra: m.contra, quando: m.quando, tipo: m.tipo, res: resultado(m) })) : [] };
}
function estado({ chefe = false } = {}) {
  const semanas = grupos(d => semanaDe(d).ini, k => `MELHORES DA SEMANA — ${br(k).slice(0, 5)} A ${br(semanaDe(k).fim)}`, 'CRAQUE DA SEMANA');
  const dias = [...db.dias].sort((a, b) => b.data.localeCompare(a.data)).map((d, i, todos) => {
    const titulo = `MELHORES DO DIA — ${br(d.data)}`;
    // Tabelas fechadas antes desta correção perderam o comentário na linha, mas ele ficou no rascunho salvo.
    const linhas = mediu(d.linhas, todos[i + 1]?.linhas ?? []).map(l => ({ ...l, motivo: l.motivo || String(d.rascunho?.ajustes?.[l.id]?.motivo ?? '').trim() }));
    const destaques = destaquesDe(linhas, d.destaques), jogosDoDia = d.jogos.map(id => db.jogos[id]).filter(Boolean);
    return { ...d, linhas, destaques, escolhidos: d.destaques ?? [], textoDestaques: textoDestaques(linhas, destaques, d.data, nome), estat: estatisticas(jogosDoDia, d.rascunho), textoCapitao: textoCapitao(linhas, nome), chave: d.data, titulo, texto: textoTabela(d.linhas, { titulo, craque: 'CRAQUE DO DIA', destaques }, nome) };
  });
  const jogos = abertos(), previa = calcularRascunho(), abaixo = calcularFora();
  return {
    regras: REGRAS, ultimaBusca: db.ultimaBusca, aviso: db.aviso, jogadores: db.jogadores, rascunho: db.rascunho,
    estat: estatisticas(jogos.filter(j => j.marcado), db.rascunho),
    jogos, previa, abaixo, tabela: tabelaDoCapitao(previa, db.rascunho), dias,
    semanas, disputas: disputas(semanas), top: db.disputa.top,
    chaves: db.chaves.map(c => {
      const semana = semanaDaChave(c), s = semanas.find(x => x.chave === semana);
      const base = { linhas: [...(s?.linhas ?? []), ...(s?.fora ?? [])], dias: s?.dias ?? 0, periodo: `${br(semana).slice(0, 5)} A ${br(semanaDe(semana).fim).slice(0, 5)}` };
      return {
        id: c.id, posicao: c.posicao, criada: c.criada, ids: participantes(c), sorteada: !!c.pares, semana, periodo: base.periodo,
        notas: c.notas ?? {}, nota: c.nota ?? '', ...situacao(c), texto: c.pares ? textoChave(c, nome) : '', textoResultado: textoResultado(c, base, nome),
      };
    }),
    podeTirar: Object.keys(db.jogadores).filter(id => !jogou(id) && !membro(id)), elenco: db.elenco ?? null,
    posicoes: Object.fromEntries(Object.keys(db.jogadores).map(id => [id, posicaoDe(id)])),
    fechaMes: db.fechaMes, inicio: db.inicio, meses: meses(), vivo: vivo(), camps: campeonatos(chefe),
  };
}
const limpo = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const acoes = {
  // Os jogos chegam do atalho no PC. O site nunca lê a página da EA.
  receber({ lista, membros }) {
    const { lista: l, membros: m } = limparEnvio(lista, membros), tinha = Object.keys(db.jogos).length > 0;
    const falhas = ['league', 'friendly', 'playoff'].filter(t => { const x = l.filter(j => j.tipo === t); return tinha && x.length >= 10 && !x.some(j => db.jogos[j.id]); });
    const novos = l.filter(j => !db.jogos[j.id]).length;
    // Guarda a primeira leitura: é quando o "há X horas" da EA está mais preciso.
    for (const j of l) { db.jogos[j.id] ??= j; if (j.eles) db.jogos[j.id].eles ??= j.eles; }
    for (const j of l) for (const p of j.jogadores) db.jogadores[p.id] ??= { apelido: '' };
    if (m) { db.elenco = { quando: Date.now(), membros: m }; for (const x of m) db.jogadores[x.id] ??= { apelido: '' }; }
    db.ultimaBusca = Date.now();
    db.aviso = !m ? 'Os jogos foram atualizados, mas a EA não mandou a lista de integrantes. Tente de novo mais tarde.' : falhas.length ? 'Pode ter ficado jogo de fora: a EA só mostra os 10 últimos de cada tipo e nenhum deles estava salvo aqui. Em noite longa, busque a cada 8 ou 9 jogos.' : null;
    return { novos, aviso: db.aviso };
  },
  rascunho(b) {
    const r = db.rascunho;
    if (b.jogo) {
      if (!db.jogos[b.jogo]) throw new Erro('Jogo não encontrado.');
      r.marcados[b.jogo] = !!b.marcado;
    }
    if (b.ignorar) {
      const [jogo, id] = String(b.ignorar).split('|');
      const p = db.jogos[jogo]?.jogadores.find(x => x.id === id);
      if (!p) throw new Erro('Jogador não encontrado nesse jogo.');
      r.ignorados[b.ignorar] ? delete r.ignorados[b.ignorar] : r.ignorados[b.ignorar] = true; }
    if (b.avaliar) {
      const { id, pontos, motivo } = obj(b.avaliar);
      if (!db.jogadores[id]) throw new Erro('Jogador não encontrado.');
      if (motivo !== undefined) r.ajustes[id] = { motivo: String(motivo ?? '').slice(0, 120) };
      if (pontos !== undefined) {
        const t = String(pontos ?? '').trim();
        if (!t) delete r.pontos[id];
        else if (/^\d{1,9}$/.test(t)) r.pontos[id] = Number(t); // sem teto; 9 dígitos é só o que cabe na tela
        else throw new Erro(`Escreva os pontos só com números, sem vírgula.`);
        delete r.auto[id]; // o capitão mexeu, então o ponto é dele
      }
    }
    // Preenche só quem ainda está sem pontos. O que o capitão já deu não muda.
    if (b.sugestao) for (const l of calcularRascunho()) if (!(l.id in r.pontos)) { r.pontos[l.id] = Math.round(l.pts); r.auto[l.id] = true; }
    // Tira só o que o botão preencheu.
    if (b.limparSugestao) { for (const id of Object.keys(r.auto)) delete r.pontos[id]; r.auto = {}; }
    if (b.subir) {
      const t = tabelaDoCapitao(calcularRascunho(), r), i = t.findIndex(l => l.id === b.subir);
      if (i < 1 || t[i].pts !== t[i - 1].pts) throw new Erro('Só dá para trocar a ordem de quem está empatado.');
      const ids = t.map(l => l.id); [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]];
      r.desempate = ids;
    }
    mexeu(b.jogo || b.sugestao || obj(b.avaliar).pontos !== undefined);
  },
  fechar({ data }) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || Number.isNaN(Date.parse(data))) throw new Erro('Escolha uma data válida.');
    if (db.dias.some(d => d.data === data)) throw new Erro(`Já existe tabela em ${br(data)}. Escolha outra data ou reabra aquela tabela.`);
    const previa = calcularRascunho(), linhas = tabelaDoCapitao(previa, db.rascunho);
    if (!previa.length) throw new Erro(`Ninguém tem ${REGRAS.minimoPartidas} partidas válidas nos jogos marcados, então não dá para fechar a tabela.`);
    const sem = previa.filter(l => !linhas.some(x => x.id === l.id)).map(l => nome(l.id));
    if (sem.length) throw new Erro(`Falta dar os pontos de: ${sem.join(', ')}.`);
    db.dias.push({ data, jogos: abertos().filter(m => m.marcado).map(m => m.id), linhas, rascunho: db.rascunho,
      destaques: (db.rascunho.destaques ?? []).filter(id => linhas.some(l => l.id === id)) });
    db.rascunho = rascunhoVazio();
    db.montando = null;
  },
  // O capitão saiu ou fechou a página.
  pausar() { db.montando = null; },
  fecharMes({ dia }) {
    const n = Number(dia);
    if (!Number.isInteger(n) || n < 1 || n > 28) throw new Erro('O dia de fechamento do mês vai de 1 a 28.');
    db.fechaMes = n;
  },
  destaque({ data, id }) {
    const d = db.dias.find(x => x.data === data);
    if (!d) throw new Erro('Tabela não encontrada.');
    if (!d.linhas.some(l => l.id === id)) throw new Erro('Escolha alguém que esteja na tabela do dia.');
    const l = d.destaques ?? [];
    if (!l.includes(id) && l.length >= REGRAS.maxDestaques) throw new Erro(`São no máximo ${REGRAS.maxDestaques} destaques. Tire um antes de escolher outro.`);
    d.destaques = l.includes(id) ? l.filter(x => x !== id) : [...l, id];
  },
  reabrir({ data }) {
    const d = db.dias.find(x => x.data === data);
    if (!d) throw new Erro('Tabela não encontrada.');
    db.dias = db.dias.filter(x => x !== d);
    // Tabela fechada antes de o capitão dar os pontos: começa com os pontos que ela tinha.
    const pontos = d.rascunho.pontos ?? Object.fromEntries(d.linhas.map(l => [l.id, Math.round(l.pts)]));
    db.rascunho = { ...d.rascunho, pontos, auto: d.rascunho.auto ?? {}, destaques: d.destaques ?? [], marcados: Object.fromEntries(abertos().map(m => [m.id, d.jogos.includes(m.id)])) };
  },
  // Tira a tabela do dia, da semana e do mês. Os jogos voltam para montar de novo, sem a avaliação antiga.
  excluir({ data }) {
    const d = db.dias.find(x => x.data === data);
    if (!d) throw new Erro('Tabela não encontrada.');
    db.dias = db.dias.filter(x => x !== d);
    db.excluidas = [...(db.excluidas ?? []), { ...d, excluidaEm: Date.now() }].slice(-20);
    const r = db.rascunho;
    if (Object.keys(r.ignorados).length || Object.keys(r.pontos).length) {
      // Há outra avaliação em andamento: preserva e deixa estes jogos desmarcados.
      for (const id of d.jogos) r.marcados[id] = false;
    } else {
      db.rascunho = { ...rascunhoVazio(), marcados: Object.fromEntries(abertos().map(m => [m.id, d.jogos.includes(m.id)])) };
    }
  },
  jogador({ id, apelido, posicao }) {
    const j = db.jogadores[id];
    if (!j) throw new Erro('Jogador não encontrado.');
    if (typeof apelido === 'string') j.apelido = apelido.replace(/\s+/g, ' ').trim().slice(0, 24);
    if (typeof posicao === 'string') j.posicao = limpo(posicao, 12).toUpperCase();
  },
  // Para quem é do time mas ainda não apareceu em nenhum jogo (0 dias na semana).
  novoJogador({ id, apelido }) {
    const novo = limpo(id, 32);
    if (!novo) throw new Erro('Escreva o ID do jogador na EA.');
    if (Object.keys(db.jogadores).some(x => x.toLowerCase() === novo.toLowerCase())) throw new Erro(`${novo} já está na lista.`);
    db.jogadores[novo] = { apelido: limpo(apelido, 24), manual: true };
  },
  tirarJogador({ id }) {
    if (!db.jogadores[id]) throw new Erro('Jogador não encontrado.');
    if (membro(id)) throw new Erro(`${nome(id)} está no elenco do clube na EA, então não dá para tirar da lista.`);
    if (jogou(id)) throw new Erro(`${nome(id)} já jogou pelo time, então não dá para tirar da lista.`);
    if (db.chaves.some(c => participantes(c).includes(id))) throw new Erro(`${nome(id)} está em uma disputa. Exclua a disputa antes.`);
    delete db.jogadores[id];
  },
  disputa({ top, semana, id, marcado }) {
    if (top !== undefined) {
      const n = Math.round(Number(top));
      if (!(n >= 1 && n <= 20)) throw new Erro('O TOP mínimo vai de 1 a 20.');
      db.disputa.top = n;
    }
    if (id !== undefined) {
      if (!db.jogadores[id] || !/^\d{4}-\d{2}-\d{2}$/.test(semana)) throw new Erro('Jogador não encontrado.');
      const k = `${semana}|${id}`;
      if (marcado) delete db.disputa.fora[k]; else db.disputa.fora[k] = true;
    }
  },
  sortear({ posicao, ids, semana, sorteio }) {
    const pos = limpo(posicao, 20).toUpperCase(), l = [...new Set(Array.isArray(ids) ? ids : [])];
    if (!pos) throw new Erro('Escreva qual posição está em disputa.');
    if (l.length < 2) throw new Erro('Escolha pelo menos 2 jogadores para a disputa.');
    if (l.length > 32 || l.some(i => !db.jogadores[i])) throw new Erro('A lista de jogadores é inválida.');
    db.chaves.unshift({ id: randomUUID(), posicao: pos, criada: Date.now(), ids: l, notas: {}, nota: '',
      ...(/^\d{4}-\d{2}-\d{2}$/.test(semana) && !Number.isNaN(Date.parse(semana)) ? { semana: semanaDe(semana).ini } : {}),
      ...(sorteio === false ? {} : { pares: sortearPares(l), vencedores: {} }) });
  },
  vencedor({ chave, r, i, id }) {
    const c = db.chaves.find(x => x.id === chave);
    if (!c?.pares || !definirVencedor(c, r, i, id)) throw new Erro('Esse confronto ainda não pode ser decidido.');
  },
  // Só nas disputas sem sorteio. Clicar de novo em quem ganhou desfaz.
  vaga({ chave, id }) {
    const c = db.chaves.find(x => x.id === chave);
    if (!c || c.pares || !participantes(c).includes(id)) throw new Erro('Não dá para escolher esse jogador nesta disputa.');
    c.vaga = c.vaga === id ? null : id;
  },
  anotar({ chave, id, texto }) {
    const c = db.chaves.find(x => x.id === chave);
    if (!c) throw new Erro('Disputa não encontrada.');
    if (id === undefined) { c.nota = String(texto ?? '').trim().slice(0, 600); return; }
    if (!participantes(c).includes(id)) throw new Erro('Esse jogador não está nesta disputa.');
    c.notas ??= {};
    const t = limpo(texto, 160);
    if (t) c.notas[id] = t; else delete c.notas[id];
  },
  campNovo({ nome: n }) {
    const t = limpo(n, 40);
    if (!t) throw new Erro('Escreva o nome do campeonato.');
    if (db.camps.some(c => c.nome.toLowerCase() === t.toLowerCase())) throw new Erro(`Já existe o campeonato ${t}.`);
    if (db.camps.length >= 60) throw new Erro('São no máximo 60 campeonatos. Exclua um antigo antes.');
    db.camps.unshift({ id: randomUUID(), nome: t, criado: Date.now(), jogos: [], rivais: {} });
  },
  campExcluir({ camp }) {
    if (!db.camps.some(c => c.id === camp)) throw new Erro('Campeonato não encontrado.');
    db.camps = db.camps.filter(c => c.id !== camp);
  },
  // Coloca, tira e comenta uma partida do campeonato. Cada pedido muda uma coisa só.
  campJogo({ camp, jogo, tirar, publicar, geral, fase, nota, gol, tirarGol, meta, rival }) {
    const c = db.camps.find(x => x.id === camp), m = Object.hasOwn(db.jogos, String(jogo)) ? db.jogos[jogo] : null;
    if (!c) throw new Erro('Campeonato não encontrado.');
    if (!m) throw new Erro('Partida não encontrada.');
    let x = c.jogos.find(j => j.id === m.id);
    if (!x) {
      if (tirar) return;
      if (emCamp(m.id)) throw new Erro('Essa partida já está em outro campeonato.');
      if (c.jogos.length >= 60) throw new Erro('São no máximo 60 partidas por campeonato.');
      c.jogos.push(x = { id: m.id, publicada: false, geral: '', fase: '', notas: {}, gols: [] });
    }
    if (tirar) { c.jogos = c.jogos.filter(j => j !== x); return; }
    if (publicar !== undefined) x.publicada = publicar === true;
    if (geral !== undefined) x.geral = String(geral ?? '').trim().slice(0, 800);
    if (fase !== undefined) x.fase = limpo(fase, 30);
    if (rival !== undefined) { const t = String(rival ?? '').trim().slice(0, 400); c.rivais = Object.fromEntries([...Object.entries(c.rivais ?? {}).filter(([k]) => k !== m.rival), ...(t ? [[m.rival, t]] : [])]); }
    if (nota !== undefined) {
      const { id, texto } = obj(nota), t = limpo(texto, 200);
      if (!m.jogadores.some(p => p.id === id)) throw new Erro('Esse jogador não jogou esta partida.');
      if (t) x.notas[id] = t; else delete x.notas[id];
    }
    if (gol !== undefined) {
      const { causa, min, obs } = obj(gol), n = String(min ?? '').trim();
      if (!Object.hasOwn(CAUSAS, String(causa))) throw new Erro('Escolha como saiu o gol.');
      if (n && !(/^\d{1,3}$/.test(n) && +n >= 1 && +n <= 130)) throw new Erro('O minuto do gol vai de 1 a 130.');
      if (x.gols.length >= m.contra) throw new Erro(m.contra ? `Os ${m.contra} gols deles já estão marcados.` : 'Eles não fizeram gol nesta partida.');
      x.gols.push({ causa, min: n ? +n : null, obs: limpo(obs, 120) });
      x.gols.sort((a, b) => (a.min ?? 999) - (b.min ?? 999));
    }
    if (tirarGol !== undefined) x.gols = x.gols.filter((_, i) => i !== tirarGol);
    if (meta !== undefined) {
      if (meta === null) { delete x.meta; return; }
      const { k, v } = obj(meta), n = Number(v);
      if (!Object.hasOwn(METAS, String(k))) throw new Erro('Escolha uma meta da lista.');
      if (k !== 'vermelho' && !(Number.isInteger(n) && n >= 0 && n <= METAS[k].max)) throw new Erro(`Essa meta vai de 0 a ${METAS[k].max}.`);
      x.meta = { k, v: k === 'vermelho' ? 0 : n };
    }
  },
  excluirChave({ id }) {
    if (!db.chaves.some(c => c.id === id)) throw new Erro('Disputa não encontrada.');
    db.chaves = db.chaves.filter(c => c.id !== id);
  },
};
return { estado, acoes, vivo };
}

// O que o jogador recebe: só o que já foi fechado. O dia em montagem nem sai do servidor.
export function visaoJogador(e) {
  const { podeTirar, ...r } = e;
  return { ...r, capitao: false, aviso: null, jogos: [], previa: [], abaixo: [], tabela: [], estat: [], podeTirar: [],
    rascunho: { marcados: {}, pontos: {}, auto: {}, desempate: [], ajustes: {}, ignorados: {}, destaques: [] },
    dias: e.dias.map(({ rascunho, ...d }) => d) };
}
