import {
  comparerLecteurs,
  correspondRecherche,
  normaliserTexte,
  rechercherLecteurs,
  trierLecteurs,
} from '../src/lib/lecteurs.ts';
/**
 * Vérification de la logique métier pure (aucune dépendance, aucun serveur).
 *
 * Exécution :  npm run verif
 * (Node exécute directement le TypeScript via le « type stripping » natif.)
 *
 * Ce script importe le VRAI code de l'application — pas une copie — afin que
 * toute régression dans src/lib/* fasse échouer la vérification.
 */
import {
  aujourdhuiBenin,
  dateISO,
  dernierSamedi,
  estAvantPremierSamediActif,
  estGelee,
  fmtDate,
  lundiDeSemaine,
  numeroSemaine,
  premierSamediActifISO,
  samediEstArrive,
  samedisArrives,
  samedisDuMois,
  samedisSemaine,
  semaineLabel,
} from '../src/lib/dates.ts';
import {
  anneeCourante,
  montantParametre,
  bornesAnneeAdhesion,
  bornesAnneeNaissance,
  validerAnneesLecteur,
} from '../src/lib/validation.ts';
import { estErreurDroits, traduireErreur } from '../src/lib/errors.ts';
import {
  absencesEffectives,
  appliquerFiltreRecap,
  calculerRecaps,
  filtrerRecaps,
  indicateursRecap,
  trierRecaps,
} from '../src/lib/recap.ts';
import {
  ANNEES_CATHECHETIQUES,
  ROLE_LABELS,
  ROLE_LABELS_ADMIN,
  correspondAnneeCathechetique,
  estCaissier,
  estCO,
  estCOParoissial,
  libelleAnneeCathechetique,
  peutDeplacerEntreFraternites,
  peutGererMembresFraternite,
  peutSaisirCotisations,
  type Lecteur,
  type Role,
} from '../src/lib/types.ts';
import {
  candidatFraterniteAnimateur,
  compterAnimateurs,
  filtrerParFraternite,
  filtrerPourTotaux,
  idFraterniteAnimateur,
  libelleVueGlobale,
  mentionAnimateurs,
  vueAnimateurs,
} from '../src/lib/fraternites.ts';
import { creerPlanificateur } from '../src/lib/planificateur.ts';
import { toutesLesLignes } from '../src/lib/pagination.ts';

let reussites = 0;
const echecs: string[] = [];

function verif(nom: string, condition: boolean, detail = '') {
  if (condition) {
    reussites++;
    console.log(`  ✓ ${nom}`);
  } else {
    echecs.push(nom + (detail ? ` — ${detail}` : ''));
    console.log(`  ✗ ${nom}${detail ? ` — ${detail}` : ''}`);
  }
}

// Tri commun écrans/PDF et recherche d'inscription (accents, homonymes).
{
  const noms = [
    { nom: 'Zinsou', prenom: 'Anne', matricule: 'LEC100' },
    { nom: 'Éhouman', prenom: 'Zoé', matricule: 'LEC101' },
    { nom: 'dossou', prenom: 'Marc', matricule: 'LEC202' },
    { nom: 'DOSSOU', prenom: 'Alice', matricule: 'LEC201' },
    { nom: 'Dossou', prenom: 'Alice', matricule: 'LEC103' },
  ];
  const avant = JSON.stringify(noms);
  verif('tri alphabétique : nom, prénom, puis matricule',
    trierLecteurs(noms).map(l => l.matricule).join(',') === 'LEC103,LEC201,LEC202,LEC101,LEC100');
  verif('tri sans mutation du tableau source', JSON.stringify(noms) === avant);
  verif('tri français indépendant de la casse et des accents',
    comparerLecteurs({ nom: 'éhouman', prenom: 'zoe', matricule: 'LEC101' }, noms[1]) === 0);
  verif('recherche par nom sans casse', rechercherLecteurs(noms, 'DOSsou').length === 3);
  verif('recherche sans accent et par prénom', rechercherLecteurs(noms, 'ehouman zoe')[0]?.matricule === 'LEC101');
  verif('recherche par matricule partiel', rechercherLecteurs(noms, 'lec20').length === 2);
  verif('homonymes distingués par matricule', rechercherLecteurs(noms, 'alice').map(l => l.matricule).join(',') === 'LEC103,LEC201');
  verif('recherche vide : tous les lecteurs par nom', rechercherLecteurs(noms, '  ')[0]?.matricule === 'LEC103');
  verif('recherche sans résultat', rechercherLecteurs(noms, 'inexistant').length === 0);
}

// ============================================================================
// Recherche unifiée : même règle dans TOUS les écrans (nom, prénom, matricule).
// Avant, chaque page comparait `toLowerCase().includes()` : « Éhouman » ne se
// retrouvait pas en tapant « ehouman », alors que la recherche des listes de
// lecteurs le faisait déjà. Un seul comportement désormais.
// ============================================================================
{
  console.log('\n▶ Recherche unifiée (accents, casse, mots multiples)');
  verif('normaliserTexte retire accents et casse',
    normaliserTexte('  ÉHOUMAN  Zoé ') === 'ehouman zoe');
  verif('normaliserTexte garde les chiffres du matricule',
    normaliserTexte('LEC101') === 'lec101');
  verif('sans accent on trouve le nom accentué',
    correspondRecherche(['Éhouman', 'Zoé', 'LEC101'], 'ehouman'));
  verif('avec accent on trouve aussi',
    correspondRecherche(['Éhouman', 'Zoé', 'LEC101'], 'ÉHOU'));
  verif('mots multiples dans n’importe quel ordre',
    correspondRecherche(['Éhouman', 'Zoé', 'LEC101'], 'zoe ehouman'));
  verif('le matricule reste cherchable',
    correspondRecherche(['Éhouman', 'Zoé', 'LEC101'], 'lec10'));
  verif('recherche vide : tout correspond',
    correspondRecherche(['Dossou', 'Marc', 'LEC202'], '   '));
  verif('aucun champ renseigné : seule la recherche vide correspond',
    !correspondRecherche([null, undefined, ''], 'dossou'));
  verif('un mot absent disqualifie la ligne',
    !correspondRecherche(['Dossou', 'Marc', 'LEC202'], 'dossou alice'));
  verif('la recherche de liste suit la même règle',
    rechercherLecteurs(
      [{ nom: 'Éhouman', prenom: 'Zoé', matricule: 'LEC101' }],
      'EHOU'
    ).length === 1);
}


function eq(nom: string, obtenu: unknown, attendu: unknown) {
  verif(nom, obtenu === attendu, `obtenu ${JSON.stringify(obtenu)}, attendu ${JSON.stringify(attendu)}`);
}

