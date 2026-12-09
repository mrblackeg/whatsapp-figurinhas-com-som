/**
 * Vigia da conexão.
 *
 * O bot pode continuar "متصل" e parar de receber tudo: a sessão salva envelhece, o celular desvincula o
 * aparelho sem avisar, ou a rede cai e o socket não percebe. Sem vigia o bot fica mudo e ninguém sabe por quê
 * (foi o que aconteceu em 9/12/2026: processo vivo, "sessão registrada", socket aberto e nenhuma mensagem
 * chegando; só reiniciar resolvia).
 *
 * Duas pistas, nesta ordem:
 * 1. o socket se diz aberto mas o WebSocket por baixo fechou (`socketOpen: false`) — reabre na hora;
 * 2. nenhum evento do WhatsApp (mensagem, recibo, presença) há `idleMs` — reabre.
 * Se depois de `maxSilentReconnects` reaberturas ainda não chegou nada, o mais provável é a sessão ter deixado
 * de valer: aí só quem cuida do bot resolve, lendo um QR novo.
 */
export type WatchdogState = {
  /** O socket se diz aberto (o bot acha que está conectado). */
  online: boolean;
  /** Quando chegou o último evento de qualquer tipo (mensagem, recibo, presença, grupo...). */
  lastEventAt: number;
  /** Reaberturas seguidas sem nenhum evento entre elas. */
  silentReconnects: number;
  /** O WebSocket por baixo do socket continua aberto (`socket.ws.isOpen`). Ausente = não deu para ver. */
  socketOpen?: boolean;
};

export type WatchdogAction = 'ok' | 'reconnect' | 'repair';

/**
 * O que fazer agora. `ok` = nada; `reconnect` = reabrir a conexão; `repair` = avisar que é preciso ler o QR de novo.
 */
export function watchdogAction(state: WatchdogState, now: number, idleMs: number, maxSilentReconnects = 3): WatchdogAction {
  if (!state.online) return 'ok';
  // O socket diz "aberto" mas o WebSocket por baixo caiu: não vale esperar o tempo de silêncio.
  const deaf = state.socketOpen === false || now - state.lastEventAt >= idleMs;
  if (!deaf) return 'ok';
  return state.silentReconnects >= maxSilentReconnects ? 'repair' : 'reconnect';
}

/**
 * Minutos sem nenhum evento antes de desconfiar do socket. Um WhatsApp ativo sempre tem recibos, presença ou
 * mensagens; 15 minutos é curto o bastante para o bot voltar sozinho e longo o bastante para não reabrir à toa.
 */
export const IDLE_MINUTES = Math.max(5, Number(process.env.WATCHDOG_IDLE_MINUTES) || 15);

/** De quanto em quanto tempo o vigia olha (60 s: barato, e o aviso chega rápido). */
export const CHECK_MS = 60_000;
