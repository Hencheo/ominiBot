# Origem do código

O OminiBot parte do OpenMausBot (Apache License 2.0):

- Repositório original: https://github.com/milind-soni/OpenMausBot
- Commit de partida: 8eb147a (versão 0.1.187, 29/11/2026)
- Para procurar correções do original: comparar com esse commit no repositório deles.

Alterações feitas antes do commit inicial:

- Pasta `enterprise/` removida (licença própria do OpenMausBot, não Apache). O servidor roda na edição aberta.
- Telemetria (PostHog e estatísticas de abertura) desligada: `src/lib/analytics.ts`, `electron/launch-analytics.mjs`.
- Atualização automática desligada: `electron/updater.mjs`.

Obrigações da Apache 2.0: manter `LICENSE` e `NOTICE` originais, indicar arquivos modificados e não usar a marca OpenMausBot.