// ============================================================================
console.log('\n── Dates : samedis réels et gel ─────────────────────────────────────');
// ============================================================================
const samSept2026 = samedisDuMois(2026, 8); // septembre 2026
eq('septembre 2026 compte 4 samedis', samSept2026.length, 4);
eq(
  'premier samedi de septembre 2026 = 05/09',
  samSept2026.map(dateISO).join(','),
  '2026-09-05,2026-09-12,2026-09-19,2026-09-26'
);
eq('août 2026 compte 5 samedis', samedisDuMois(2026, 7).length, 5);
eq('février 2026 compte 4 samedis', samedisDuMois(2026, 1).length, 4);

const lundi = lundiDeSemaine(new Date(2026, 8, 16)); // mercredi 16/09/2026
eq('lundi de la semaine du 16/09/2026 = 14/09', dateISO(lundi), '2026-09-14');
eq(
  'samedi de cette même semaine = 19/09',
  samedisSemaine(new Date(2026, 8, 16)).map(dateISO).join(','),
  '2026-09-19'
);
eq(
  'semaine du dimanche 20/09 contient encore le 19/09',
  samedisSemaine(new Date(2026, 8, 20)).map(dateISO).join(','),
  '2026-09-19'
);
eq(
  'libellé de semaine : date de début explicite, pas de numéro ISO',
  semaineLabel(new Date(2026, 8, 16)),
  'Semaine du 14/09 au 20/09/2026'
);
verif(
  'libellé de semaine : aucun numéro de semaine dans le texte',
  !/\d/.test(semaineLabel(new Date(2026, 8, 16)).replace(/[\d/]+/g, ''))
);
eq(
  'numéros de semaines consécutifs',
  numeroSemaine(new Date(2026, 8, 21)) - numeroSemaine(new Date(2026, 8, 14)),
  1
);

const dernier = dernierSamedi();
eq('dernierSamedi() tombe bien un samedi', dernier.getDay(), 6);
verif('dernierSamedi() est aujourd’hui ou avant', dernier.getTime() <= Date.now());
verif(
  'le samedi précédent est gelé',
  estGelee(new Date(dernier.getTime() - 7 * 86400000))
);
verif('le dernier samedi lui-même n’est pas gelé', !estGelee(new Date(dernier.getTime() + 12 * 3600000)));
verif(
  'le samedi suivant n’est pas gelé',
  !estGelee(new Date(dernier.getTime() + 7 * 86400000))
);

verif('le dernier samedi est arrivé', samediEstArrive(dernierSamedi()));
verif(
  'le samedi précédent est arrivé',
  samediEstArrive(new Date(dernier.getTime() - 7 * 86400000))
);
verif(
  'le samedi suivant n’est pas arrivé',
  !samediEstArrive(new Date(dernier.getTime() + 7 * 86400000))
);
verif(
  'une date ISO passée est arrivée',
  samediEstArrive('2020-01-04')
);
verif(
  'une date ISO future n’est pas arrivée',
  !samediEstArrive('2099-01-03')
);
eq(
  'samedisArrives() ne garde que les samedis passés ou du jour',
  samedisArrives([
    dateISO(new Date(dernier.getTime() - 7 * 86400000)),
    dateISO(dernier),
    dateISO(new Date(dernier.getTime() + 7 * 86400000)),
  ]).length,
  2
);
eq('samedisArrives() sur une liste vide', samedisArrives([]).length, 0);

// Premier samedi actif (date d'entrée en vigueur)
eq('inscrit un samedi (05/09/2026) -> premier samedi = 05/09/2026', premierSamediActifISO('2026-09-05T10:00:00Z'), '2026-09-05');
eq('inscrit un dimanche (06/09/2026) -> premier samedi = 12/09/2026', premierSamediActifISO('2026-09-06T10:00:00Z'), '2026-09-12');
eq('inscrit un vendredi (11/09/2026) -> premier samedi = 12/09/2026', premierSamediActifISO('2026-09-11T23:00:00Z'), '2026-09-12');
verif('05/09/2026 est avant le premier samedi d un lecteur inscrit le 06/09/2026', estAvantPremierSamediActif('2026-09-05', '2026-09-06T10:00:00Z'));
verif('12/09/2026 n est pas avant le premier samedi d un lecteur inscrit le 06/09/2026', !estAvantPremierSamediActif('2026-09-12', '2026-09-06T10:00:00Z'));
// Cas « inscrit un samedi » : ce même samedi est le premier samedi actif —
// la cellule est interactive ce jour-là, les samedis précédents restent néant.
eq('inscrit un samedi (19/09/2026) -> premier samedi = 19/09/2026', premierSamediActifISO('2026-09-19T10:00:00Z'), '2026-09-19');
verif('12/09/2026 est avant le premier samedi d un lecteur inscrit le samedi 19/09/2026', estAvantPremierSamediActif('2026-09-12', '2026-09-19T10:00:00Z'));
verif('19/09/2026 (le jour de l inscription) n est PAS avant : cellule interactive', !estAvantPremierSamediActif('2026-09-19', '2026-09-19T10:00:00Z'));
verif('26/09/2026 (samedi suivant) n est pas avant le premier samedi actif', !estAvantPremierSamediActif('2026-09-26', '2026-09-19T10:00:00Z'));
// created_at absent (ligne historique sans date) : aucune date n est « avant ».
verif('created_at manquant -> aucun samedi n est exclu', !estAvantPremierSamediActif('2026-09-05', undefined) && !estAvantPremierSamediActif('2026-09-05', null));

// ============================================================================
console.log('\n── fmtDate : pas de décalage de jour selon le fuseau du navigateur ───');
// ============================================================================
// `new Date('2026-10-03')` vaut minuit UTC : à l'ouest de UTC, l'ancienne
// version affichait 02/10. Une date « AAAA-MM-JJ » est désormais reconstituée
// en minuit LOCAL : le rendu est identique quel que soit le fuseau du
// navigateur (vérifié avec TZ=America/New_York et TZ=Pacific/Kiritimati).
eq('date AAAA-MM-JJ affichée telle quelle', fmtDate('2026-10-03'), '03/10/2026');
eq('date AAAA-MM-JJ en début de mois', fmtDate('2026-01-01'), '01/01/2026');
eq('fmtDate(null) = —', fmtDate(null), '—');
eq('fmtDate(undefined) = —', fmtDate(undefined), '—');
eq('fmtDate invalide = —', fmtDate('bidon'), '—');
verif('un objet Date local est accepté', fmtDate(new Date(2026, 9, 3)) === '03/10/2026');

