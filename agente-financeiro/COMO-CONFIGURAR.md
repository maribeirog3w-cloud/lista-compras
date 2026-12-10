# Como ligar o seu agente financeiro no WhatsApp

São 3 partes. Faça no computador, com calma. Tempo total: mais ou menos 1 hora.

- **Parte 1 – Google:** a planilha e o programa (15 min)
- **Parte 2 – Meta:** o número de WhatsApp do agente (30 min)
- **Parte 3 – Ligar os dois e testar** (10 min)

> **Boa notícia:** a Meta dá um **número de teste gratuito**, que pode conversar com até 5 números cadastrados. Como o agente é só para você, dá para começar com ele **sem comprar chip**. Se um dia quiser um número próprio, troca depois sem perder nada.

---

## Parte 1 – Google (planilha + programa)

### 1.1 Criar a planilha
1. Abra [sheets.new](https://sheets.new) (com a sua conta Google).
2. Dê o nome **Meus Gastos**.

### 1.2 Colar o programa
1. Na planilha, clique em **Extensões → Apps Script**.
2. Apague tudo o que estiver escrito no arquivo `Código.gs`.
3. Cole todo o conteúdo do arquivo **Codigo.gs** (que eu te mandei).
4. Clique no disquete 💾 (Salvar). Dê o nome **Agente financeiro** ao projeto.

### 1.3 Pegar a chave da IA (Gemini), grátis
1. Abra [aistudio.google.com/apikey](https://aistudio.google.com/apikey).
2. Clique em **Criar chave de API** (Create API key) e copie a chave (começa com `AIza...`).

### 1.4 Guardar as configurações
1. No Apps Script, clique na engrenagem ⚙️ **Configurações do projeto** (menu da esquerda).
2. Lá embaixo, em **Propriedades do script**, clique em **Adicionar propriedade** e crie:

| Propriedade | O que colocar |
|---|---|
| `GEMINI_API_KEY` | a chave do passo 1.3 |
| `VERIFY_TOKEN` | uma senha que você inventa, ex.: `marcio-gastos-2026` |
| `MEU_NUMERO` | seu WhatsApp com 55 + DDD + número, só números. Ex.: `5511987654321` |

(As outras duas, `WHATSAPP_TOKEN` e `PHONE_NUMBER_ID`, você coloca na Parte 2.)

3. Clique em **Salvar propriedades do script**.

### 1.5 Dar permissão e testar a IA
1. Volte para o editor (ícone `< >`).
2. No topo, escolha a função **configurar** e clique em **▶ Executar**.
3. O Google vai pedir permissão: **Revisar permissões → escolha sua conta → Avançado → Acessar Agente financeiro (não seguro) → Permitir**. (Aparece "não seguro" só porque o programa é seu e não foi publicado na loja do Google.)
4. Agora escolha **testarSemWhatsApp** e clique em **▶ Executar**. Na planilha deve aparecer a aba **Gastos** com um gasto de R$ 12,50 na Padaria. ✅ A IA está funcionando. (Pode apagar essa linha depois.)

### 1.6 Publicar o programa na internet
1. Clique em **Implantar → Nova implantação**.
2. Na engrenagem ao lado de "Selecione o tipo", escolha **App da Web**.
3. Preencha:
   - Executar como: **Eu**
   - Quem pode acessar: **Qualquer pessoa**
4. Clique em **Implantar** e **copie o URL do app da Web** (termina em `/exec`). Guarde: é o endereço do seu agente.

---

## Parte 2 – Meta (WhatsApp do agente)

### 2.1 Criar a conta de desenvolvedor
1. Abra [developers.facebook.com](https://developers.facebook.com) e entre com seu Facebook.
2. Clique em **Começar** / **Get started** e confirme seus dados (pode pedir confirmação por SMS do seu celular).

### 2.2 Criar o app
1. Clique em **Meus apps → Criar app**.
2. Nome: **Agente Financeiro**.
3. No caso de uso, escolha **Conectar-se com clientes pelo WhatsApp** (Connect with customers through WhatsApp).
4. Se pedir um **portfólio empresarial**, crie um com seu nome (é grátis, não precisa de CNPJ).
5. Termine a criação.

### 2.3 Pegar o número de teste e cadastrar o seu WhatsApp
1. No app, vá em **WhatsApp → Configuração da API** (API Setup).
2. Você verá um número **De (From)** de teste. Copie a **Identificação do número de telefone** (Phone number ID), um número comprido.
3. Em **Para (To)**, clique em **Gerenciar lista de números** e adicione **o seu WhatsApp pessoal**. Você vai receber um código no WhatsApp para confirmar.
4. Clique em **Enviar mensagem** para testar: deve chegar um "Hello World" no seu WhatsApp. Esse é o número do seu agente: **salve ele nos contatos** como "Agente Financeiro".

### 2.4 Criar o token permanente
(O token que aparece na tela de teste vence em 24 horas. Este aqui não vence.)
1. Abra [business.facebook.com/settings](https://business.facebook.com/settings).
2. Vá em **Usuários → Usuários do sistema → Adicionar**. Nome: `agente`, função: **Admin**.
3. Clique no usuário criado → **Atribuir ativos** → **Apps** → marque **Agente Financeiro** com **controle total** → Salvar.
4. Ainda no usuário, clique em **Gerar token**:
   - App: **Agente Financeiro**
   - Validade: **Nunca**
   - Permissões: marque **whatsapp_business_messaging** e **whatsapp_business_management**
5. Copie o token (é bem comprido). **Não mande para ninguém.**

### 2.5 Completar as configurações no Google
Volte em **Apps Script → ⚙️ Configurações do projeto → Propriedades do script** e adicione:

| Propriedade | O que colocar |
|---|---|
| `WHATSAPP_TOKEN` | o token do passo 2.4 |
| `PHONE_NUMBER_ID` | a identificação do número do passo 2.3 |

Salve. Depois, no editor, rode **testarEnvio** (▶ Executar). Deve chegar no seu WhatsApp: "Olá! Sou seu agente financeiro 👋".

> Se não chegar: em `MEU_NUMERO`, tente tirar o **9** da frente do número (ex.: `551187654321`) e rode de novo. Alguns números do Brasil são cadastrados assim no WhatsApp.

---

## Parte 3 – Ligar o WhatsApp ao programa

1. No app da Meta, vá em **WhatsApp → Configuração** (Configuration).
2. Em **Webhook**, clique em **Editar**:
   - **URL de callback:** o endereço `/exec` do passo 1.6
   - **Token de verificação:** a mesma senha do `VERIFY_TOKEN`
3. Clique em **Verificar e salvar**.
4. Ainda em Webhook, em **Campos do webhook**, clique em **Gerenciar** e **assine (Subscribe)** o campo **messages**.

### Publicar o app (para as mensagens de verdade chegarem)
Enquanto o app está "Não publicado", a Meta só manda mensagens de teste do painel. Para publicar:
1. Em **Configurações do app → Básico**, preencha:
   - **URL da Política de Privacidade:** `https://maribeirog3w-cloud.github.io/lista-compras/agente-financeiro/privacidade.html`
   - **URL de exclusão de dados:** o mesmo endereço
   - **Ícone do app:** pode usar o `icon-512.png` da lista de compras
   - **Categoria:** Utilidades (ou "Estilo de vida")
   - Clique em **Salvar alterações**
2. No menu da esquerda, clique em **Publicar** e depois no botão **Publicar** (canto de baixo).

### Ligar o app à sua conta do WhatsApp
1. Na tela **Etapa 1. Experimente**, copie a **Identificação da conta de mensagens** (WABA ID).
2. No Apps Script, crie a propriedade `WABA_ID` com esse número.
3. No editor, rode a função **ligarWebhookNaConta** (▶ Executar). No registro deve aparecer `200 {"success":true}`.

### Testar de verdade 🎉
Do seu WhatsApp, mande para o número do agente:
- `gastei 30 reais de comida`
- um **áudio**: "gastei vinte reais no mercado"
- a **foto** de um cupom fiscal
- `quanto gastei esse mês?`
- `apaga o último`

Cada gasto vira uma linha na aba **Gastos** da planilha.

---

## Se algo der errado
- **"Verificar e salvar" deu erro na Meta:** confira se o URL termina em `/exec` e se o token de verificação é igual ao `VERIFY_TOKEN`. Se continuar, me avise: consigo montar uma "ponte" gratuita para resolver.
- **O agente não responde:** no Apps Script, abra **Execuções** (menu da esquerda) e veja se aparece erro. Me mande um print.
- **Mudei o código:** vá em **Implantar → Gerenciar implantações → ✏️ Editar → Versão: Nova versão → Implantar**. Assim o endereço continua o mesmo.

## Quanto custa
- WhatsApp oficial: **grátis** quando é você quem manda a mensagem e o agente responde.
- Gemini, Apps Script e Planilhas: **grátis** no uso pessoal.
- Observação de privacidade: no plano grátis o Google pode usar as mensagens enviadas à IA para melhorar o serviço. Se preferir evitar, dá para ativar o plano pago do Gemini, que para o seu uso custa centavos por mês.
