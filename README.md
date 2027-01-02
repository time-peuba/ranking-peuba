<p align="center"><img src="docs/banner.svg" alt="Ranking Peuba FC" width="100%"></p>

<p align="center">
  <a href="https://ranking-peuba.vercel.app"><img src="https://img.shields.io/badge/abrir_o_ranking-d3121c?style=for-the-badge" alt="Abrir o ranking"></a>
  <img src="https://img.shields.io/badge/EA_FC_27-Pro_Clubs-090909?style=for-the-badge" alt="EA FC 27, Pro Clubs">
  <img src="https://img.shields.io/badge/depend%C3%AAncias-zero-090909?style=for-the-badge" alt="Zero dependências">
</p>

O ranking oficial do **Peuba FC**. Os números vêm das partidas de verdade, o capitão dá os pontos e o time inteiro acompanha pelo celular.

### 👉 [ranking-peuba.vercel.app](https://ranking-peuba.vercel.app)

## Quem faz o quê

| | Jogador | Capitão |
|---|:---:|:---:|
| Ver tabelas, estatísticas, disputas e elenco | ✅ | ✅ |
| Dar os pontos, comentar e fechar o dia | | ✅ |
| Escolher os destaques | | ✅ |
| Copiar as tabelas e os destaques para o WhatsApp | | ✅ |
| Montar e sortear disputas por posição | | ✅ |
| Precisa de senha | Não | Sim |

O dia que ainda está sendo montado não aparece para os jogadores. A tabela só sai quando o capitão fecha.

## O que tem no site

- 🏆 **Tabelas:** dia, semana e mês, com craque, destaques e a mula da bola.
- 📋 **Campeonatos:** análise automática de cada partida, com o que ajeitar, o que deu certo e a meta do próximo jogo.
- 🔴 **Ao vivo:** um aviso aparece para o time enquanto o capitão monta a tabela.
- 📊 **Estatísticas:** nota, gols, assistências, desarmes e passes, no total do dia e jogo a jogo.
- ⚔️ **Disputa por posição:** números lado a lado, sorteio, chaveamento e anotações do capitão.
- 👥 **Jogadores:** o elenco do clube, e uma página para cada um com colocações, números e o dia a dia.
- 📋 **Regras:** a conta inteira explicada, sem segredo.

## Como funciona a pontuação

**Dia.** Quem dá os pontos é o capitão, sem limite. As estatísticas ficam do lado, com uma sugestão automática para servir de base.

<details>
<summary><b>Ver a conta da sugestão</b></summary>

<br>

Cada partida vale de 0 a 30, e a sugestão é a média por jogo, não a soma.

| Parte | Vale |
|---|---|
| Nota da EA | até 16 |
| Função em campo, conforme a posição | até 10 |
| Resultado | vitória 4, empate 2, derrota 0 |
| Cartão vermelho | tira 2 do total do dia, e 3 a cada outro |

A média do time entra como um jogo a mais para cada um. Assim, quem jogou pouco não passa fácil quem foi bem a noite toda.

</details>

**Semana.** De segunda a domingo, para quem jogou pelo menos 3 dias: média dos pontos dos dias fechados, puxada um pouco para a média do time, mais até 3 pontos de presença.

**Mês.** Média das **colocações** de cada dia, e a menor ganha. Quem ficou em 1º, 3º e 2º tem média 2,00. Só entra quem jogou pelo menos 3 dias e metade dos dias do mês.

**Para valer**
- É preciso ter no mínimo **3 partidas válidas** no dia.
- Saiu antes dos **70 minutos**, a partida não conta. Saiu depois, conta.

> 🔥 **No Peuba FC, a regularidade faz a diferença!**

## Rotina do capitão

1. Entrar no site como capitão, no PC ou no celular.
2. Clicar em **Atualizar jogos**. Em noite longa, a cada 8 ou 9 partidas, porque a EA só mostra as 10 últimas de cada tipo.
3. Marcar quem saiu cedo, dar os pontos e clicar em **Fechar o dia**.
4. Escolher os destaques e copiar as mensagens para o grupo.

## Por dentro

```mermaid
flowchart LR
  API[Site na Vercel] -->|botão Atualizar jogos| B[Busca na Cloudflare]
  B -->|lê| EA[Página do clube na EA]
  B -->|devolve os jogos| API
  API <--> DB[(Redis no Upstash)]
  C[Capitão, com senha] <--> API
  J[Jogadores, só leitura] --> API
```

| Onde | O que é |
|---|---|
| `public/index.html` | A página inteira, sem framework |
| `api/index.mjs` | A porta de entrada: confere quem é e o que pode fazer |
| `lib/nucleo.mjs` | As ações do capitão e o que cada um recebe |
| `lib/regras.mjs` | A pontuação e as mensagens das tabelas |
| `lib/disputa.mjs` | Quem entra em disputa, sorteio e chaveamento |
| `lib/acesso.mjs` | Senha, sessão e limite de tentativas |
| `lib/banco.mjs` | Leitura e gravação no Redis |
| `lib/busca.mjs` | O pedido do botão Atualizar jogos |
| `busca/` | O serviço que lê a página da EA, publicado na Cloudflare |

<details>
<summary><b>Publicar uma cópia</b></summary>

<br>

1. Importe o repositório na [Vercel](https://vercel.com/new), sem mudar as configurações.
2. Em **Storage**, crie um banco **Upstash Redis** e ligue ao projeto. Ele cria `KV_REST_API_URL` e `KV_REST_API_TOKEN`.
3. Em **Environment Variables**, crie `SENHA_CAPITAO`, com 10 caracteres ou mais.
4. Faça o **Redeploy**.

Nunca escreva a senha nem as chaves em um arquivo do repositório. Trocar a senha e refazer o deploy derruba todas as entradas antigas.

</details>

---

<p align="center"><sub>Feito pelo time, para o time. Projeto de fãs, sem ligação com a Electronic Arts.</sub></p>
