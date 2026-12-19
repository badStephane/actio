/**
 * Garde du verrou d'écriture : toute écriture métier doit appeler `assertWritable()`.
 *
 * Elle existe parce que le verrou est invisible. Ajouter demain un `db.execute('INSERT …')` dans
 * un module de données marche parfaitement — en essai, sous licence, et aussi après l'échéance.
 * Personne ne s'en apercevrait avant qu'un client cesse de payer et continue de saisir.
 *
 * Toute écriture NON gardée doit donc figurer dans `OUVERTES` avec sa raison. La liste est la
 * décision, le test n'est que son application : on n'y ajoute pas une ligne sans savoir pourquoi.
 */
import { describe, expect, it } from 'vitest';

const MODULES = import.meta.glob<string>(['./*.ts', '!./*.test.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

/**
 * Les écritures qui restent ouvertes quand la licence ne couvre plus la saisie (D71).
 *
 * Deux familles : ce qui appartient au client (ses données, ses sauvegardes, son mot de passe),
 * et ce dont il a besoin pour SORTIR du verrou (la licence elle-même, les réglages d'impression).
 */
const OUVERTES: Record<string, string> = {
  'audit.ts': "le journal doit enregistrer même ce qui se passe verrou fermé, sinon il ment",
  'auth.ts': 'changer son mot de passe ou se déverrouiller ne dépend pas de la licence',
  'licence.ts': "c'est par là qu'on rouvre le verrou : le fermer ici l'emmurerait",
  'cashPost.ts': 'le code du poste conditionne la réimpression et la clôture, qui restent ouvertes',
  'receiptTemplateStore.ts': "régler l'en-tête du reçu sert à réimprimer, pas à saisir",
  'receipts.ts': "le reçu suit l'inscription qui l'a créée ; celle-là est déjà gardée",
  'db.ts': 'ouverture et migrations de la base',
};

/** `markSalePrinted` : une réimpression reste permise (D71), donc sa trace aussi. */
const EXCEPTIONS_NOMMEES = new Set(['markSalePrinted']);

interface Fonction {
  fichier: string;
  nom: string;
  corps: string;
}

const fonctionsQuiEcrivent = (): Fonction[] => {
  const trouvees: Fonction[] = [];
  for (const [chemin, source] of Object.entries(MODULES)) {
    const fichier = chemin.replace('./', '');
    if (fichier in OUVERTES) continue;
    const morceaux = source.split(/\nexport const /).slice(1);
    for (const morceau of morceaux) {
      const nom = /^(\w+)/.exec(morceau)?.[1] ?? '';
      if (EXCEPTIONS_NOMMEES.has(nom)) continue;
      // Une écriture = un INSERT, UPDATE ou DELETE passé à la base.
      if (!/db\.execute\(\s*[`'"]?\s*(INSERT|UPDATE|DELETE)/is.test(morceau)) continue;
      trouvees.push({ fichier, nom, corps: morceau });
    }
  }
  return trouvees;
};

const ECRITURES = fonctionsQuiEcrivent();

describe("verrou d'écriture : couverture", () => {
  it('trouve bien les écritures métier dans la couche données', () => {
    // Si ce nombre tombe à zéro, c'est la garde qui est cassée, pas le code qui est devenu sûr.
    expect(ECRITURES.length).toBeGreaterThanOrEqual(15);
  });

  it.each(ECRITURES)('$fichier · $nom appelle assertWritable()', ({ corps, fichier, nom }) => {
    expect(
      corps.includes('assertWritable()'),
      `${fichier} · ${nom} écrit en base sans verrou. Ajoutez assertWritable() en première ligne, ` +
        `ou inscrivez le module dans OUVERTES avec la raison.`,
    ).toBe(true);
  });
});
