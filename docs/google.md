# Entrar com Google: criar e manter o projeto

O botão “Entrar com Google” do painel (E91) precisa de um cadastro no Google Cloud, chamado **projeto OAuth**. É gratuito. Sem ele, o botão não aparece e todos entram com e-mail e senha.

O projeto de teste fica na conta pessoal do Rafael. Antes da produção, ele é refeito numa conta do sindicato (D15).

## O que o Google informa ao sistema

Só o e-mail da pessoa, se ele está confirmado e um número que identifica a conta (`openid` e `email`). Nada de nome, foto ou contatos. O sistema guarda só esse número.

## Criar o projeto

1. Entre em <https://console.cloud.google.com/auth> com a conta que vai ser dona do projeto. Crie um projeto, por exemplo “SINTRAVC painel”.
2. Em **Branding**, preencha o nome (“SINTRAVC”) e o e-mail de contato. Para a homologação ou a produção, cadastre antes o domínio em **Authorized domains**.
3. Em **Audience**, escolha **External**. O projeto começa em **Testing** (modo de teste).
4. Ainda em **Audience**, em **Test users**, use **Add users** para cadastrar os usuários de teste (veja abaixo).
5. Em **Data Access**, não acrescente nada além de `openid` e `email`.
6. Em **Clients**, crie um cliente do tipo **Web application**. Em **Authorized redirect URIs**, ponha o endereço de cada ambiente, exatamente assim:
   - no seu computador: `http://localhost:3000/api/acesso/callback/google`
   - na homologação e na produção: `https://<endereço do site>/api/acesso/callback/google`
7. Copie o **Client ID** e o **Client secret**. O segredo só aparece inteiro nessa hora.

Uma mudança nos endereços pode levar de 5 minutos a algumas horas para valer.

## Usuários de teste

Em **Testing**, o projeto é só para os e-mails cadastrados em **Audience › Test users**, até 100. Cadastre cada pessoa que vai testar com o mesmo e-mail Google do convite do painel.

**Exceção do Google:** a [ajuda do Google](https://support.google.com/cloud/answer/15549945?hl=en) diz que um projeto que pede só `openid`, e-mail e perfil básico, como o nosso, aceita também quem não está na lista. Por isso, a lista **não serve de proteção**. Quem decide quem entra é o painel: a pessoa precisa ter sido convidada, estar ativa e usar o mesmo e-mail.

Cadastre os e-mails mesmo assim, para o teste não depender dessa exceção.

## Colocar as chaves no sistema

- **No seu computador:** no `.env.local`.
- **Na homologação e na produção:** em `/opt/sintravc/<ambiente>.env`, e depois recrie o app (`docs/implantacao.md`).

```
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
```

O segredo nunca vai para o repositório, para o chat ou para o WhatsApp. Se vazar ou se perder, crie outro em **Clients**, troque no servidor e apague o antigo.

## Quem entra e como

- Só entra quem aceitou o convite, está ativo e usa no Google o **mesmo e-mail** do painel.
- Os três perfis de administração digitam também o código do aplicativo autenticador.
- Comunicação e Atendimento entram só com o Google.
- Quem teve as duas etapas redefinidas entra uma vez com a senha e as ativa de novo.
- Qualquer outro caso mostra a mesma mensagem, sem dizer o motivo.

## Cuidados da equipe

- **Computador compartilhado:** “Sair” do painel não sai da conta do Google. Saia do Google também, ou use um perfil do navegador para cada pessoa. Se a conta ficar aberta, outra pessoa pode entrar no seu lugar.
- **Ligue as duas etapas na sua conta Google.** Para Comunicação e Atendimento, é ela que protege o painel.

## Passar para o nome do sindicato (D15)

1. Refaça os passos acima numa conta do sindicato, com o endereço da produção.
2. Em **Audience**, publique o projeto (**In production**). O Google pode pedir uma verificação para mostrar o nome e a logo.
3. Troque as duas chaves no servidor e teste uma entrada. Ninguém precisa refazer nada, e o login com senha funciona durante a troca.
4. Apague o projeto de teste.
