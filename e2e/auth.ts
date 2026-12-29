import type { Page } from "@playwright/test";
import { expect, test } from "./guard";

export type E2EProfile =
  | "MASTER"
  | "GESTOR"
  | "DIRETOR"
  | "AUDITOR"
  | "CONSULTA"
  | "ADMINISTRATIVO";

export type E2ECredentials = {
  email: string;
  password: string;
};

/**
 * Resolve credenciais exclusivamente do ambiente. Ausência de qualquer variável
 * resulta em skip com o nome das variáveis, nunca com seus valores.
 */
export function credentialsForProfile(profile: E2EProfile): E2ECredentials {
  const prefix = `E2E_${profile}`;
  const email = process.env[`${prefix}_EMAIL`];
  const password = process.env[`${prefix}_PASSWORD`];

  test.skip(
    !email || !password,
    `Teste ignorado: defina ${prefix}_EMAIL e ${prefix}_PASSWORD no ambiente local seguro.`,
  );

  return { email: email!, password: password! };
}

/** Login pela tela real; os campos sensíveis são limpos antes de qualquer asserção final. */
export async function loginAs(page: Page, credentials: E2ECredentials): Promise<void> {
  const emailInput = page.locator('input[type="email"]');
  const passwordInput = page.locator('input[type="password"]');

  const clearCredentialFields = async () => {
    if (await passwordInput.count().catch(() => 0)) {
      await passwordInput.fill("").catch(() => undefined);
    }
    if (await emailInput.count().catch(() => 0)) {
      await emailInput.fill("").catch(() => undefined);
    }
  };

  try {
    await page.goto("/auth");
    await emailInput.fill(credentials.email);
    await passwordInput.fill(credentials.password);
    await page.locator("form").getByRole("button", { name: "Entrar", exact: true }).click();

    // Limpa imediatamente após disparar o handler de login, antes de screenshots de falha.
    await clearCredentialFields();

    await expect(
      page.getByRole("heading", { name: "Central de Comando", exact: true }),
    ).toBeVisible({ timeout: 60_000 });
  } finally {
    await clearCredentialFields();
  }
}
