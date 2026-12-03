import express from 'express';
import { createServer } from 'node:http';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { resolve } from 'node:path';
import { Server, type Socket } from 'socket.io';
import { Room } from './room.ts';
import { dreamTeamImage, dreamTeamList, warmDreamTeam } from './dreamteam.ts';
import { pick } from './util.ts';

const argPort = process.argv.indexOf("--port");
const PORT = Number(argPort > 0 ? process.argv[argPort + 1] : process.env.PORT ?? 3001);
const app = express();
const http = createServer(app);
const io = new Server(http, { cors: { origin: '*' }, pingInterval: 10000, pingTimeout: 20000 });
const rooms = new Map<string, Room>();

// En production, le serveur sert aussi le front compilé (npm run build).
const dist = resolve(import.meta.dirname, '../dist');
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get('/play', (_req, res) => res.sendFile(resolve(dist, 'play/index.html')));
}
/**
 * Version du front servi (empreinte de dist/index.html, qui référence les fichiers hachés).
 * Envoyée à chaque connexion : un écran ouvert avant un déploiement se recharge tout seul en se reconnectant.
 */
const distIndex = resolve(dist, 'index.html');
const BUILD = existsSync(distIndex) ? createHash('md5').update(readFileSync(distIndex)).digest('hex').slice(0, 10) : 'dev';

// Musique d'ambiance de la TV : fichiers du dossier audio/, servis en streaming (requêtes partielles)
// et mis en cache par le navigateur. /api/music en donne la liste (ajouter un fichier suffit).
const audioDir = resolve(import.meta.dirname, '../audio');
const MUSIC_EXT = /\.(m4a|mp3|aac|ogg|opus|webm)$/i;
app.use('/audio', express.static(audioDir, { maxAge: '7d', index: false }));
app.get('/api/music', (_req, res) => {
  const files = existsSync(audioDir) ? readdirSync(audioDir).filter((f) => MUSIC_EXT.test(f)).sort() : [];
  // ?v= : un fichier remplacé (même nom) n'est jamais confondu avec l'ancien resté en cache
  res.set('Cache-Control', 'no-cache').json({ tracks: files.map((f) => `/audio/${encodeURIComponent(f)}?v=${Math.round(statSync(resolve(audioDir, f)).mtimeMs)}`) });
});

function lanIps() {
  return Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i!.address)
    .sort((a, b) => Number(b.startsWith('192.168.')) - Number(a.startsWith('192.168.')));
}
app.get('/avatar/:code/:id', (req, res) => {
  const ph = rooms.get(String(req.params.code).toUpperCase())?.photos.get(String(req.params.id));
  if (!ph) return res.status(404).end();
  res.set('Content-Type', 'image/jpeg').set('Cache-Control', 'public, max-age=86400').send(ph.buf);
});
// Avatars « Dream Team » : images du dossier avatars/dream-team/
// (recadrées sur leur médaillon rond et allégées, voir avatar-crop.ts et dreamteam.ts)
app.get('/avatars/dream-team/:file', async (req, res) => {
  const img = dreamTeamImage(String(req.params.file));
  if (!img) return res.status(404).end();
  try {
    // le navigateur garde l'image une journée, puis revalide via l'ETag (304 sans renvoyer l'image)
    res.set('Content-Type', 'image/jpeg').set('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800').send(await img);
  } catch {
    res.status(500).end();
  }
});
app.get('/api/avatars', (_req, res) => res.json({ dreamTeam: dreamTeamList() }));
app.get('/healthz', (_req, res) => res.json({ ok: true, rooms: rooms.size }));
app.get('/api/lan', (_req, res) => res.json({ ips: lanIps() }));

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
function newCode() {
  let code = '';
  do code = Array.from({ length: 4 }, () => pick([...LETTERS])).join('');
  while (rooms.has(code));
  return code;
}

io.on('connection', (socket: Socket) => {
  socket.emit('build', BUILD);
  let room: Room | null = null;
  let playerId: string | null = null;
  let isHost = false;

  socket.on('host:create', (_: unknown, cb: (r: any) => void) => {
    room = new Room(newCode(), io);
    rooms.set(room.code, room);
    room.hostSocketId = socket.id;
    isHost = true;
    cb?.({ code: room.code, hostToken: room.hostToken, ips: lanIps() });
    room.sync();
  });

  socket.on('host:resume', (d: { code: string; hostToken: string }, cb: (r: any) => void) => {
    const r = rooms.get(String(d?.code).toUpperCase());
    if (!r || r.hostToken !== d.hostToken) return cb?.({ ok: false });
    room = r;
    isHost = true;
    r.hostSocketId = socket.id;
    cb?.({ ok: true, code: r.code, hostToken: r.hostToken, ips: lanIps() });
    r.sync();
  });

  socket.on('host:action', (d: { type: string; data?: any }) => {
    if (room && isHost && typeof d?.type === 'string') room.hostAction(d.type, d.data ?? {});
  });

  socket.on('player:join', (d: { code: string; name?: string; avatar?: string; photo?: string; token?: string }, cb: (r: any) => void) => {
    const r = rooms.get(String(d?.code ?? '').toUpperCase().trim());
    if (!r) return cb?.({ ok: false, error: 'Salon introuvable. Vérifie le code sur la télé.' });
    let p = d.token ? r.players.find((x) => x.token === d.token) : undefined;
    if (p) {
      p.socketId = socket.id;
      p.connected = true;
    } else {
      if (!d.name?.trim()) return cb?.({ ok: false, error: 'Il te faut un pseudo !' });
      if (r.players.length >= 12) return cb?.({ ok: false, error: 'La table est pleine (12 joueurs max).' });
      if (r.players.some((x) => x.name.toLowerCase() === d.name!.trim().toLowerCase()))
        return cb?.({ ok: false, error: 'Ce pseudo est déjà pris.' });
      p = r.addPlayer(d.name, d.avatar ?? '', socket.id);
      if (d.photo) r.setPhoto(p, d.photo);
    }
    room = r;
    playerId = p.id;
    cb?.({ ok: true, token: p.token, id: p.id, code: r.code });
    r.sync();
  });

  socket.on('player:action', (d: { type: string; data?: any }) => {
    if (!room || !playerId || typeof d?.type !== 'string') return;
    const p = room.player(playerId);
    if (p) room.playerAction(p, d.type, d.data ?? {});
  });

  socket.on('disconnect', () => {
    if (!room) return;
    if (isHost && room.hostSocketId === socket.id) room.hostSocketId = null;
    const p = playerId ? room.player(playerId) : undefined;
    if (p && p.socketId === socket.id) {
      p.connected = false;
      p.socketId = null;
      room.game?.onDisconnect?.(p);
      // petit délai : un téléphone qui recharge sa page ne doit pas lancer le jeu sans lui
      const r = room;
      setTimeout(() => {
        r.checkReady();
        r.sync();
      }, 6000);
    }
    room.sync();
  });
});

// Ménage : on supprime les salons inactifs depuis 6 h.
setInterval(() => {
  for (const [code, r] of rooms) {
    if (Date.now() - r.lastActivity > 6 * 3600_000) {
      r.destroy();
      rooms.delete(code);
    }
  }
}, 600_000);

http.listen(PORT, () => {
  console.log(`🎰 Casinholic – serveur sur http://localhost:${PORT}`);
  console.log(`   IP locales : ${lanIps().join(', ') || 'aucune'}`);
  // vignettes Dream Team prêtes avant que les joueurs ouvrent la sélection d'avatar
  setTimeout(() => void warmDreamTeam(), 500);
});