// ============================================================================
console.log('\n── Validation : années de naissance et d’adhésion ───────────────────');
// ============================================================================
const annee = anneeCourante();
eq('année courante (fuseau Bénin, pas celui du navigateur)', annee, aujourdhuiBenin().getFullYear());
eq('borne haute de l’année d’adhésion = année courante', bornesAnneeAdhesion().max, annee);
eq('borne haute de la date de naissance = 31/12 de l’année courante', bornesAnneeNaissance().max, `${annee}-12-31`);

let r = validerAnneesLecteur('', String(annee + 1));
verif('année d’adhésion future refusée', !r.ok);
verif('message explicite (sans jargon)', /année en cours \(\d{4}\)/.test(r.message ?? ''), r.message ?? '');

r = validerAnneesLecteur(`${annee + 1}-05-01`, '');
verif('date de naissance future refusée', !r.ok);

r = validerAnneesLecteur(`${annee + 1}-05-01`, '');
verif('message de naissance future explicite', /ne peut pas d\u00e9passer/.test(r.message ?? ''), r.message ?? '');

r = validerAnneesLecteur('2015-03-04', '2024');
verif('saisie cohérente acceptée', r.ok, r.message ?? '');

r = validerAnneesLecteur('2015-03-04', '2010');
verif('adhésion antérieure à la naissance refusée', !r.ok);
verif('message d’incohérence explicite', /précéder/.test(r.message ?? ''), r.message ?? '');

r = validerAnneesLecteur('date-invalide', '');
verif('date invalide refusée', !r.ok);

r = validerAnneesLecteur('', '');
verif('champs vides acceptés (facultatifs)', r.ok);

r = validerAnneesLecteur('', '1850');
verif('année trop ancienne refusée', !r.ok);

// ============================================================================
console.log('\n── Traduction des erreurs (aucun code technique affiché) ────────────');
// ============================================================================
// traduireErreur() journalise volontairement l'erreur technique dans la console
// (pour le développeur) : on la masque le temps de la vérification.
const consoleError = console.error;
console.error = () => {};

const casErreur: [string, unknown, string | undefined, RegExp][] = [
  [
    'RLS sur les cotisations',
    { code: '42501', message: 'new row violates row-level security policy for table "cotisations"' },
    'enregistrer cette cotisation',
    /^Vous n'êtes pas autorisé à enregistrer cette cotisation\.$/,
  ],
  [
    'RLS sans action précisée',
    { code: '42501', message: 'permission denied for table presences' },
    undefined,
    /^Vous n'êtes pas autorisé à effectuer cette action\.$/,
  ],
  [
    'fonction métier : droits insuffisants',
    { code: 'P0001', message: 'Droits insuffisants pour changer de grade' },
    'changer le grade',
    /^Vous n'êtes pas autorisé à changer le grade\.$/,
  ],
  [
    'doublon de matricule',
    { code: '23505', message: 'duplicate key value violates unique constraint', details: 'Key (matricule)=(LEC101) already exists.' },
    'créer ce lecteur',
    /matricule est déjà attribué/i,
  ],
  [
    'double saisie du même samedi',
    { code: '23505', message: 'duplicate key', details: 'Key (lecteur_id, date_samedi)=(...) already exists.' },
    undefined,
    /déjà été enregistrée pour ce samedi/i,
  ],
  [
    'montant invalide',
    { code: '23514', message: 'check constraint violated', details: 'Key (montant_check)' },
    undefined,
    /montant doit être un nombre supérieur à zéro/i,
  ],
  [
    'tranche supérieure au restant',
    { code: 'P0001', message: 'Total payé (7000) supérieur au montant de participation (5000)' },
    undefined,
    /dépasse le montant de participation/i,
  ],
  [
    'identifiants incorrects',
    new Error('Invalid login credentials'),
    'vous connecter',
    /^Identifiant ou mot de passe incorrect\.$/,
  ],
  [
    'coupure réseau',
    new TypeError('Failed to fetch'),
    undefined,
    /Impossible de joindre le serveur/i,
  ],
  [
    'erreur inconnue',
    { code: '99999', message: 'something weird happened' },
    'enregistrer',
    /Impossible de enregistrer|n'a pas abouti/,
  ],
  [
    'erreur vide',
    null,
    undefined,
    /n'a pas abouti/,
  ],
];

for (const [nom, err, action, attendu] of casErreur) {
  const msg = traduireErreur(err, action);
  verif(nom, attendu.test(msg), msg);
  verif(
    `… ${nom} : aucun code technique affiché`,
    !/42501|23505|23514|P0001|99999|violates|constraint|row-level|undefined|null/.test(msg),
    msg
  );
}

verif('estErreurDroits reconnaît un rejet RLS', estErreurDroits({ code: '42501' }));
verif('estErreurDroits ignore une erreur réseau', !estErreurDroits(new Error('Failed to fetch')));

console.error = consoleError;

// ============================================================================
console.log('\n── Suivis : récapitulatif des présences ─────────────────────────────');
// ============================================================================
function lecteur(id: string, matricule: string, nom: string, prenom: string, fr: string | null): Lecteur {
  return {
    id,
    matricule,
    nom,
    prenom,
    date_naissance: null,
    grade_id: 1,
    annee_adhesion: 2024,
    fraternite_id: fr,
    adresse: null,
    contact_parent: null,
    archived: false,
    archived_at: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  };
}

const samedis = ['2026-09-05', '2026-09-12', '2026-09-19', '2026-09-26'];
const lect = [
  lecteur('a', 'LEC100', 'Adjovi', 'Marie', 'fr1'),
  lecteur('b', 'LEC101', 'Bossou', 'Paul', 'fr1'),
  lecteur('c', 'LEC102', 'Cossi', 'Jean', 'fr2'),
];
const pres = [
  // Marie : présente aux 4 séances
  ...samedis.map((d) => ({ lecteur_id: 'a', date_samedi: d, statut: 'present' as const })),
  // Paul : 3 présences, 1 absence
  { lecteur_id: 'b', date_samedi: samedis[0], statut: 'present' as const },
  { lecteur_id: 'b', date_samedi: samedis[1], statut: 'present' as const },
  { lecteur_id: 'b', date_samedi: samedis[2], statut: 'absent' as const },
  { lecteur_id: 'b', date_samedi: samedis[3], statut: 'present' as const },
  // Jean : 1 seule séance pointée
  { lecteur_id: 'c', date_samedi: samedis[0], statut: 'present' as const },
];

