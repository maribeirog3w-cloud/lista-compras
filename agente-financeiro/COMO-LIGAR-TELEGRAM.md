# Como ligar o agente no Telegram (10 minutos)

Usa o mesmo programa e a mesma planilha do WhatsApp. É grátis e não tem bloqueio de país.

## 1. Criar o bot (no celular)
1. Instale o **Telegram** e crie sua conta, se ainda não tiver.
2. Na busca do Telegram, procure **@BotFather** (tem um selo azul ✔) e abra a conversa.
3. Mande `/newbot`.
4. Ele pede um **nome**: mande `Agente Financeiro`.
5. Ele pede um **usuário** que termine em "bot": mande algo como `marcio_gastos_bot` (se já existir, tente outro).
6. Ele responde com um **token** (um texto tipo `123456789:AAH...`). Copie. **Não mande para ninguém.**

## 2. Colocar o token no Apps Script (no computador)
1. Cole o **Codigo.gs** novo no Apps Script, por cima de tudo, e **salve** (Cmd+S). Confira se o aviso "Mudanças não salvas" sumiu.
2. **Implantar → Gerenciar implantações → ✏️ → Versão: Nova versão → Implantar**.
3. Em ⚙️ **Configurações do projeto → Propriedades do script**, adicione:
   - `TELEGRAM_TOKEN` = o token do BotFather
   - `WEBAPP_URL` = o endereço do app da Web (o que termina em `/exec`, o mesmo do webhook da Meta)
4. Salve as propriedades.

## 3. Ligar
1. No editor, escolha a função **ligarTelegram** e clique em **▶ Executar**.
2. No registro deve aparecer `"ok":true`.

## 4. Testar
No Telegram, abra o seu bot (procure pelo usuário que você criou) e toque em **Começar**. Ele responde com o menu. Depois mande:
- `gastei 30 de comida`
- um áudio
- a foto de um cupom
- `quanto gastei esse mês?`

A primeira conversa que falar com o bot fica registrada como a sua. Outras pessoas que acharem o bot serão ignoradas.
