/**
 * Vigia da conexão.
 *
 * O bot pode continuar "متصل" e parar de receber tudo: a sessão salva envelhece, o celular desvincula o
 * aparelho sem avisar, ou a rede cai e o socket não percebe. Sem vigia o bot fica mudo e ninguém sabe por quê
 * (foi o que aconteceu em 9/12/2026: processo vivo, "sessão registrada", e nenhuma mensagem chegando).
 *
 * A regra: se o socket se diz aberto e nenhum evento do WhatsApp chega há `idleMs`, reabre a conexão. Se depois
 * de `maxSilentReconnects` reaberturas ainda não chegou nada, o mais provável é a sessão ter deixado de valer:
 * aí só quem cuida do bot resolve, lendo um QR novo.
 */
export type WatchdogState = {
  /** O socket se diz aberto (o bot acha que está conectado). */
  online: boolean;
  /** Quando chegou o último evento de qualquer tipo (mensagem, recibo, presença, grupo...). */
  lastEventAt: number;
  /** Reaberturas seguidas sem nenhum evento entre elas. */
  silentReconnects: number;
};

export type WatchdogAction = 'ok' | 'reconnect' | 'repair';

/**
 * O que fazer agora. `ok` = nada; `reconnect` = reabrir a conexão; `repair` = avisar que é preciso ler o QR de novo.
 */
export function watchdogAction(state: WatchdogState, now: number, idleMs: number, maxSilentReconnects = 3): WatchdogAction {
  if (!state.online) return 'ok';
  if (now - state.lastEventAt < idleMs) return 'ok';
  return state.silentReconnects >= maxSilentReconnects ? 'repair' : 'reconnect';
}

/** Minutos sem nenhum evento antes de desconfiar do socket. Um WhatsApp ativo sempre tem recibos, presença ou mensagens. */
export const IDLE_MINUTES = Math.max(5, Number(process.env.WATCHDOG_IDLE_MINUTES) || 30);

/** De quanto em quanto tempo o vigia olha (60 s: barato, e o aviso chega rápido). */
export const CHECK_MS = 60_000;
