import { comparerLecteurs, trierLecteurs } from '../lib/lecteurs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  dateISO,
  estAvantPremierSamediActif,
  fmtDate,
  fmtMoney,
  moisLabel,
  samediEstArrive,
  samedisArrives,
  samedisDuMois,
} from '../lib/dates';
import {
  libelleAnneeCathechetique,
  type Appreciation,
  type Cotisation,
  type Evenement,
  type EvenementPaiement,
  type Fraternite,
  type Grade,
  type Lecteur,
  type LecteurGrade,
  type Presence,
} from '../lib/types';
import { absencesEffectives, indicateursRecap, type Recap } from '../lib/recap';
import { LOGO_CDLJ_BASE64, SAINTE_FAMILLE_BASE64 } from './headerAssets';

const BLEU_CDLJ: [number, number, number] = [26, 86, 219];
const JAUNE_OFFICIEL: [number, number, number] = [255, 217, 102]; // #ffd966 tiré de Document 1.pdf

const LIGNES_OFFICIELLES = [
  'ARCHIDIOCESE DE COTONOU',
  '----------------',
  'ŒUVRE PONTIFICALE DE L’ENFANCE MISSIONNAIRE',
  '----------------',
  'COMMUNAUTE DIOCESAINE DES LECTEURS JUNIORS',
  '----------------',
  'VICARIAT FORAIN BON PASTEUR',
  '----------------',
  'PAROISSE SAINTE FAMILLE D’AKOGBATO',
  '----------------',
  'Tel : 01 69 71 42 42/  01 55 17 46 11/ 01 52 70 61 59',
];

/**
 * En-tête officiel CDLJ, commun à tous les documents de la plateforme
 * (reproduction fidèle du document officiel de référence : Document 1.pdf).
 *
 * S'adapte dynamiquement :
 * - À l'orientation de la page (portrait 210mm ou paysage 297mm)
 * - Aux terminaux (téléphone portable / iOS / Android / ordinateur)
 *   en embarquant les logos en base64 (aucun appel réseau nécessaire).
 */
/**
 * En-tête officiel. `utilisateur` est encore accepté par les appelants mais
 * n'est plus imprimé : la mention « Exporté par … » a été retirée de l'en-tête
 * à la demande de la CDLJ (le nom de la personne n'a pas à figurer sur un
 * document diffusé). Seule la date d'export est conservée, en pied de page.
 */
function entete(
  doc: jsPDF,
  titre: string,
  sousTitre: string,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  utilisateur?: string
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const isLandscape = pageWidth > 250;

  // Dimensions et positions adaptatives des deux logos officiels
  const logoW = isLandscape ? 28 : 25;
  const logoH = logoW * (260 / 260); // Ratio 1:1 pour le logo CDLJ
  const logoX = isLandscape ? 14 : 10;
  const logoY = isLandscape ? 6 : 7;

  const stfaW = isLandscape ? 20 : 18;
  const stfaH = stfaW * (350 / 257); // Ratio 1.36 pour l'image Sainte Famille
  const stfaX = pageWidth - (isLandscape ? 14 : 10) - stfaW;
  const stfaY = isLandscape ? 5 : 6;

  // 1. Logos officiels (gauche : CDLJ, droite : Sainte Famille)
  try {
    doc.addImage(LOGO_CDLJ_BASE64, 'JPEG', logoX, logoY, logoW, logoH);
    doc.addImage(SAINTE_FAMILLE_BASE64, 'JPEG', stfaX, stfaY, stfaW, stfaH);
  } catch (err) {
    console.warn('Affichage des logos dans le PDF :', err);
  }

  // 2. Textes officiels centrés (typographie Times Bold comme Document 1.pdf)
  const cx = pageWidth / 2;
  doc.setTextColor(0, 0, 0);
  doc.setFont('times', 'bold');
  const fontSize = isLandscape ? 7.8 : 7.2;
  doc.setFontSize(fontSize);

  const startY = isLandscape ? 8 : 8;
  const lineSpacing = isLandscape ? 3.0 : 2.9;

  for (let i = 0; i < LIGNES_OFFICIELLES.length; i++) {
    doc.text(LIGNES_OFFICIELLES[i], cx, startY + i * lineSpacing, {
      align: 'center',
    });
  }

  // 3. Bandeau doré officiel (#ffd966, épaisseur 1.3 mm)
  const goldY = startY + (LIGNES_OFFICIELLES.length - 1) * lineSpacing + 4;
  doc.setFillColor(JAUNE_OFFICIEL[0], JAUNE_OFFICIEL[1], JAUNE_OFFICIEL[2]);
  doc.rect(0, goldY, pageWidth, 1.3, 'F');

  // 4. Titre du document spécifique (en majuscules, gras, souligné)
  let cursorY = goldY + 6;
  doc.setFont('times', 'bold');
  doc.setFontSize(isLandscape ? 12 : 11.5);
  doc.setTextColor(15, 23, 42); // slate-900
  const titreUpper = titre.toUpperCase();
  doc.text(titreUpper, cx, cursorY, { align: 'center' });

  // Soulignement sous le titre
  const titleWidth = doc.getTextWidth(titreUpper);
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.4);
  doc.line(cx - titleWidth / 2, cursorY + 1.2, cx + titleWidth / 2, cursorY + 1.2);

  // 5. Métadonnées : uniquement la période et les filtres appliqués.
  //    La mention d'export (« Exporté le … ») vit désormais en pied de page,
  //    sans le nom de la personne qui exporte.
  cursorY += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105); // slate-600

  if (sousTitre) {
    const maxW = pageWidth - 24;
    // Si le sous-titre est trop large pour la zone imprimable, le répartir.
    if (doc.getTextWidth(sousTitre) > maxW) {
      doc.text(sousTitre, cx, cursorY, { align: 'center', maxWidth: maxW });
      cursorY += 3.5 * Math.ceil(doc.getTextWidth(sousTitre) / maxW);
    } else {
      doc.text(sousTitre, cx, cursorY, { align: 'center' });
    }
  }

  // Retourne la position Y où le tableau ou corps du document commence
  return cursorY + 4;
}

