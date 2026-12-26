// Entrada da API na Netlify. Importa de src/, e não de dist/: com o código já compilado,
// a Netlify deixa as bibliotecas fora do pacote, e a API só quebra depois de publicada.
import handler from '../../src/netlify';

export default handler;

export const config = { path: '/trpc/*' };