const recaps = calculerRecaps(lect, pres, samedis);
eq('3 récapitulatifs calculés', recaps.length, 3);
eq('Marie : 4 présences', recaps[0].present, 4);
eq('Marie : 0 absence', recaps[0].absent, 0);
eq('Marie : taux 100 %', recaps[0].taux, 100);
eq('Paul : 3 présences', recaps[1].present, 3);
eq('Paul : 1 absence', recaps[1].absent, 1);
eq('Paul : taux 75 %', recaps[1].taux, 75);
eq('Jean : 3 séances non pointées', recaps[2].nonSaisi, 3);
eq('Jean : taux 25 %', recaps[2].taux, 25);

// Règle « à preuve du contraire » : un samedi arrivé non pointé compte comme
// une absence. Jean (1 séance pointée sur 4) a donc 3 absences effectives.
eq('absences effectives de Marie', absencesEffectives(recaps[0]), 0);
eq('absences effectives de Paul', absencesEffectives(recaps[1]), 1);
eq('absences effectives de Jean (1 absent pointé + 3 non pointés = 0 + 3)', absencesEffectives(recaps[2]), 3);
eq('filtre « absents » → 2 lecteurs (Paul + Jean)', appliquerFiltreRecap(recaps, 'absents').length, 2);
eq('filtre « présents tout le long » → 1 lecteur (Marie)', appliquerFiltreRecap(recaps, 'parfaits').length, 1);
eq('filtre « saisie incomplète » → 1 lecteur (Jean)', appliquerFiltreRecap(recaps, 'incomplets').length, 1);
eq('filtre « tous » → 3 lecteurs', appliquerFiltreRecap(recaps, 'tous').length, 3);

eq(
  'recherche par matricule',
  filtrerRecaps(recaps, { recherche: 'lec102' }).map((r) => r.lecteur.nom).join(','),
  'Cossi'
);
eq(
  'recherche par prénom',
  filtrerRecaps(recaps, { recherche: 'PAUL' }).length,
  1
);
eq(
  'filtre par fraternité',
  filtrerRecaps(recaps, { fraterniteId: 'fr1' }).length,
  2
);
eq(
  'cumul fraternité + filtre « absents »',
  filtrerRecaps(recaps, { fraterniteId: 'fr1', filtre: 'absents' }).length,
  1
);
eq(
  'filtre « absents » sur fr2 → Jean (non pointé)',
  filtrerRecaps(recaps, { fraterniteId: 'fr2', filtre: 'absents' }).length,
  1
);

// Suivis doit décrire EXACTEMENT la même population que Présences : les
// animateurs sortent de la vue globale et reviennent via leur fraternité.
// Ici fr2 joue le rôle de la fraternité des animateurs (Jean en est membre).
eq(
  'Suivis — vue globale : les animateurs sont exclus',
  filtrerRecaps(recaps, { animateurFraterniteId: 'fr2' }).length,
  2
);
eq(
  'Suivis — vue globale : aucun animateur ne subsiste',
  filtrerRecaps(recaps, { animateurFraterniteId: 'fr2' })
    .filter((r) => r.lecteur.fraternite_id === 'fr2').length,
  0
);
eq(
  'Suivis — filtre Animateur : eux seuls apparaissent',
  filtrerRecaps(recaps, { fraterniteId: 'fr2', animateurFraterniteId: 'fr2' }).length,
  1
);
eq(
  'Suivis — une fraternité ordinaire reste intacte',
  filtrerRecaps(recaps, { fraterniteId: 'fr1', animateurFraterniteId: 'fr2' }).length,
  2
);
eq(
  'Suivis — sans désignation, la vue globale reste exhaustive',
  filtrerRecaps(recaps, { animateurFraterniteId: null }).length,
  3
);
eq(
  'Suivis — l’exclusion se cumule avec le filtre d’assiduité',
  filtrerRecaps(recaps, { filtre: 'absents', animateurFraterniteId: 'fr2' }).length,
  1
);
eq(
  'Suivis — l’exclusion se cumule avec la recherche',
  filtrerRecaps(recaps, { recherche: 'Jean', animateurFraterniteId: 'fr2' }).length,
  0
);

// Indicateurs partagés par l'écran Suivis et le pied du bilan PDF : une seule
// fonction, donc aucun écart possible entre les deux affichages.
{
  const ind = indicateursRecap(recaps, samedis.length);
  eq('indicateurs — effectif', ind.effectif, 3);
  eq('indicateurs — assidus (Marie seule)', ind.assidus, 1);
  eq('indicateurs — ont été absents (Paul + Jean)', ind.absents, 2);
  eq('indicateurs — taux moyen (100+75+25)/3', ind.tauxMoyen, 67);
  eq('indicateurs — présents en moyenne (4+3+1)/4', ind.moyennePresents, 2);

  const vide = indicateursRecap([], 4);
  eq('indicateurs — effectif nul', vide.effectif, 0);
  eq('indicateurs — aucun taux sans lecteur (pas de NaN)', vide.tauxMoyen, 0);
  eq('indicateurs — aucune moyenne sans lecteur', vide.moyennePresents, 0);

  const sansSeance = indicateursRecap(recaps, 0);
  eq('indicateurs — aucune séance : moyenne nulle (pas de division par zéro)', sansSeance.moyennePresents, 0);
  eq('indicateurs — aucune séance : le taux reste calculé', sansSeance.tauxMoyen, 67);

  // Le périmètre comptable (animateurs inclus) ne donne PAS le même résultat
  // que la liste affichée : c'est précisément pourquoi le PDF doit recevoir
  // les deux jeux séparément.
  const affiche = filtrerRecaps(recaps, { animateurFraterniteId: 'fr2' });
  eq('indicateurs — la liste affichée exclut bien un animateur', affiche.length, 2);
  eq(
    'indicateurs — écran et PDF divergeraient sans jeu séparé',
    indicateursRecap(affiche, samedis.length).tauxMoyen !== ind.tauxMoyen,
    true
  );
}
eq(
  'aucun lecteur sans absence effective n’apparaît dans « absents »',
  appliquerFiltreRecap(recaps, 'absents').some((r) => absencesEffectives(r) === 0),
  false
);

eq(
  'tri par absences effectives croissantes',
  trierRecaps(recaps, 'absences', true).map((r) => r.lecteur.matricule).join(','),
  'LEC100,LEC101,LEC102'
);
eq(
  'tri par absences effectives décroissantes',
  trierRecaps(recaps, 'absences', false).map((r) => r.lecteur.matricule)[0],
  'LEC102'
);
eq(
  'tri par matricule',
  trierRecaps(recaps, 'matricule', true).map((r) => r.lecteur.matricule).join(','),
  'LEC100,LEC101,LEC102'
);

