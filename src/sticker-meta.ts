/**
 * Nome que aparece quando alguém toca na figurinha (metadados EXIF do WebP).
 *
 * Fica num lugar só de propósito: já aconteceu de o instalador perguntar um nome e o bot gravar outro
 * ("Criada por Dexter" no assistente, outro no código), e a figurinha saía com o nome errado.
 * Bot, CLI e assistentes de instalação leem daqui; `test/sticker-meta.test.ts` confere que os arquivos
 * dos assistentes e o `.env.example` continuam iguais a esta constante.
 */
export const DEFAULT_PACK_NAME = 'حوده حمودي💋';
/** Autor mostrado abaixo do nome do pacote. Vazio = o WhatsApp não mostra a linha. */
export const DEFAULT_PUBLISHER = '';

/**
 * Metadados padrão. `STICKER_PACK_NAME` e `STICKER_PUBLISHER` no `.env` continuam mandando:
 * variável definida (mesmo vazia) vence o padrão, como sempre foi.
 */
export function defaultStickerMeta(env: NodeJS.ProcessEnv = process.env): { packName: string; publisher: string } {
  return { packName: env.STICKER_PACK_NAME ?? DEFAULT_PACK_NAME, publisher: env.STICKER_PUBLISHER ?? DEFAULT_PUBLISHER };
}