/**
 * Pied de page officiel sur toutes les pages du document.
 * S'adapte dynamiquement à la largeur et hauteur de la page (portrait / paysage).
 */
function piedPage(doc: jsPDF) {
  const n = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  // Date de génération figée une seule fois pour tout le document : deux
  // appels successifs à `new Date()` pourraient différer d'une seconde et
  // afficher deux dates incohérentes entre les pages.
  const dateExport = fmtDate(new Date());
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184); // slate-400
    doc.text(
      `Exporté le ${dateExport}`,
      pageWidth / 2,
      pageHeight - 9,
      { align: 'center' }
    );
    doc.text(
      `Lecteurs Juniors à Akogbato — Paroisse Sainte Famille — Document officiel — Page ${i}/${n}`,
      pageWidth / 2,
      pageHeight - 6,
      { align: 'center' }
    );
  }
}

/**
 * Sauvegarde le document PDF de manière fiable quel que soit le terminal
 * (ordinateur de bureau, téléphone mobile Android, iPhone/iPad iOS).
 */
/**
 * Point d'interception pour les vérifications automatiques (`npm run verif:pdf`) :
 * quand il est défini, le document n'est pas téléchargé mais remis au script
 * de test. Jamais défini dans l'application.
 */
export let intercepteurPdf: ((doc: jsPDF, nomFichier: string) => void) | null = null;
export function definirIntercepteurPdf(fn: typeof intercepteurPdf) {
  intercepteurPdf = fn;
}

function sauvegarderPdf(doc: jsPDF, nomFichier: string) {
  if (intercepteurPdf) {
    intercepteurPdf(doc, nomFichier);
    return;
  }
  try {
    doc.save(nomFichier);
  } catch (err) {
    console.warn('doc.save() a échoué, utilisation du fallback Blob :', err);
    try {
      const blob = doc.output('blob');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = nomFichier;
      a.target = '_blank';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 1000);
    } catch (e2) {
      console.error('Échec critique de la sauvegarde PDF :', e2);
    }
  }
}

/**
 * Tous les documents officiels sont produits au format A4 **portrait**
 * (exigence CDLJ : un seul format, imprimable et archivable partout).
 * Les tableaux larges (fiches mensuelles, liste des lecteurs) sont
 * dimensionnés colonne par colonne pour tenir dans 182 mm utiles.
 */
/**
 * Document A4 portrait avec des métadonnées en français.
 *
 * jsPDF renseigne par défaut « Creator: jsPDF » et « Producer: jsPDF » : sur un
 * document officiel de la CDLJ, cela affichait le nom d'une bibliothèque
 * technique dans les propriétés du fichier (et dans l'aperçu avant impression
 * de certains lecteurs PDF). Les métadonnées sont donc posées à la création,
 * une seule fois, pour les sept exports.
 */
function nouveauDocument(): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.setProperties({
    title: 'Document officiel — CDLJ Paroisse Sainte Famille d’Akogbato',
    subject: 'Œuvre Pontificale de l’Enfance Missionnaire — Communauté Diocésaine des Lecteurs Juniors',
    author: 'Communauté Diocésaine des Lecteurs Juniors — Paroisse Sainte Famille d’Akogbato',
    creator: 'CDLJ Akogbato — application de gestion des lecteurs',
    keywords: 'CDLJ, lecteurs juniors, Akogbato, Cotonou, Sainte Famille',
  });
  return doc;
}