// Samedi unique (vue hebdomadaire ou samedi précis)
const recapUn = calculerRecaps(lect, pres, ['2026-09-19']);
eq('samedi unique : 1 séance comptée', recapUn[0].total, 1);
eq('samedi unique : Marie présente', recapUn[0].present, 1);
eq('samedi unique : Paul absent', recapUn[1].absent, 1);
eq('samedi unique : Jean non pointé', recapUn[2].nonSaisi, 1);
eq('samedi unique : aucun assidu sauf Marie', appliquerFiltreRecap(recapUn, 'parfaits').length, 1);
eq('samedi unique : 2 absences effectives (Paul absent + Jean non pointé)', appliquerFiltreRecap(recapUn, 'absents').length, 2);

// Période vide (aucun samedi) : aucun plantage, taux à 0
const recapVide = calculerRecaps(lect, pres, []);
eq('période vide : taux 0', recapVide[0].taux, 0);
eq('période vide : aucun assidu', appliquerFiltreRecap(recapVide, 'parfaits').length, 0);

// Nouveau lecteur inscrit après le 1er samedi de la période (inscrit le 08/09/2026)
const lectNouveau = [
  { ...lecteur('d', 'LEC103', 'Dossou', 'Eric', 'fr1'), created_at: '2026-09-08T10:00:00Z' }
];
const recapNouveau = calculerRecaps(lectNouveau, [], samedis);
eq('nouveau lecteur inscrit le 08/09 : 3 samedis comptés au lieu de 4', recapNouveau[0].total, 3);
eq('nouveau lecteur inscrit le 08/09 : 3 non pointés (05/09 ignoré)', recapNouveau[0].nonSaisi, 3);


// ============================================================================
console.log('\n── Fuseau : « aujourd\'hui » est la date au Bénin (Africa/Lagos) ────');
// ============================================================================
// Samedi 12/09/2026 à 23 h 30 au Bénin = 22 h 30 UTC. Un navigateur réglé sur
// Los Angeles (UTC-7) afficherait encore le samedi 15 h 30 : même résultat
// attendu, car on ne dépend pas du fuseau du navigateur.
{
  const instant = new Date('2026-09-12T22:30:00Z'); // samedi 23:30 Bénin
  eq('12/09 23:30 Bénin → aujourd\'hui = 12/09', dateISO(aujourdhuiBenin(instant)), '2026-09-12');
  eq('12/09 23:30 Bénin → dernier samedi = 12/09 (encore ouvert)', dateISO(dernierSamedi(instant)), '2026-09-12');
  const minuit = new Date('2026-09-12T23:00:00Z'); // dimanche 00:00 Bénin
  eq('dimanche 00:00 Bénin → aujourd\'hui = 13/09', dateISO(aujourdhuiBenin(minuit)), '2026-09-13');
  eq('dimanche 00:00 Bénin → dernier samedi = 12/09 (gelé à partir de là)', dateISO(dernierSamedi(minuit)), '2026-09-12');
  const vendrediTard = new Date('2026-09-18T23:30:00Z'); // samedi 00:30 Bénin
  eq('samedi 00:30 Bénin (vendredi 23:30 UTC) → dernier samedi = 19/09', dateISO(dernierSamedi(vendrediTard)), '2026-09-19');
  const mercredi = new Date('2026-09-16T10:00:00Z');
  eq('mercredi 16/09 → dernier samedi = 12/09', dateISO(dernierSamedi(mercredi)), '2026-09-12');
}

// ============================================================================
console.log('\n── Pagination : PostgREST tronque à 1 000 lignes ────────────────────');
// ============================================================================
{
  // Source de 2 350 lignes servie par pages de 1 000 (comme PostgREST).
  const source = Array.from({ length: 2350 }, (_, i) => ({ id: i + 1 }));
  const appels: [number, number][] = [];
  const r = await toutesLesLignes<{ id: number }>(async (de, a) => {
    appels.push([de, a]);
    return { data: source.slice(de, a + 1), error: null };
  });
  eq('2 350 lignes récupérées intégralement', r.data.length, 2350);
  eq('3 appels (1000 + 1000 + 350)', appels.length, 3);
  eq('dernière ligne = 2350', r.data.at(-1)?.id, 2350);
  eq('pas d\'erreur', r.error, null);

  // Exactement 1 000 lignes : un appel supplémentaire vide confirme la fin.
  const mille = Array.from({ length: 1000 }, (_, i) => ({ id: i }));
  const r2 = await toutesLesLignes<{ id: number }>(async (de, a) => ({ data: mille.slice(de, a + 1), error: null }));
  eq('exactement 1 000 lignes : toutes récupérées', r2.data.length, 1000);

  // Erreur à la 2ᵉ page : remontée, avec ce qui a été lu.
  const r3 = await toutesLesLignes<{ id: number }>(async (de) =>
    de === 0 ? { data: source.slice(0, 1000), error: null } : { data: null, error: { message: 'réseau' } }
  );
  eq('erreur en cours de route remontée', r3.error?.message, 'réseau');
  eq('les lignes déjà lues sont conservées', r3.data.length, 1000);

  // Source vide.
  const r4 = await toutesLesLignes<{ id: number }>(async () => ({ data: [], error: null }));
  eq('source vide → 0 ligne', r4.data.length, 0);
}

