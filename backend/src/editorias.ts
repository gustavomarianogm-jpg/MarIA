/**
 * Lista única de editorias, usada no cadastro de jornalistas, na classificação
 * das pautas pela IA e no matchmaking. O match é por nome igual: se a IA usasse
 * termos livres ("fintech", "varejo"), quase nenhuma pauta encontraria jornalista.
 */
export const EDITORIAS = [
  'Tecnologia',
  'Negócios',
  'Startup',
  'Saúde',
  'Educação',
  'Agronegócio',
  'Política',
  'Cultura',
  'Esporte',
  'Sustentabilidade',
  'Economia',
  'Entretenimento',
  'Ciência',
  'Imobiliário',
  'Gastronomia',
] as const;

/** Compara sem depender de maiúsculas, acentos ou espaços sobrando. */
export const normalizeTag = (tag: string) =>
  tag
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
