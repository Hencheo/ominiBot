<div align="center">

# OminiBot

**Uma equipe de bots de IA num app de chat, rodando no seu computador.**

</div>

Cada bot da barra lateral é um agente de verdade, com personalidade, modelo, pasta de trabalho, rotinas, habilidades e
regras próprias. Você conversa com eles como contatos, vê o que estão fazendo e aprova o que importa.

O OminiBot não depende de um único modelo: cada bot pode usar Claude, Codex ou outro provedor configurado.

> Projeto interno em desenvolvimento ativo. Este repositório não distribui instaladores.

## O que tem

- **Bots com tudo próprio**: instruções, modelo, nível de raciocínio, pasta de trabalho, memória e habilidades (skills).
- **Rotinas**: tarefas por horário (diário, intervalo, cron ou uma vez) que rodam sozinhas.
- **Regras**: página "Regras" no painel do bot, com regras prontas para ligar, desligar e editar, além de regras
  próprias. Exemplos: banco só leitura (SELECT), arquivos que nunca vão para o git, produção proibida e comandos
  destrutivos bloqueados. Valem para bots que rodam no Claude e barram a ação antes de ela acontecer.
- **Herda o Claude Code da máquina**: os bots Claude usam os MCPs, skills, hooks (mods) e o CLAUDE.md já configurados
  no computador. Para desligar, use `OMINI_CLAUDE_INHERIT_USER_CONFIG=0`.
- **Navegador embutido**: os bots navegam numa página Chromium dentro da própria janela do app, rápida e sem janelas
  extras. A busca da barra de endereço usa o Google.
- **Cofre (Vault)** para senhas e chaves que os bots usam sem vê-las.
- **Apps conectados e servidores MCP** por bot.
- **Sem anúncios, planos ou ofertas**, sem telemetria e sem atualização automática.

## Rodar a partir do código

Requisitos: Windows, macOS ou Ubuntu 24.04, **Node 24+**, **pnpm** e ao menos um agente instalado
(por exemplo o [`claude`](https://claude.com/claude-code)).

```bash
pnpm install
pnpm dev:server    # servidor → 127.0.0.1:8799
pnpm dev           # interface → http://127.0.0.1:5199
pnpm dev:desktop   # app de desktop; deixe os dois comandos acima rodando
```

Gerar o instalador:

```bash
pnpm package:win      # Windows: instalador + ZIP em release/
pnpm package:mac      # macOS
pnpm package:linux    # Linux x64
```

Conferir antes de enviar:

```bash
pnpm typecheck     # app + servidor
pnpm test          # testes
pnpm build         # checagem + build de produção
```

## Onde ficam os dados

- Dados do app: `~/.ominibot` (configuração, bots, rotinas, regras em `bot-rules/`).
- Dados do Electron e logs: pasta `OminiBot` em `AppData\Roaming` (Windows).

## Linha de comando

`server/ominibot.ts` traz uma CLI para o app em execução: `login`, `team apply ARQUIVO`, `team export`,
`run BOT "texto"`, `doctor` e `export --thread`.

---

## Menção honrosa

O OminiBot nasceu do [**OpenMausBot**](https://github.com/milind-soni/OpenMausBot), de **Milind Soni** e colaboradores,
um projeto de código aberto excelente que serviu de base para tudo isto. Obrigado pelo trabalho e por publicá-lo sob a
licença Apache 2.0. O OminiBot é uma obra derivada independente, com outro nome e outros rumos, e não tem
vínculo com o projeto original. A origem exata (versão e commit) está em [ORIGEM.md](ORIGEM.md).

Também agradecemos ao [Open Bot Avatar](https://github.com/DominikScholz/open-bot-avatar), de Dominik Scholz (MIT), de
onde vêm o motor e os desenhos dos avatares dos bots.

## Licença

[Apache License 2.0](LICENSE). Código original © 2026 Milind Soni e colaboradores do OpenMausBot; modificações do
OminiBot © 2026 seus autores. Os avisos de terceiros estão em [NOTICE](NOTICE), [LICENSING.md](LICENSING.md) e
[`third_party/`](third_party/). Os componentes empacotados (Cua Driver, Open Bot Avatar e outras dependências) mantêm
as próprias licenças.