/**
 * Largeurs de colonnes des fiches mensuelles (présences / cotisations),
 * calculées pour remplir exactement la largeur utile d'une page portrait
 * (210 mm − 2 × 14 mm de marge = 182 mm), quel que soit le nombre de
 * samedis (1 en vue hebdomadaire, 4 ou 5 en vue mensuelle).
 *
 * `colonnesTotaux` vaut 2 en vue mensuelle (« Présents » et « Absents ») et
 * 0 en vue hebdomadaire : sur un seul samedi, un compteur ne vaudrait que
 * 0 ou 1 et n'apprend rien. Les deux colonnes disparaissent, et l'espace
 * libéré revient au nom et au prénom.
 */
function colonnesFicheMensuelle(
  doc: jsPDF,
  nbSamedis: number,
  largeurTotal: number,
  colonnesTotaux = 2
) {
  const utile = doc.internal.pageSize.getWidth() - 2 * 14;
  const matricule = 17;
  const totaux = colonnesTotaux * largeurTotal;
  const samedi = nbSamedis >= 5 ? 12 : 13;
  const reste = utile - matricule - totaux - nbSamedis * samedi;
  const nom = Math.floor(reste * 0.55 * 10) / 10;
  const prenom = Math.floor((reste - nom) * 10) / 10;
  const styles: Record<number, { cellWidth?: number; halign?: 'left' | 'center' | 'right' }> = {
    0: { cellWidth: matricule },
    1: { cellWidth: nom },
    2: { cellWidth: prenom },
  };
  for (let i = 0; i < nbSamedis; i++) styles[3 + i] = { cellWidth: samedi, halign: 'center' };
  for (let i = 0; i < colonnesTotaux; i++) {
    styles[3 + nbSamedis + i] = { cellWidth: largeurTotal, halign: 'center' };
  }
  return styles;
}

function table(doc: jsPDF, opts: Parameters<typeof autoTable>[1]) {
  autoTable(doc, {
    theme: 'grid',
    // Marges explicites (14 mm), alignées sur les textes libres posés à x = 14.
    margin: { left: 14, right: 14 },
    styles: { fontSize: 8, cellPadding: 1.5 },
    headStyles: { fillColor: BLEU_CDLJ, fontSize: 8 },
    ...opts,
  });
}

/**
 * Nom de fichier des exports PDF — format unique et descriptif :
 *
 *   lecteur_akogbato_<nature>_<contenu>_<AAAAJJJJ_HHMMSS>.pdf
 *
 *  - « lecteur_akogbato » : préfixe commun à TOUS les documents, reconnaissable
 *    immédiatement (aucun autre sigle) ;
 *  - nature : le type de document (presences, cotisations, caisse,
 *    bilan_evenement, fiche_lecteur, liste_lecteurs, suivis) ;
 *  - contenu : la portée du document (période, fraternité, matricule,
 *    nom de l'événement…) — on sait ce qu'il contient sans l'ouvrir ;
 *  - horodatage à la seconde du téléchargement : chaque PDF généré a un nom
 *    unique, même pour le même document à deux moments différents.
 *
 * Le nom est minuscule, sans espaces ni accents : sans ambiguïté sur tous
 * les systèmes de fichiers et tous les terminaux (Android / iOS / PC).
 */
