import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";

import { banco } from "@/lib/db";
import { contaLogin, duasEtapas, perfil, pessoaEquipe, sessao, verificacao } from "@/lib/db/schema";
import { lerEnvAcesso } from "@/lib/env";

import { PREFIXO_COOKIE } from "./cookies";
import { pedirCodigoDepoisDoGoogle } from "./desafio-google";
import { podeEntrarPeloGoogle } from "./google-regras";
import { OPCOES_DO_IP } from "./ip";
import { OPCOES_TOTP } from "./opcoes-totp";

/**
 * Better Auth da equipe (E35, E36). A pessoa_equipe é a tabela de usuários; as outras tabelas
 * têm nomes em português e o mapeamento está aqui.
 *
 * O login só passa pelas nossas funções (entrar e confirmarCodigo, em ./entrar.ts), que aplicam
 * o bloqueio por tentativas (RN05). Por isso as rotas HTTP de login e cadastro ficam desligadas.
 */
function criarAuth() {
  const { BETTER_AUTH_SECRET, URL_SITE, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = lerEnvAcesso();

  return betterAuth({
    appName: "SINTRAVC",
    baseURL: URL_SITE,
    basePath: "/api/acesso",
    secret: BETTER_AUTH_SECRET,
    database: drizzleAdapter(banco(), {
      provider: "pg",
      schema: { pessoaEquipe, sessao, contaLogin, verificacao, duasEtapas },
    }),
    advanced: {
      database: { generateId: "uuid" },
      cookiePrefix: PREFIXO_COOKIE,
      ipAddress: OPCOES_DO_IP,
    },
    // Só a equipe entra, por convite (RN46). Nada de cadastro aberto.
    emailAndPassword: { enabled: true, disableSignUp: true },
    // Entrar com Google (E91), só pelas funções de ./google.ts. Sem as chaves, fica desligado.
    socialProviders:
      GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET
        ? {
            google: {
              clientId: GOOGLE_CLIENT_ID,
              clientSecret: GOOGLE_CLIENT_SECRET,
              // Sem cadastro automático: só entra quem já foi convidado.
              disableSignUp: true,
              // Só o necessário (LGPD): nada de nome, foto ou permissões dadas antes.
              disableDefaultScope: true,
              scope: ["openid", "email"],
              includeGrantedScopes: false,
              // O computador pode ser compartilhado: a pessoa sempre escolhe a conta.
              prompt: "select_account",
            },
          }
        : undefined,
    disabledPaths: [
      "/sign-up/email",
      "/sign-in/email",
      "/two-factor/verify-totp",
      "/two-factor/verify-backup-code",
      "/two-factor/send-otp",
      "/two-factor/verify-otp",
      // Nova senha só pelo nosso fluxo (nova-senha.ts), que aplica a RN47 (E38).
      "/request-password-reset",
      "/reset-password",
      "/reset-password/:token",
      "/change-password",
      "/update-user",
      "/change-email",
      "/delete-user",
    ],
    // Os perfis de administração digitam o código do sistema também depois do Google (E91).
    hooks: { after: pedirCodigoDepoisDoGoogle },
    user: {
      modelName: "pessoaEquipe",
      // Quem entra pelo Google (E91). O motivo não sai daqui: a tela mostra sempre a mesma recusa.
      validateUserInfo: async ({ user, source }) => {
        if (source.method === "oauth" && !(await podeEntrarPeloGoogle(user))) return { error: "recusado" };
      },
      fields: {
        name: "nome",
        emailVerified: "emailVerificado",
        image: "imagem",
        createdAt: "criadoEm",
        updatedAt: "atualizadoEm",
      },
      additionalFields: {
        perfil: { type: [...perfil.enumValues], required: true, input: false },
        situacao: { type: ["pendente", "ativa", "desativada"], required: false, input: false },
      },
    },
    session: {
      modelName: "sessao",
      fields: {
        userId: "pessoaId",
        expiresAt: "expiraEm",
        ipAddress: "ip",
        userAgent: "agenteUsuario",
        createdAt: "criadoEm",
        updatedAt: "atualizadoEm",
      },
      // Teto do cookie. As regras de verdade (2 h sem uso, 12 h após o login; E05) vêm do
      // Parametro e são conferidas em sessaoDaEquipe() a cada requisição do painel.
      expiresIn: 24 * 60 * 60,
      disableSessionRefresh: true,
    },
    account: {
      modelName: "contaLogin",
      // Sem accountLinking.trustedProviders de propósito: conta com e-mail não confirmado nunca é ligada.
      // Os tokens do Google não são usados nem guardados (databaseHooks, abaixo).
      updateAccountOnSignIn: false,
      fields: {
        userId: "pessoaId",
        accountId: "idNoProvedor",
        providerId: "provedor",
        accessToken: "tokenAcesso",
        refreshToken: "tokenRenovacao",
        idToken: "tokenId",
        accessTokenExpiresAt: "tokenAcessoExpiraEm",
        refreshTokenExpiresAt: "tokenRenovacaoExpiraEm",
        scope: "escopo",
        password: "senhaHash",
        createdAt: "criadoEm",
        updatedAt: "atualizadoEm",
      },
    },
    verification: {
      modelName: "verificacao",
      fields: {
        identifier: "identificador",
        value: "valor",
        expiresAt: "expiraEm",
        createdAt: "criadoEm",
        updatedAt: "atualizadoEm",
      },
    },
    databaseHooks: {
      account: {
        create: {
          before: async () => ({
            data: {
              accessToken: null,
              refreshToken: null,
              idToken: null,
              accessTokenExpiresAt: null,
              refreshTokenExpiresAt: null,
            },
          }),
        },
      },
    },
    plugins: [
      // Nada de "confiar neste computador": confirmarCodigo() nunca pede trustDevice,
      // então as duas etapas valem a cada login (E05, RNF02).
      twoFactor({
        issuer: "SINTRAVC",
        totpOptions: OPCOES_TOTP,
        // O bloqueio é o nosso (RN05), com uma contagem só para senha e código.
        accountLockout: { enabled: false },
        schema: {
          user: { fields: { twoFactorEnabled: "duasEtapasAtivas" } },
          twoFactor: {
            modelName: "duasEtapas",
            fields: {
              userId: "pessoaId",
              secret: "segredo",
              backupCodes: "codigosRecuperacao",
              verified: "verificado",
              failedVerificationCount: "falhasSeguidas",
              lockedUntil: "bloqueadoAte",
            },
          },
        },
      }),
      nextCookies(), // sempre por último
    ],
  });
}

export type Auth = ReturnType<typeof criarAuth>;

const global = globalThis as unknown as { auth?: Auth };

/** Instância do Better Auth, criada no primeiro uso. */
export function auth(): Auth {
  global.auth ??= criarAuth();
  return global.auth;
}
