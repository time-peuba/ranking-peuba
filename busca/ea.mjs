// Lê o histórico público de partidas do clube no site da EA.
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const POS = { FORWARD: 'ATA', MIDFIELDER: 'MEI', DEFENDER: 'DEF', GOALKEEPER: 'GL' };
const UNIDADE = { second: 1e3, minute: 6e4, hour: 36e5, day: 864e5, week: 6048e5, month: 2592e6, year: 31536e6 };

function props(html, chave) {
  const bruto = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  try { return JSON.parse(bruto[1]).props.pageProps[chave]; } catch { return null; }
}

// Todos os integrantes do clube, com os totais de cada um no clube.
export function lerElenco(html) {
  const l = props(html, 'membersProps')?.members;
  if (!Array.isArray(l) || !l.length || l.some(m => !m?.name)) throw new Error('A página de integrantes da EA mudou de formato ou veio vazia.');
  return l.map(m => {
    const d = rot => num(m.stats?.find(x => x.label.endsWith(rot))?.value);
    return {
      id: m.name, pos: POS[String(m.positionValue).toUpperCase()] ?? '', geral: num(m.overallRating),
      jogos: d('_GAMES_PLAYED'), gols: d('_GOALS_SCORED'), assist: d('_ASSISTS'), nota: d('_AVERAGE_MATCH_RATING'),
    };
  });
}

// Os números de cada um de um dos lados da partida.
const time = (i, lado) => i.members.filter(m => num(m.teamIndex) === lado).slice(0, 11).map(m => {
  const d = rot => num(m.details.find(x => x.label.endsWith(rot))?.value);
  return {
    id: m.name, pos: POS[m.position.split('_').pop()] ?? 'MEI', nota: num(m.rating), gols: num(m.goals),
    assist: d('_ASSISTS'), chutes: d('_SHOTS'), desarmes: d('_TACKLES_MADE'),
    passes: d('_PASSES_MADE'), tentados: d('_PASS_ATTEMPTS'), vermelhos: d('_RED_CARDS'),
  };
});

export function lerPagina(html, agora = Date.now()) {
  const h = props(html, 'matchHistoryProps');
  if (!Array.isArray(h?.items)) throw new Error('A página da EA mudou de formato ou veio sem os jogos. Tente de novo em alguns minutos.');
  const nome = String(h.header?.clubName ?? '').toLowerCase();
  return h.items.map(i => {
    const nos = Math.max(0, i.scores.findIndex(s => s.name.toLowerCase() === nome));
    const eles = 1 - nos;
    const doClube = rot => {
      const s = i.clubStats.find(x => x.label.endsWith(rot));
      return num(nos === 0 ? s?.value : s?.opponentValue);
    };
    const un = String(i.playedAgo.unit).replace(/s$/, '');
    if (!UNIDADE[un]) throw new Error(`A EA mandou uma unidade de tempo desconhecida: ${i.playedAgo.unit}`);
    return {
      id: String(i.id), tipo: i.mode,
      quando: agora - num(i.playedAgo.count) * UNIDADE[un],
      rival: i.scores[eles].name, pro: num(i.scores[nos].goals), contra: num(i.scores[eles].goals),
      defesas: doClube('_SAVES'),
      jogadores: time(i, nos), rivais: time(i, eles),
    };
  });
}

async function baixar(pagina, { clubId, plataforma }) {
  const url = `https://www.ea.com/pt-br/games/ea-sports-fc/clubs/${pagina}?clubId=${encodeURIComponent(clubId)}&platform=${encodeURIComponent(plataforma)}`;
  let r;
  try { r = await fetch(url, { signal: AbortSignal.timeout(18000) }); }
  catch { throw new Error('Não consegui falar com o site da EA. Tente de novo em 1 minuto.'); }
  if (!r.ok) throw new Error(`O site da EA recusou a consulta (código ${r.status}). Tente mais tarde.`);
  return r.text();
}
export const buscarJogos = async clube => lerPagina(await baixar('match-history', clube));
export const buscarElenco = async clube => lerElenco(await baixar('members', clube));