function nomExportPdf(nature: string, ...contenu: (string | null | undefined)[]): string {
  const nettoyer = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/_{2,}/g, '_')
      .replace(/^_+|_+$/g, '');
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  const horodatage =
    `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}` +
    `_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  const parties = [nature, ...contenu.filter((c) => c && String(c).trim()), horodatage]
    .map((c) => nettoyer(String(c)))
    .filter(Boolean)
    .join('_');
  return `lecteur_akogbato_${parties}.pdf`;
}

// ------------------------------------------------------------------
// 1. Fiche mensuelle des cotisations
// ------------------------------------------------------------------
export function exportCotisations(args: {
  annee: number;
  mois: number;
  fraternite: string | null;
  lecteurs: Lecteur[];
  cotisations: Cotisation[];
  montantCot: number;
  montantAnimateur?: number;
  animateurFraterniteId?: string | null;
  auteur: string;
  /**
   * Vrai lorsque la vue globale exclut les animateurs. Le sous-titre doit le
   * dire : un document officiel dont le périmètre est tu est trompeur.
   */
  horsAnimateurs?: boolean;

  /** Samedis à exporter (ISO). Par défaut : tous les samedis du mois. */
  samedis?: string[];
  /** Libellé de période (vue hebdomadaire, samedi précis…). */
  periode?: string;
}) {
  const { annee, mois, fraternite, lecteurs, cotisations, montantCot, auteur } = args;
  const doc = nouveauDocument();
  const samedisIso = args.samedis ?? samedisDuMois(annee, mois).map(dateISO);
  const map = new Map(cotisations.map((c) => [`${c.lecteur_id}|${c.date_samedi}`, c]));

  const y = entete(
    doc,
    'Fiche des cotisations',
    `${args.periode ?? moisLabel(annee, mois)}${fraternite ? ` — ${fraternite}` : args.horsAnimateurs ? ' — Vue globale (hors animateurs)' : ' — Vue globale'}`,
    auteur
  );

  const head = [
    ['Matricule', 'Nom', 'Prénom', ...samedisIso.map((s) => s.slice(5).split('-').reverse().join('/')), 'Total payé', 'Total dû'],
  ];
  const body = trierLecteurs(lecteurs).map((l) => {
    let paye = 0;
    let du = 0;
    const cells = samedisIso.map((s) => {
      // Samedi antérieur à l'entrée en vigueur du lecteur : Néant.
      if (estAvantPremierSamediActif(s, l.created_at)) return 'Néant';
      const c = map.get(`${l.id}|${s}`);
      if (c?.paye) {
        paye += c.montant;
        return `${c.montant} F`;
      }
      // Un samedi qui n'est pas encore arrivé ne génère pas de dette.
      if (!samediEstArrive(s)) return '—';
      du += 1;
      return 'Dû';
    });
    const tarif = l.fraternite_id === args.animateurFraterniteId
      ? (args.montantAnimateur ?? montantCot)
      : montantCot;
    return [l.matricule, l.nom.toUpperCase(), l.prenom, ...cells, fmtMoney(paye), fmtMoney(du * tarif)];
  });

  table(doc, {
    startY: y,
    head,
    body,
    styles: { fontSize: 7.5, cellPadding: 1.3 },
    headStyles: { fillColor: BLEU_CDLJ, fontSize: 7.5, halign: 'center' },
    columnStyles: colonnesFicheMensuelle(doc, samedisIso.length, 18),
    didParseCell: (data) => {
      if (data.section !== 'body') return;
      const idx = data.column.index;
      if (idx < 3 || idx >= 3 + samedisIso.length) return;
      if (String(data.cell.raw ?? '') === 'Néant') {
        data.cell.styles.textColor = [148, 163, 184]; // slate-400 gris
        data.cell.styles.fontStyle = 'italic';
        data.cell.styles.fillColor = [248, 250, 252]; // slate-50
      } else if (String(data.cell.raw ?? '') === 'Dû') {
        data.cell.styles.textColor = [185, 28, 28]; // rouge
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });
  piedPage(doc);
  sauvegarderPdf(
    doc,
    nomExportPdf('cotisations', args.periode ?? moisLabel(annee, mois), fraternite)
  );
}

// ------------------------------------------------------------------
// 2. Fiche mensuelle des présences
// ------------------------------------------------------------------
export function exportPresences(args: {
  annee: number;
  mois: number;
  fraternite: string | null;
  lecteurs: Lecteur[];
  presences: Presence[];
  auteur: string;
  /**
   * Vrai lorsque la vue globale exclut les animateurs. Le sous-titre doit le
   * dire : un document officiel dont le périmètre est tu est trompeur.
   */
  horsAnimateurs?: boolean;

  /** Samedis à exporter (ISO). Par défaut : tous les samedis du mois. */
  samedis?: string[];
  /** Libellé de période (vue hebdomadaire, samedi précis…). */
  periode?: string;
  /**
   * Vrai pour n'imprimer QUE la période sous le titre (aucune mention de
   * fraternité, de « Vue globale » ou de « hors animateurs »). Demande
   * explicite de la CDLJ pour la fiche des présences.
   */
  periodeSeule?: boolean;
}) {
  const { annee, mois, fraternite, lecteurs, presences, auteur } = args;
  const doc = nouveauDocument();
  const samedisIso = args.samedis ?? samedisDuMois(annee, mois).map(dateISO);
  const map = new Map(presences.map((p) => [`${p.lecteur_id}|${p.date_samedi}`, p]));

  const periode = args.periode ?? moisLabel(annee, mois);
  const sousTitre = args.periodeSeule
    ? periode
    : `${periode}${fraternite ? ` — ${fraternite}` : args.horsAnimateurs ? ' — Vue globale (hors animateurs)' : ' — Vue globale'}`;

  const y = entete(doc, 'Fiche des présences', sousTitre, auteur);

  /**
   * Vue hebdomadaire (un seul samedi) : les colonnes de totaux « Présents » et
   * « Absents » sont retirées. Sur une seule date, elles ne peuvent valoir que
   * 0 ou 1 — aucune information utile, alors qu'elles ont tout leur sens sur
   * un mois (3 à 5 samedis). Demande explicite de la CDLJ.
   */
  const vueHebdomadaire = samedisIso.length === 1;

  const head = [
    [
      'Matricule',
      'Nom',
      'Prénom',
      ...samedisIso.map((s) => s.slice(5).split('-').reverse().join('/')),
      ...(vueHebdomadaire ? [] : ['Présents', 'Absents']),
    ],
  ];
  const body = trierLecteurs(lecteurs).map((l) => {
    let pres = 0;
    let abs = 0;
    const cells = samedisIso.map((s) => {
      // Samedi antérieur à l'entrée en vigueur du lecteur : Néant.
      if (estAvantPremierSamediActif(s, l.created_at)) return 'Néant';
      const p = map.get(`${l.id}|${s}`);
      // Lisible sans légende : « Pres » présent, « Abs » absent.
      // À preuve du contraire : un samedi arrivé non pointé compte comme absent.
      if (p?.statut === 'present') {
        pres++;
        return 'Pres';
      }
      if (p?.statut === 'absent' || samediEstArrive(s)) {
        abs++;
        return 'Abs';
      }
      // Samedi à venir : ni présent ni absent.
      return '—';
    });
    return [
      l.matricule,
      l.nom.toUpperCase(),
      l.prenom,
      ...cells,
      // Aucun total en vue hebdomadaire : la fiche montre le samedi, point.
      ...(vueHebdomadaire ? [] : [String(pres), String(abs)]),
    ];
  });

  table(doc, {
    startY: y,
    head,
    body,
    styles: { fontSize: 7.5, cellPadding: 1.3 },
    headStyles: { fillColor: BLEU_CDLJ, fontSize: 7.5, halign: 'center' },
    columnStyles: colonnesFicheMensuelle(doc, samedisIso.length, 15, vueHebdomadaire ? 0 : 2),
    didParseCell: (data) => {
      if (data.section !== 'body') return;
      const idx = data.column.index;
      if (idx < 3 || idx >= 3 + samedisIso.length) return;
      const v = String(data.cell.raw ?? '');
      if (v === 'Néant') {
        data.cell.styles.textColor = [148, 163, 184]; // slate-400 gris
        data.cell.styles.fontStyle = 'italic';
        data.cell.styles.fillColor = [248, 250, 252]; // slate-50
      } else if (v === 'Pres') {
        data.cell.styles.textColor = [21, 128, 61]; // vert
        data.cell.styles.fontStyle = 'bold';
      } else if (v === 'Abs') {
        data.cell.styles.textColor = [185, 28, 28]; // rouge
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });
  piedPage(doc);
  sauvegarderPdf(
    doc,
    nomExportPdf('presences', args.periode ?? moisLabel(annee, mois), fraternite)
  );
}

// ------------------------------------------------------------------
// 3. Bilan d'un événement
// ------------------------------------------------------------------
export function exportEvenementBilan(args: {
  evenement: Evenement;
  participants: { lecteur: Lecteur; paye: number; tranches: EvenementPaiement[] }[];
  totalCollecte: number;
  totalAttendu: number;
  /** Reste à percevoir auprès des participants (facultatif : recalculé sinon). */
  restantAPercevoir?: number;
  /** Encaissements de la caisse de l'événement (hors participations). */
  encaissements?: number;
  /** Décaissements de la caisse de l'événement. */
  decaissements?: number;
  /** Caisse de l'événement : collecté + encaissements − décaissements. */
  soldeCaisse?: number;
  auteur: string;
}) {
  const { evenement: e, participants, totalCollecte, totalAttendu, auteur } = args;
  const restantAPercevoir =
    args.restantAPercevoir ?? Math.max(totalAttendu - totalCollecte, 0);
  const encaissements = args.encaissements ?? 0;
  const decaissements = args.decaissements ?? 0;
  const soldeCaisse =
    args.soldeCaisse ?? totalCollecte + encaissements - decaissements;
  const doc = nouveauDocument();
  const y = entete(
    doc,
    'Bilan d\'événement',
    `${e.nom} — ${fmtDate(e.date_evenement)}`,
    auteur
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Lieu : ${e.lieu ?? '—'}   •   Participation : ${fmtMoney(e.montant_participation)}   •   Statut : ${e.statut === 'en_cours' ? 'En cours' : 'Terminé'}   •   Participants : ${participants.length}`,
    doc.internal.pageSize.getWidth() / 2,
    y,
    { align: 'center' }
  );

  const head = [
    ['Matricule', 'Nom', 'Prénom', 'Tranches payées', 'Total payé', 'Restant', 'Statut'],
  ];
  const body = [...participants].sort((a, b) => comparerLecteurs(a.lecteur, b.lecteur)).map(({ lecteur: l, paye, tranches }) => {
    const restant = Math.max(e.montant_participation - paye, 0);
    const statut =
      e.montant_participation > 0 && paye >= e.montant_participation
        ? 'Solde réglé'
        : paye > 0
          ? 'Paiement partiel'
          : 'Non payé';
    return [
      l.matricule,
      l.nom.toUpperCase(),
      l.prenom,
      tranches.map((t) => `${fmtDate(t.paye_at)} : ${fmtMoney(t.montant)}`).join('  •  ') || '—',
      fmtMoney(paye),
      fmtMoney(restant),
      statut,
    ];
  });

  table(doc, { startY: y + 5, head, body });
  const finY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  const largeur = doc.internal.pageSize.getWidth();

  // Récapitulatif financier — mêmes intitulés que l'écran de l'événement.
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`Total collecté : ${fmtMoney(totalCollecte)}`, 14, finY);
  doc.text(`Restant à percevoir : ${fmtMoney(restantAPercevoir)}`, 14, finY + 5);
  doc.text(`Total attendu : ${fmtMoney(totalAttendu)}`, 14, finY + 10);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(51, 65, 85);
  doc.text(`Encaissements : ${fmtMoney(encaissements)}`, largeur - 14, finY, {
    align: 'right',
  });
  doc.text(`Décaissements : ${fmtMoney(decaissements)}`, largeur - 14, finY + 5, {
    align: 'right',
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(BLEU_CDLJ[0], BLEU_CDLJ[1], BLEU_CDLJ[2]);
  doc.text(`Caisse de l'événement : ${fmtMoney(soldeCaisse)}`, largeur - 14, finY + 12, {
    align: 'right',
  });

  piedPage(doc);
  sauvegarderPdf(doc, nomExportPdf('bilan_evenement', e.nom, e.date_evenement));
}

// ------------------------------------------------------------------
// 4. État de la caisse
// ------------------------------------------------------------------
export function exportCaisse(args: {
  periode: string;
  lignes: { date: string; type: string; libelle: string; montant: number; auteur: string }[];
  totalPaye: number;
  totalEnc: number;
  totalDec: number;
  soldeGeneral: number;
  auteur: string;
}) {
  const { periode, lignes, totalPaye, totalEnc, totalDec, soldeGeneral, auteur } = args;
  const doc = nouveauDocument();
  const y = entete(doc, 'État de la caisse (générale)', `Période : ${periode}`, auteur);

  const head = [['Date', 'Type', 'Libellé', 'Auteur', 'Montant']];
  const body = lignes.map((l) => [
    fmtDate(l.date),
    l.type === 'cotisation' ? 'Cotisation' : l.type === 'encaissement' ? 'Encaissement' : 'Décaissement',
    l.libelle,
    l.auteur,
    `${l.type === 'decaissement' ? '-' : ''}${fmtMoney(l.montant)}`,
  ]);

  table(doc, { startY: y, head, body });
  const finY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(51, 65, 85);
  doc.text(`Cotisations du mois : ${fmtMoney(totalPaye)}`, 14, finY);
  doc.text(`Encaissements : ${fmtMoney(totalEnc)}`, 14, finY + 5);
  doc.text(`Décaissements : -${fmtMoney(totalDec)}`, 14, finY + 10);
  doc.setTextColor(BLEU_CDLJ[0], BLEU_CDLJ[1], BLEU_CDLJ[2]);
  doc.setFontSize(10.5);
  doc.text(`Solde général de la caisse : ${fmtMoney(soldeGeneral)}`, 14, finY + 18);
  piedPage(doc);
  sauvegarderPdf(doc, nomExportPdf('caisse', periode));
}

// ------------------------------------------------------------------
// 5. Fiche individuelle d'un lecteur
// ------------------------------------------------------------------
export function exportFicheLecteur(args: {
  lecteur: Lecteur;
  grades: Grade[];
  history: LecteurGrade[];
  presences: Presence[];
  cotisations: Cotisation[];
  evenements: Evenement[];
  appreciations: Appreciation[];
  auteur: string;
  montantCot: number;
}) {
  const { lecteur: l, grades, history, presences, cotisations, evenements, appreciations, auteur, montantCot } =
    args;
  const doc = nouveauDocument();
  const y = entete(
    doc,
    'Fiche individuelle du lecteur',
    `Matricule : ${l.matricule} — ${l.prenom} ${l.nom.toUpperCase()}`,
    auteur
  );

  const gradeNom = (id: number) => grades.find((g) => g.id === id)?.nom ?? '—';

  let cursor = y + 2;
  const infos: [string, string][] = [
    ['Matricule', l.matricule],
    ['Nom & Prénom', `${l.nom.toUpperCase()} ${l.prenom}`],
    ['Date de naissance', fmtDate(l.date_naissance)],
    ['Grade actuel', gradeNom(l.grade_id)],
    ['Année d\'adhésion', String(l.annee_adhesion ?? '—')],
    ['Année Catéchétique', libelleAnneeCathechetique(l.annee_cathechetique)],
    ['Adresse', l.adresse ?? '—'],
    ['Contact parent / tuteur', l.contact_parent ?? '—'],
    ['Statut', l.archived ? 'Archivé' : 'Actif'],
  ];
  table(doc, { startY: cursor, body: infos, theme: 'plain' });
  cursor = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

  // Historique des grades
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Historique des grades', 14, cursor);
  cursor += 3;
  table(doc, {
    startY: cursor,
    head: [['Date', 'Grade']],
    body: history.map((h) => [fmtDate(h.changed_at), gradeNom(h.grade_id)]),
  });
  cursor = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

  // Présences (12 derniers mois)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Présences — 12 derniers mois', 14, cursor);
  cursor += 3;
  const now = new Date();
  const rows: string[][] = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    // Seuls les samedis déjà arrivés ET postérieurs au premier samedi actif sont comptabilisés.
    const sam = samedisArrives(
      samedisDuMois(d.getFullYear(), d.getMonth()).map(dateISO)
    ).filter((s) => !estAvantPremierSamediActif(s, l.created_at));
    const p = presences.filter((x) => sam.includes(x.date_samedi));
    const pres = p.filter((x) => x.statut === 'present').length;
    // À preuve du contraire : un samedi arrivé non pointé compte comme absent.
    rows.push([
      d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }),
      String(pres),
      String(Math.max(sam.length - pres, 0)),
    ]);
  }
  table(doc, {
    startY: cursor,
    head: [['Mois', 'Présents', 'Absents']],
    body: rows,
  });
  cursor = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

  // Cotisations (12 derniers mois)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Cotisations — 12 derniers mois', 14, cursor);
  cursor += 3;
  const rowsC: string[][] = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    // Seuls les samedis arrivés ET postérieurs au premier samedi actif génèrent une obligation.
    const sam = samedisArrives(
      samedisDuMois(d.getFullYear(), d.getMonth()).map(dateISO)
    ).filter((s) => !estAvantPremierSamediActif(s, l.created_at));
    const c = cotisations.filter((x) => sam.includes(x.date_samedi));
    const paye = c.filter((x) => x.paye).reduce((s, x) => s + x.montant, 0);
    // Les samedis à venir ou antérieurs à l'entrée en vigueur ne génèrent aucune dette.
    const du = Math.max(sam.length - c.filter((x) => x.paye).length, 0) * montantCot;
    rowsC.push([
      d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }),
      fmtMoney(paye),
      fmtMoney(du),
    ]);
  }
  table(doc, {
    startY: cursor,
    head: [['Mois', 'Payé', 'Dû']],
    body: rowsC,
  });
  cursor = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

  // Événements
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Événements', 14, cursor);
  cursor += 3;
  table(doc, {
    startY: cursor,
    head: [['Date', 'Événement', 'Lieu']],
    body: evenements.map((e) => [fmtDate(e.date_evenement), e.nom, e.lieu ?? '—']),
  });
  cursor = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

  // Appréciations
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Blâmes, avertissements & appréciations', 14, cursor);
  cursor += 3;
  table(doc, {
    startY: cursor,
    head: [['Date', 'Nature', 'Motif']],
    body: appreciations.map((a) => [
      fmtDate(a.created_at),
      a.nature === 'positive' ? 'Appréciation' : a.nature === 'blame' ? 'Blâme' : 'Avertissement',
      a.motif,
    ]),
  });

  piedPage(doc);
  sauvegarderPdf(doc, nomExportPdf('fiche_lecteur', l.matricule, l.nom, l.prenom));
}

