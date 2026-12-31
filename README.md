# Relatório Fotográfico – Manutenção Predial

Aplicativo (PWA) para a equipe de manutenção do Hospital Regional de Teófilo Otoni registrar serviços com fotos, mesmo sem internet, e gerar o relatório fotográfico diário.

**Pilha:** React, TypeScript, Vite, Tailwind CSS, IndexedDB, Service Worker e Supabase (PostgreSQL, Auth, Storage, Realtime, Edge Functions).

## Como funciona

- **Offline primeiro.** Tudo é gravado antes no aparelho (IndexedDB), inclusive o rascunho e cada foto. A tela lê sempre do banco local.
- **Envio.** Ao voltar a internet, o app envia registro e fotos. Cada item tem um UUID criado no aparelho, então reenviar não duplica.
- **Confirmação.** O banco só aceita a linha da foto se o arquivo já estiver no Storage com o mesmo tamanho. O registro só vira SINCRONIZADO depois de relido do servidor com todas as fotos.
- **Espaço.** Cópias locais de fotos já confirmadas são apagadas após 30 dias. O que não foi enviado nunca é apagado.
- **Limite conhecido.** O envio acontece com o app aberto. Se estava fechado quando a internet voltou, envia ao ser aberto.

| Pasta | Conteúdo |
|---|---|
| `src/lib` | banco local, sincronização, fotos, PDF, backup |
| `src/telas` | telas do menu |
| `src/sw.js` | Service Worker (a lista de arquivos é gerada no build) |
| `supabase/migrations` | tabelas, RLS, auditoria, Storage e dados iniciais |
| `supabase/functions` | `usuarios` (gestão pelo administrador) e `relatorio-publico` (link autorizado) |
| `tests` | segurança, modo avião e gestão |

## Colocar no ar

1. **Projeto Supabase.** Crie em região `sa-east-1` (São Paulo). Aplique `supabase/migrations` em ordem.
2. **Funções.** Publique `usuarios` e `relatorio-publico`, as duas com `verify_jwt` desligado (elas conferem a identidade no código).
   Pela linha de comando: `npx supabase link`, `npx supabase db push`, `npx supabase functions deploy`.
3. **Login.** Em Authentication, desligue "Allow new users to sign up" e exija senha de 8 caracteres.
4. **Primeiro administrador.** Em Authentication > Users > Add user, crie o seu usuário com "Auto Confirm User". **O primeiro usuário criado vira administrador**; faça isso antes de divulgar o endereço. Os demais são criados dentro do app, em Colaboradores.
5. **Site.** Em Settings > Secrets and variables > Actions > Variables, crie `VITE_SUPABASE_URL` e `VITE_SUPABASE_KEY` (chave *publishable*, nunca a *secret*). Em Settings > Pages, escolha "GitHub Actions". Cada envio para `main` publica o site.
   Qualquer hospedagem estática com HTTPS também serve: `npm run build` e publique a pasta `dist`.

## Desenvolvimento e testes

Precisa de Node 22 e Docker.

```sh
npm ci
npx supabase start             # Supabase completo local
cp .env.example .env.local     # preencha com a URL e a chave publishable locais
npm run dev
npm run test:seguranca         # permissões e RLS
npm run build && npm run test:e2e   # modo avião, queda no envio, usuários, link, backup
```

Os testes gravam dados: use apenas o Supabase local.

## Segurança e LGPD

- Sem login não se lê nada. A exceção é o link autorizado: mostra um único dia, expira e pode ser cancelado. Só o resumo (hash) do link é guardado.
- Permissões são verificadas no banco (RLS), não só na tela. Ninguém tem permissão de apagar registros.
- Autor, dia e horário de recebimento são definidos pelo servidor. Edições ficam no histórico com autor, antes e depois.
- GPS e outros metadados são removidos das fotos no aparelho. O administrador pode apagar uma foto indevida, com motivo registrado.
- **Antes do uso real, valide com o encarregado de dados (DPO) e a TI do hospital:** prazo de guarda, texto do aviso de privacidade e uso de nuvem.

## Backup

Configurações > Backup gera um arquivo com planilha, dados, fotos e histórico do período. O plano gratuito do Supabase não deve ser a única cópia: faça o backup mensal e guarde fora do sistema.
