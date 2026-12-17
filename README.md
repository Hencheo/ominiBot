<div align="center">

# OminiBot

**Agentes autônomos configurados para o trabalho do dia a dia, rodando no seu computador.**

</div>

## Introdução

Os agentes autônomos de IA já conseguem ler código, consultar um banco de dados, navegar em sites, escrever documentos
e executar tarefas sozinhos. Mas, soltos, eles não sabem como o **seu** trabalho funciona: que regras seguir, o que
podem tocar, o que nunca devem fazer e quando é hora de parar e perguntar.

No OminiBot, cada agente é configurado com uma interpretação de como deve trabalhar. Ele recebe instruções, regras,
ferramentas e rotinas pensadas para uma função concreta do dia a dia: analisar chamados, revisar código, testar telas,
acompanhar uma rotina de infraestrutura. Assim ele deixa de ser um assistente genérico e passa a agir como um colega que
conhece o processo.

## Por que existe

- **As soluções de agente são poderosas, mas genéricas.** Cada pessoa acaba reescrevendo os mesmos prompts e
  explicando o mesmo processo toda vez.
- **Falta controle.** Um agente com acesso a terminal, banco e arquivos precisa de travas que funcionem antes do erro,
  não de um aviso depois.
- **Falta continuidade.** Muito do trabalho é recorrente e deveria rodar sozinho, no horário certo, com alguém
  acompanhando.

O OminiBot junta isso num app de chat: uma equipe de agentes, cada um com seu papel, suas regras e suas rotinas, que
você acompanha e aprova como se fossem contatos.

## Como é o uso

1. **Crie um bot** e descreva a função dele: o que faz, como faz e o que entrega.
2. **Ligue as regras** que valem para ele, por exemplo banco só leitura, produção proibida ou arquivos que nunca vão
   para o git.
3. **Dê as ferramentas**: pasta de trabalho, skills, servidores MCP e apps conectados.
4. **Converse com ele** no chat ou **agende uma rotina** para ele rodar sozinho.
5. **Acompanhe e aprove**: você vê o que ele está fazendo e decide o que importa.

## O que ele resolve

- Tarefas repetitivas viram rotinas que rodam sem você lembrar.
- O conhecimento do processo fica no bot, não só na cabeça de quem o criou.
- Ações perigosas são barradas pelas regras antes de acontecerem.
- Cada bot pode usar o modelo que fizer mais sentido (Claude, Codex ou outro provedor), sem prender a equipe a um só.

> Projeto interno em desenvolvimento ativo. Este repositório não distribui instaladores.

## O que tem

- **Bots com tudo próprio**: instruções, modelo, nível de raciocínio, pasta de trabalho, memória e habilidades (skills).
- **Rotinas**: tarefas por horário (diário, intervalo, cron ou uma vez) que rodam sozinhas.
- **Regras**: página "Regras" no painel do bot, com regras prontas para ligar, desligar e editar, além de regras
  próprias. Exemplos: banco só leitura (SELECT), arquivos que nunca vão para o git, produção proibida e comandos
  destrutivos bloqueados. Valem para bots que rodam no Claude e barram a ação antes de ela acontecer.
- **Isolado do Claude Code da máquina**: os bots Claude usam o login e a assinatura do CLI, mas não carregam o
  CLAUDE.md pessoal, as skills, os plugins, os hooks das settings, os MCPs/conectores nem a memória automática do
  usuário. Os mods (pastas em `CLAUDE_CODE_PLUGIN_DIRS`, como `~/.claude/mods/moderna-net`) continuam valendo, passados
  como `--plugin-dir`; `OMINI_CLAUDE_MODS=off` desliga e uma lista de pastas escolhe outros. Para herdar
  tudo de novo, use `OMINI_CLAUDE_INHERIT_USER_CONFIG=1` no ambiente ou em `environment` do motor Claude no config.json.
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
OminiBot © 2026 Hencheo. Os avisos de terceiros estão em [NOTICE](NOTICE), [LICENSING.md](LICENSING.md) e
[`third_party/`](third_party/). Os componentes empacotados (Cua Driver, Open Bot Avatar e outras dependências) mantêm
as próprias licenças.
