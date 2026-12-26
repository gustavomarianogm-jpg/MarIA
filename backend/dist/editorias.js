"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizeTag = exports.EDITORIAS = void 0;
/**
 * Lista única de editorias, usada no cadastro de jornalistas, na classificação
 * das pautas pela IA e no matchmaking. O match é por nome igual: se a IA usasse
 * termos livres ("fintech", "varejo"), quase nenhuma pauta encontraria jornalista.
 */
exports.EDITORIAS = [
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
];
/** Compara sem depender de maiúsculas, acentos ou espaços sobrando. */
const normalizeTag = (tag) => tag
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
exports.normalizeTag = normalizeTag;