// ------------------------------------------------------------------
// 6. Liste des lecteurs (onglet Lecteurs — reflète les filtres actifs)
// ------------------------------------------------------------------
export function exportListeLecteurs(args: {
  lecteurs: Lecteur[];
  grades: Grade[];
  fraternites: Fraternite[];
  /** Nom de la fraternité filtrée, ou null si « toutes ». */
  fraternite: string | null;
  /** Nom du grade filtré, ou null si « tous ». */
  grade: string | null;
  /** Année catéchétique filtrée (« Aucun » ou « 1ère Année »…), ou null si toutes. */
  anneeCathechetique?: string | null;
  /** Texte de recherche saisi (matricule, nom…), '' si aucun. */
  recherche: string;
  statut: 'actifs' | 'archives';
  auteur: string;
}) {
  const { lecteurs, grades, fraternites, fraternite, grade, anneeCathechetique, recherche, statut, auteur } =
    args;
  const doc = nouveauDocument();
  const gradeNom = (id: number) =>
    grades.find((g) => g.id === id)?.nom ?? '—';
  const fraterniteNom = (id: string | null) =>
    fraternites.find((f) => f.id === id)?.nom ?? '—';

  const filtres = [
    statut === 'actifs' ? 'Actifs' : 'Archivés',
    fraternite ?? 'Toutes les fraternités',
    grade ?? 'Tous les grades',
    anneeCathechetique ? `Année Catéchétique : ${anneeCathechetique}` : null,
    recherche ? `Recherche : « ${recherche} »` : null,
  ]
    .filter(Boolean)
    .join('  •  ');

  const y = entete(
    doc,
    'Liste des lecteurs',
    `${filtres} — ${lecteurs.length} lecteur(s)`,
    auteur
  );

  const tries = trierLecteurs(lecteurs);
  const head = [
    [
      'N°',
      'Matricule',
      'Nom',
      'Prénom',
      'Grade',
      'Fraternité',
      'Naissance',
      'Adhésion',
      'Année Catéchétique',
      'Contact parent / tuteur',
    ],
  ];
  const body = tries.map((l, i) => [
    String(i + 1),
    l.matricule,
    l.nom.toUpperCase(),
    l.prenom,
    gradeNom(l.grade_id),
    fraterniteNom(l.fraternite_id),
    fmtDate(l.date_naissance),
    l.annee_adhesion ? String(l.annee_adhesion) : '—',
    libelleAnneeCathechetique(l.annee_cathechetique),
    l.contact_parent ?? '—',
  ]);

  table(doc, {
    startY: y,
    head,
    body,
    styles: { fontSize: 7, cellPadding: 1.2 },
    headStyles: { fillColor: BLEU_CDLJ, fontSize: 7 },
    // Largeurs recalculées pour 10 colonnes : total 182 mm (largeur utile
    // portrait), aucune colonne coupée.
    columnStyles: {
      0: { halign: 'right', cellWidth: 8 },
      1: { cellWidth: 16 },
      2: { cellWidth: 24 },
      3: { cellWidth: 20 },
      4: { cellWidth: 16 },
      5: { cellWidth: 20 },
      6: { halign: 'center', cellWidth: 16 },
      7: { halign: 'center', cellWidth: 14 },
      8: { cellWidth: 28 },
      9: { cellWidth: 20 },
    },
  });
  const finY =
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable
      .finalY + 6;
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(51, 65, 85);
  doc.text(`Total : ${lecteurs.length} lecteur(s)   •   ${filtres}`, 14, finY);
  piedPage(doc);
  sauvegarderPdf(doc, nomExportPdf('liste_lecteurs', statut, fraternite, grade, anneeCathechetique));
}