// ============================================================================
console.log('\n── Temps réel : regroupement et non-superposition des rechargements ──');
// ============================================================================
// Horloge factice : les minuteurs se déclenchent quand on avance le temps.
{
  type Minuteur = { id: number; a: number; fn: () => void };
  let horloge = 0;
  let prochainId = 1;
  let minuteurs: Minuteur[] = [];
  const setTimer = (fn: () => void, ms: number) => {
    const m = { id: prochainId++, a: horloge + ms, fn };
    minuteurs.push(m);
    return m.id;
  };
  const clearTimer = (id: unknown) => {
    minuteurs = minuteurs.filter((m) => m.id !== id);
  };
  const avancer = async (ms: number) => {
    const cible = horloge + ms;
    for (;;) {
      const prets = minuteurs.filter((m) => m.a <= cible).sort((x, y) => x.a - y.a);
      if (prets.length === 0) break;
      const m = prets[0];
      horloge = m.a;
      minuteurs = minuteurs.filter((x) => x.id !== m.id);
      m.fn();
      await Promise.resolve();
    }
    horloge = cible;
    await Promise.resolve();
  };
  const tick = async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };

  // --- 1. Une rafale de 10 événements = 1 seul rechargement.
  let appels = 0;
  let plan = creerPlanificateur(async () => { appels++; }, { delai: 400, setTimer, clearTimer });
  for (let i = 0; i < 10; i++) {
    plan.signaler();
    await avancer(50); // 10 événements espacés de 50 ms (< 400 ms)
  }
  eq('rafale : aucun rechargement avant la fin du délai', appels, 0);
  await avancer(400);
  await tick();
  eq('rafale de 10 événements → 1 seul rechargement', appels, 1);

  // --- 2. Deux rafales séparées = 2 rechargements.
  plan.signaler();
  await avancer(450);
  await tick();
  eq('seconde rafale → second rechargement', appels, 2);

  // --- 3. Un événement pendant un rechargement lent : un seul rechargement
  //        supplémentaire, exécuté après la fin du premier (pas en parallèle).
  let enCours = 0;
  let maxParallele = 0;
  let termines = 0;
  let liberer: (() => void) | null = null;
  plan = creerPlanificateur(
    () =>
      new Promise<void>((resolve) => {
        enCours++;
        maxParallele = Math.max(maxParallele, enCours);
        liberer = () => {
          enCours--;
          termines++;
          resolve();
        };
      }),
    { delai: 400, setTimer, clearTimer }
  );
  plan.signaler();
  await avancer(400);
  await tick();
  eq('rechargement lent démarré', enCours, 1);
  // 3 nouveaux événements arrivent pendant qu'il tourne
  plan.signaler(); plan.signaler(); plan.signaler();
  await avancer(400);
  await tick();
  eq('pas de second rechargement en parallèle', maxParallele, 1);
  const lib1 = liberer as unknown as () => void; liberer = null;
  lib1();
  await tick();
  eq('à la fin du premier, exactement un rechargement de rattrapage démarre', enCours, 1);
  const lib2 = liberer as unknown as () => void; liberer = null;
  lib2();
  await tick();
  eq('deux rechargements au total, jamais simultanés', termines, 2);
  eq('aucun rechargement supplémentaire en attente', enCours, 0);

  // --- 4. immediat() pendant un rechargement : même garantie.
  plan.immediat();
  await tick();
  plan.immediat();
  await tick();
  eq('immediat() pendant un rechargement ne double pas', maxParallele, 1);
  (liberer as unknown as () => void)();
  await tick();
  (liberer as unknown as () => void)();
  await tick();
  eq('immediat() doublé → rattrapage unique', termines, 4);

  // --- 5. arreter() : plus rien après le démontage.
  appels = 0;
  plan = creerPlanificateur(async () => { appels++; }, { delai: 400, setTimer, clearTimer });
  plan.signaler();
  plan.arreter();
  await avancer(1000);
  await tick();
  plan.signaler();
  plan.immediat();
  await avancer(1000);
  await tick();
  eq('après arreter(), aucun rechargement', appels, 0);
  eq('après arreter(), aucun minuteur résiduel', minuteurs.length, 0);

  // --- 6. Une erreur de rechargement ne casse pas le planificateur.
  let n = 0;
  const erreurs: unknown[] = [];
  plan = creerPlanificateur(
    async () => { n++; if (n === 1) throw new Error('réseau'); },
    { delai: 100, setTimer, clearTimer, onErreur: (e) => erreurs.push(e) }
  );
  plan.signaler();
  await avancer(100); await tick();
  plan.signaler();
  await avancer(100); await tick();
  eq('une erreur est remontée à onErreur', erreurs.length, 1);
  eq('le rechargement suivant a bien lieu malgré l\'erreur précédente', n, 2);
}

// ============================================================================
// Gestion des membres d'une fraternité.
//
// L'interface doit refléter EXACTEMENT ce que la base autorise :
//  - `changer_fraternite` (20260914150600) est ouverte à tout compte connecté ;
//  - sauf pour « Animateur », réservée au seul `co_paroissial`
//    (20261003220000 : `current_role() is distinct from 'co_paroissial'`).
// ============================================================================
{
  console.log('\n▶ Membres de fraternité — droits par rôle');
  const tousRoles: Role[] = ['admin', 'co', 'co_paroissial', 'caissier', 'responsable'];

  // --- Fraternité ordinaire : ouverte à tous les rôles connectés.
  for (const role of tousRoles) {
    verif(
      `${role} peut gérer les membres d'une fraternité ordinaire`,
      peutGererMembresFraternite(role, null)
    );
  }
  verif(
    'un compte sans rôle ne gère aucun membre',
    !peutGererMembresFraternite(null, null) &&
      !peutGererMembresFraternite(undefined, null)
  );

  // --- Fraternité système « Animateur » : CO paroissial uniquement.
  verif(
    'co_paroissial peut gérer les membres d’Animateur',
    peutGererMembresFraternite('co_paroissial', 'animateur')
  );
  for (const role of tousRoles.filter((r) => r !== 'co_paroissial')) {
    verif(
      `${role} ne peut PAS gérer les membres d’Animateur`,
      !peutGererMembresFraternite(role, 'animateur')
    );
  }

  // --- `co` et `co_paroissial` restent des alias presque partout : la
  //     distinction n’existe que sur la fraternité système (Animateur) et,
  //     côté CO, sur la saisie des cotisations (voir bloc ci-dessous).
  verif(
    'co et co_paroissial restent des alias pour estCO()',
    estCO('co') && estCO('co_paroissial')
  );
  verif(
    'estCOParoissial() ne reconnaît que co_paroissial',
    estCOParoissial('co_paroissial') && !estCOParoissial('co') && !estCOParoissial('admin')
  );

  // --- Déplacement : les DEUX extrémités comptent (entrer ET sortir).
  verif(
    'co_paroissial peut déplacer un lecteur d’Animateur vers une ordinaire',
    peutDeplacerEntreFraternites('co_paroissial', 'animateur', null)
  );
  verif(
    'co_paroissial peut déplacer un lecteur vers Animateur',
    peutDeplacerEntreFraternites('co_paroissial', null, 'animateur')
  );
  verif(
    'le CO (non paroissial) ne peut pas SORTIR un lecteur d’Animateur',
    !peutDeplacerEntreFraternites('co', 'animateur', null)
  );
  verif(
    'l’Admin ne peut pas sortir un lecteur d’Animateur (règle base)',
    !peutDeplacerEntreFraternites('admin', 'animateur', null)
  );
  verif(
    'le CO déplace librement entre deux fraternités ordinaires',
    peutDeplacerEntreFraternites('co', null, null)
  );
}

