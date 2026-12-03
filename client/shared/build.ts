import type { Socket } from 'socket.io-client';

/**
 * Après un déploiement, le serveur redémarre et annonce une nouvelle version à la reconnexion :
 * on recharge la page pour ne jamais faire tourner l'ancien code (TV restée allumée, téléphone en veille…).
 */
export function watchBuild(socket: Socket) {
  let known: string | null = null;
  socket.on('build', (b: string) => {
    if (known && b !== known) location.reload();
    known = b;
  });
}
