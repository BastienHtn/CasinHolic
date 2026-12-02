// Pré-génère les vignettes des avatars « Dream Team » (lancé par `npm run build`).
import { warmDreamTeam } from '../server/dreamteam.ts';

console.log('Vignettes Dream Team :');
await warmDreamTeam(true);