// ============================================================================
// Saisie des cotisations : Caissier + CO paroissial (migration 20261008120000).
//
// L'interface doit refléter EXACTEMENT la base : `peut_saisir_cotisations()`
// renvoie vrai pour `caissier` et `co_paroissial` — et eux seuls. Le Caissier
// conserve son droit ; `co` (diocésain), `admin` et `responsable` ne saisissent
// pas (matrice du cahier des charges).
// ============================================================================
{
  console.log('\n▶ Saisie des cotisations — droits par rôle');
  verif('caissier saisit les cotisations', peutSaisirCotisations('caissier'));
  verif(
    'co_paroissial saisit les cotisations (même droit que le caissier)',
    peutSaisirCotisations('co_paroissial')
  );
  for (const role of ['admin', 'co', 'responsable'] as Role[]) {
    verif(`${role} ne saisit pas les cotisations`, !peutSaisirCotisations(role));
  }
  verif(
    'un compte sans rôle ne saisit pas les cotisations',
    !peutSaisirCotisations(null) && !peutSaisirCotisations(undefined)
  );
  verif(
    'estCaissier reste strict (co_paroissial n’est pas caissier)',
    !estCaissier('co_paroissial') && estCaissier('caissier')
  );
}

// ============================================================================
// Vues Présences / Cotisations : les animateurs sont hors de la vue globale.
// ============================================================================
{
  console.log('\n▶ Vue globale — exclusion des animateurs');
  const frats = [
    { id: 'f-anim', system_key: 'animateur' as const },
    { id: 'f-jean', system_key: null },
    { id: 'f-luc', system_key: null },
  ];
  const animateurId = idFraterniteAnimateur(frats);
  verif('la fraternité Animateur est identifiée par son marqueur', animateurId === 'f-anim');

  const peuple = [
    { nom: 'A', fraternite_id: 'f-anim' },
    { nom: 'B', fraternite_id: 'f-anim' },
    { nom: 'C', fraternite_id: 'f-jean' },
    { nom: 'D', fraternite_id: 'f-luc' },
    { nom: 'E', fraternite_id: null },
  ];

  const global = filtrerParFraternite(peuple, '', animateurId);
  verif('vue globale : les animateurs sont exclus', global.every((l) => l.fraternite_id !== 'f-anim'));
  verif('vue globale : tous les autres sont conservés', global.length === 3);
  verif(
    'vue globale : un lecteur sans fraternité reste visible',
    global.some((l) => l.nom === 'E')
  );

  const vueAnim = filtrerParFraternite(peuple, 'f-anim', animateurId);
  verif('filtre Animateur : seuls les animateurs apparaissent', vueAnim.length === 2);
  verif(
    'filtre Animateur : ce sont bien les bons',
    vueAnim.map((l) => l.nom).join('') === 'AB'
  );

  const vueJean = filtrerParFraternite(peuple, 'f-jean', animateurId);
  verif('filtre ordinaire : inchangé', vueJean.length === 1 && vueJean[0].nom === 'C');

  // Aucune fraternité désignée : la vue globale redevient exhaustive.
  const sansMarqueur = idFraterniteAnimateur([
    { id: 'f-jean', system_key: null },
    { id: 'f-anim', system_key: null },
  ]);
  verif('sans désignation, aucun identifiant animateur', sansMarqueur === null);
  verif(
    'sans désignation, la vue globale montre tout le monde',
    filtrerParFraternite(peuple, '', sansMarqueur).length === 5
  );

  verif('le filtre ne modifie jamais le tableau source', peuple.length === 5);

  verif('vueAnimateurs() détecte la vue dédiée', vueAnimateurs('f-anim', animateurId));
  verif('vueAnimateurs() est faux en vue globale', !vueAnimateurs('', animateurId));
  verif('vueAnimateurs() est faux sur une autre fraternité', !vueAnimateurs('f-jean', animateurId));
  verif('vueAnimateurs() est faux sans désignation', !vueAnimateurs('', null));

  verif(
    'le libellé global annonce l’exclusion quand elle a lieu',
    libelleVueGlobale(animateurId).includes('sauf les animateurs')
  );
  verif(
    'le libellé global reste neutre sans désignation',
    libelleVueGlobale(null) === 'Vue globale — toutes les fraternités'
  );

  // ----------------------------------------------------------------------
  // Règle structurante : ce qu'on AFFICHE se filtre, ce qu'on COMPTE non.
  // Le retrait des animateurs de la vue globale est un confort de lecture ;
  // amputer les totaux ferait diverger l'écran et la caisse.
  // ----------------------------------------------------------------------
  const comptes = filtrerPourTotaux(peuple, '');
  verif('périmètre comptable global : personne n’est retiré', comptes.length === 5);
  verif(
    'périmètre comptable global : les animateurs en font partie',
    comptes.filter((l) => l.fraternite_id === 'f-anim').length === 2
  );
  verif(
    'affiché (3) et compté (5) diffèrent bien en vue globale',
    filtrerParFraternite(peuple, '', animateurId).length === 3 && comptes.length === 5
  );
  verif(
    'sur une fraternité choisie, affiché et compté coïncident',
    filtrerPourTotaux(peuple, 'f-jean').length ===
      filtrerParFraternite(peuple, 'f-jean', animateurId).length
  );
  verif(
    'sur la fraternité des animateurs aussi',
    filtrerPourTotaux(peuple, 'f-anim').length === 2 &&
      filtrerParFraternite(peuple, 'f-anim', animateurId).length === 2
  );
  verif('le périmètre comptable ne modifie pas la source', peuple.length === 5);

  verif('compterAnimateurs compte la part animateurs', compterAnimateurs(comptes, animateurId) === 2);
  verif('compterAnimateurs vaut 0 sans désignation', compterAnimateurs(comptes, null) === 0);
  verif(
    'compterAnimateurs vaut 0 sur une fraternité ordinaire',
    compterAnimateurs(filtrerPourTotaux(peuple, 'f-jean'), animateurId) === 0
  );

  verif('la mention explicite le périmètre du total', mentionAnimateurs(2) === 'animateurs inclus (2)');
  verif('aucune mention quand il n’y a pas d’animateur', mentionAnimateurs(0) === undefined);
  verif('aucune mention sur un compte négatif', mentionAnimateurs(-1) === undefined);
}