// ------------------------------------------------------------------
// 7. Récapitulatif d'assiduité (module « Suivis »)
//    Les totaux reprennent la logique pure de `lib/recap.ts` : un samedi
//    arrivé mais non pointé compte comme une absence (« à preuve du
//    contraire »), un samedi à venir n'est jamais comptabilisé.
// ------------------------------------------------------------------
export function exportSuivis(args: {
  periode: string;
  /** Samedis réellement comptés (déjà filtrés sur les samedis arrivés). */
  samedis: string[];
  recaps: Recap[];
  fraterniteNom: (id: string | null) => string | null;
  /**
   * Récapitulatifs servant aux INDICATEURS du pied de page.
   *
   * Le tableau liste ce qui est affiché à l'écran (animateurs retirés en vue
   * globale) ; les indicateurs, eux, décrivent la communauté entière, comme
   * les cartes de l'écran. Sans ce second jeu, le PDF et l'écran annonçaient
   * deux taux moyens différents pour la même période.
   *
   * Par défaut : identique à `recaps`.
   */
  recapsTotaux?: Recap[];
  /** Filtres actifs, pour que le document dise ce qu'il contient. */
  contexte?: string;
  auteur: string;
}) {
  const { periode, samedis, recaps, fraterniteNom, contexte, auteur } = args;
  const totaux = args.recapsTotaux ?? recaps;
  const doc = nouveauDocument();
  const y = entete(doc, "Récapitulatif d'assiduité", periode, auteur);

  const nb = samedis.length;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `${nb} séance${nb > 1 ? 's' : ''} comptée${nb > 1 ? 's' : ''}${
      nb > 0 ? ' : ' + samedis.map((s) => fmtDate(s)).join('  •  ') : ''
    }`,
    14,
    y
  );
  let suite = y;
  if (contexte) {
    doc.text(contexte, 14, y + 5);
    suite = y + 5;
  }

  const head = [
    ['Matricule', 'Nom', 'Prénom', 'Fraternité', 'Présences', 'Absences', 'Non pointé', 'Taux'],
  ];
  const body = [...recaps].sort((a, b) => comparerLecteurs(a.lecteur, b.lecteur)).map((r) => [
    r.lecteur.matricule,
    r.lecteur.nom.toUpperCase(),
    r.lecteur.prenom,
    fraterniteNom(r.lecteur.fraternite_id) ?? '—',
    String(r.present),
    String(absencesEffectives(r)),
    r.nonSaisi > 0 ? String(r.nonSaisi) : '—',
    `${r.taux} %`,
  ]);

  table(doc, { startY: suite + 5, head, body });
  const finY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

  // Même fonction que les cartes de l'écran Suivis : impossible de diverger.
  const { assidus: nbAssidus, absents: nbAbsents, tauxMoyen } = indicateursRecap(
    totaux,
    samedis.length
  );
  // Le tableau peut lister moins de monde que les indicateurs n'en comptent.
  const ecart = totaux.length - recaps.length;

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Lecteurs : ${totaux.length}${ecart > 0 ? ` (dont ${ecart} animateur(s) non listés)` : ''}   •   Assidus : ${nbAssidus}   •   Ayant été absents : ${nbAbsents}   •   Taux moyen : ${tauxMoyen} %`,
    14,
    finY
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    "Un samedi arrivé mais non pointé compte comme une absence ; les samedis à venir ne sont pas comptabilisés.",
    14,
    finY + 6
  );

  piedPage(doc);
  sauvegarderPdf(doc, nomExportPdf('suivis', periode));
}