// ============================================================================
// candidatFraterniteAnimateur : détection d'une fraternité « …animateur… »
// créée à la main et jamais désignée — le bug reproduit en production avec
// la « Fraternité animateur » (11 membres facturés au tarif normal).
// ============================================================================
{
  console.log('\n▶ Détection de la fraternité Animateur non désignée');

  const lecteursDe = (id: string, n: number) =>
    Array.from({ length: n }, (_, i) => ({ fraternite_id: id, nom: `L${i}` }));

  // Cas réel : aucune fraternité marquée, une seule ressemble à « animateur »
  // et a des membres.
  const frats1 = [
    { id: 'f-system', nom: 'Animateur', system_key: 'animateur' as const },
    { id: 'f-maison', nom: 'Fraternité animateur', system_key: null },
    { id: 'f-jean', nom: 'Saint Jean', system_key: null },
  ];
  const lecteurs1 = lecteursDe('f-maison', 11).concat(lecteursDe('f-jean', 3));
  const candidat1 = candidatFraterniteAnimateur(frats1, lecteurs1);
  verif(
    'fraternité « maison » avec membres détectée alors que la fraternité système est vide',
    candidat1?.id === 'f-maison'
  );

  // La fraternité marquée a déjà des membres : configuration saine, rien à suggérer.
  const frats2 = [{ id: 'f-maison', nom: 'Fraternité animateur', system_key: 'animateur' as const }];
  verif(
    'aucune suggestion quand la fraternité marquée a déjà des membres',
    candidatFraterniteAnimateur(frats2, lecteursDe('f-maison', 11)) === null
  );

  // Aucun nom ne ressemble à « animateur » : rien à suggérer.
  verif(
    'aucune suggestion sans nom évocateur',
    candidatFraterniteAnimateur(
      [{ id: 'f-jean', nom: 'Saint Jean', system_key: null }],
      lecteursDe('f-jean', 5)
    ) === null
  );

  // Un nom évocateur mais sans membre ne doit jamais être suggéré.
  verif(
    'aucune suggestion sur une fraternité vide',
    candidatFraterniteAnimateur(
      [{ id: 'f-vide', nom: 'Animateurs', system_key: null }],
      []
    ) === null
  );

  // Deux candidats plausibles : on ne choisit jamais au hasard.
  const frats3 = [
    { id: 'f-a', nom: 'Fraternité animateur', system_key: null },
    { id: 'f-b', nom: 'Animateurs du secteur', system_key: null },
  ];
  const lecteurs3 = lecteursDe('f-a', 4).concat(lecteursDe('f-b', 2));
  verif(
    'ambiguïté entre deux candidats : aucune suggestion',
    candidatFraterniteAnimateur(frats3, lecteurs3) === null
  );
}

// ============================================================================
// Libellés de rôle : l'écran d'attribution doit distinguer co de co_paroissial,
// sinon l'Admin voit deux entrées identiques et ne peut pas choisir.
// ============================================================================
{
  console.log('\n▶ Libellés des rôles');
  const libellesAdmin = Object.values(ROLE_LABELS_ADMIN);
  verif(
    'aucun libellé en double dans l’écran d’administration',
    new Set(libellesAdmin).size === libellesAdmin.length,
    libellesAdmin.join(' | ')
  );
  verif(
    'co et co_paroissial y sont distinguables',
    ROLE_LABELS_ADMIN.co !== ROLE_LABELS_ADMIN.co_paroissial
  );
  verif(
    'les 5 rôles sont proposés à l’attribution',
    Object.keys(ROLE_LABELS_ADMIN).length === 5
  );
  verif(
    'l’affichage courant garde le libellé commun (même fonction vue de la communauté)',
    ROLE_LABELS.co === ROLE_LABELS.co_paroissial
  );
  verif(
    'les deux tables couvrent exactement les mêmes rôles',
    Object.keys(ROLE_LABELS).sort().join(',') ===
      Object.keys(ROLE_LABELS_ADMIN).sort().join(',')
  );
}

// ============================================================================
// Tarifs : `Number(v) || defaut` était faux sur 0 et sur NaN.
// ============================================================================
{
  console.log('\n▶ Lecture des tarifs (app_settings)');
  verif('un tarif normal est conservé', montantParametre(50, 50) === 50);
  verif('un tarif modifié est conservé', montantParametre(75, 50) === 75);
  verif('un tarif à 0 est conservé (samedi offert)', montantParametre(0, 50) === 0);
  verif('un paramètre absent retombe sur le défaut', montantParametre(undefined, 50) === 50);
  verif('un paramètre null retombe sur le défaut', montantParametre(null, 100) === 100);
  verif('une valeur non numérique retombe sur le défaut', montantParametre(Number('abc'), 100) === 100);
  verif('Infinity retombe sur le défaut', montantParametre(Infinity, 50) === 50);
  verif(
    'le tarif Animateur par défaut est bien 100 F par samedi',
    montantParametre(undefined, 100) === 100
  );
}

// ============================================================================
// Année Catéchétique : liste fermée en chiffres, « Aucun » = null.
// ============================================================================
{
  console.log('\n▶ Année Catéchétique');
  verif(
    '5 années en chiffres, de 1ère à 5ème Année',
    ANNEES_CATHECHETIQUES.length === 5 &&
      ANNEES_CATHECHETIQUES[0] === '1ère Année' &&
      ANNEES_CATHECHETIQUES[4] === '5ème Année'
  );
  verif('null s’affiche « Aucun »', libelleAnneeCathechetique(null) === 'Aucun');
  verif(
    'undefined s’affiche « Aucun »',
    libelleAnneeCathechetique(undefined) === 'Aucun'
  );
  verif(
    'une année stockée s’affiche telle quelle',
    libelleAnneeCathechetique('5ème Année') === '5ème Année'
  );
  verif(
    'sans filtre, tout le monde correspond',
    correspondAnneeCathechetique(null, '') && correspondAnneeCathechetique('2ème Année', '')
  );
  verif(
    'filtre « Aucun » ne retient que les null',
    correspondAnneeCathechetique(null, 'Aucun') &&
      correspondAnneeCathechetique(undefined, 'Aucun') &&
      !correspondAnneeCathechetique('1ère Année', 'Aucun')
  );
  verif(
    'filtre par année : égalité stricte',
    correspondAnneeCathechetique('5ème Année', '5ème Année') &&
      !correspondAnneeCathechetique('4ème Année', '5ème Année') &&
      !correspondAnneeCathechetique(null, '5ème Année')
  );
}

// ============================================================================
console.log(`\n${'─'.repeat(66)}`);
if (echecs.length === 0) {
  console.log(`✅ ${reussites} vérifications réussies, 0 échec.`);
} else {
  console.log(`❌ ${echecs.length} échec(s) sur ${reussites + echecs.length} vérifications :`);
  echecs.forEach((e) => console.log(`   • ${e}`));
  process.exit(1);
}
