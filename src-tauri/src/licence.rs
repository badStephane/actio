//! Vérification d'une licence Actio (D68, D69) — voir `docs/squad/09-cadrage-licence.md`.
//!
//! Ce module ne fait qu'une chose : dire si un fichier a bien été signé par la clé privée dont on
//! embarque la publique. Il ne juge PAS l'échéance — ça demande la date du jour et le cliquet
//! d'horloge (D73), qui vivent avec la base, pas ici.
//!
//! Deux règles, et le reste en découle :
//!
//! 1. On vérifie les OCTETS de `payload`, tels qu'ils arrivent. On ne le reparse pas pour le
//!    resérialiser : l'ordre des clés ou un espace casserait la signature d'un client qui a payé
//!    (R16, le risque bloquant du lot).
//! 2. Un refus NOMME sa cause. « Licence invalide » tout court est un appel au support garanti.
//!
//! Ce verrou n'arrête pas un binaire modifié, et ne le prétend pas (H5 du cadrage) : la clé
//! publique ne permet que de dire oui ou non, jamais de fabriquer.

use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use ed25519_dalek::{Signature, Verifier, VerifyingKey};
use serde::{Deserialize, Serialize};

pub const LICENCE_FORMAT: &str = "actio.licence";
pub const LICENCE_VERSION: u32 = 1;

#[derive(Deserialize)]
struct LicenceFile {
  format: String,
  version: u32,
  payload: String,
  signature: String,
}

/// Le contenu signé. `spaces` décide ce que l'application ouvre.
#[derive(Deserialize, Serialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Licence {
  pub organisation: String,
  /// `organisation` (plusieurs caisses) ou `poste` (une seule). Ni l'un ni l'autre ne se fait
  /// respecter hors ligne (D80) : les deux se constatent à la consolidation.
  pub kind: String,
  /// Nombre de postes couverts ; `None` pour une licence de poste, qui en vaut un.
  ///
  /// Hors ligne, ce nombre ne se fait PAS respecter : deux bases qui ne se voient pas ne se
  /// comptent pas. Il se constate à la consolidation, quand les clôtures se rencontrent.
  pub posts: Option<u32>,
  pub spaces: Vec<String>,
  /// La version majeure d'Actio que cette licence couvre, perpétuellement (D86) : `2` = « les 2.x ».
  ///
  /// C'est la seule échéance normale. Elle est dans le payload SIGNÉ : gonfler le chiffre pour
  /// ouvrir la 3.0 casse la signature.
  pub major: u32,
  pub licence_id: String,
  pub issued_at: i64,
  /// `None` = sans échéance de calendrier, le cas normal depuis D86. Une date ne sert plus qu'au
  /// prêt et à la démonstration à durée limitée.
  pub expires_at: Option<i64>,
}

/// La clé publique qui vérifie les licences, en base64 (32 octets bruts).
///
/// Elle n'est PAS un secret : elle ne permet que de dire oui ou non, jamais de fabriquer. Elle
/// naît de `node scripts/make-licence.mjs --keygen`, en même temps que la clé privée — qui, elle,
/// ne doit jamais toucher ce dépôt.
///
/// Vide tant que la première paire n'a pas été émise : la vérification refuse alors toute licence
/// en le DISANT, plutôt que de laisser croire qu'un fichier correct a été rejeté. Une fois la
/// paire fabriquée, collez ici la clé publique et reconstruisez.
///
/// La changer invalide TOUTES les licences déjà émises. C'est le dernier recours si la clé privée
/// fuit (R18), et ça impose de réémettre chez chaque client.
pub const EMBEDDED_PUBLIC_KEY: &str = "Z88gKQ1cxH3gaISYt9h11UVwJQ68Lgnuz2BwvgzKvzI=";

const NO_KEY: &str =
  "Cette version d'Actio ne sait pas vérifier les licences : aucune clé publique n'y est embarquée.";

const NOT_A_LICENCE: &str = "Ce fichier n'est pas une licence Actio.";
const TOO_NEW: &str = "Cette licence vient d'une version plus récente d'Actio. Mettez ce poste à jour.";
const BAD_SIGNATURE: &str =
  "La signature de cette licence est invalide : elle n'a pas été émise pour Actio, ou elle a été modifiée.";
const NO_MAJOR: &str = "Cette licence a été émise par une version plus ancienne de l'outil d'émission : elle ne dit pas quelle version d'Actio elle couvre. Réémettez-la.";

/// Repère la seule incohérence de contenu qui puisse arriver pour de vrai : une licence signée
/// par un `tools/licence/index.html` d'avant D86, gardé dans un coin et réutilisé.
///
/// Sans ce détour, elle tomberait dans « signée mais illisible », et on chercherait un fichier
/// corrompu là où il n'y a qu'un outil périmé.
#[derive(Deserialize)]
struct PayloadProbe {
  major: Option<u32>,
}

fn verifying_key(public_key_b64: &str) -> Result<VerifyingKey, String> {
  let bytes = STANDARD
    .decode(public_key_b64.trim())
    .map_err(|_| "La clé publique embarquée est illisible.".to_string())?;
  let bytes: [u8; 32] = bytes
    .try_into()
    .map_err(|_| "La clé publique embarquée ne fait pas 32 octets.".to_string())?;
  VerifyingKey::from_bytes(&bytes).map_err(|_| "La clé publique embarquée n'est pas une clé Ed25519.".to_string())
}

/// Vérifie structure et signature, et rend le contenu.
pub fn verify_licence(file_json: &str, public_key_b64: &str) -> Result<Licence, String> {
  let file: LicenceFile = serde_json::from_str(file_json).map_err(|_| NOT_A_LICENCE.to_string())?;
  if file.format != LICENCE_FORMAT {
    return Err(NOT_A_LICENCE.to_string());
  }
  if file.version > LICENCE_VERSION {
    return Err(TOO_NEW.to_string());
  }

  let signature = STANDARD.decode(&file.signature).map_err(|_| BAD_SIGNATURE.to_string())?;
  let signature: [u8; 64] = signature.try_into().map_err(|_| BAD_SIGNATURE.to_string())?;
  verifying_key(public_key_b64)?
    .verify(file.payload.as_bytes(), &Signature::from_bytes(&signature))
    .map_err(|_| BAD_SIGNATURE.to_string())?;

  // Signée, donc le contenu vient de nous ; illisible ici veut dire que l'émission était fautive.
  let probe: PayloadProbe = serde_json::from_str(&file.payload)
    .map_err(|_| "Cette licence est signée mais son contenu est illisible.".to_string())?;
  if probe.major.is_none() {
    return Err(NO_MAJOR.to_string());
  }

  serde_json::from_str(&file.payload)
    .map_err(|_| "Cette licence est signée mais son contenu est illisible.".to_string())
}

#[cfg(test)]
mod tests {
  use super::*;

  /// Témoin produit par `scripts/make-licence.mjs`. C'est LUI qui prouve la chaîne : si le script
  /// et ce module divergent un jour sur un octet, ce test tombe.
  ///
  /// La paire de clés qui l'a signé est JETABLE, fabriquée pour ce test et nulle part conservée.
  /// Ce n'est PAS la clé embarquée dans le binaire : celle-là vit dans `EMBEDDED_PUBLIC_KEY`, et
  /// sa moitié privée n'a jamais touché ce dépôt.
  const FIXTURE: &str = r#"{"format":"actio.licence","version":1,"payload":"{\"organisation\":\"Amicale des Élèves\",\"kind\":\"organisation\",\"posts\":3,\"spaces\":[\"billetterie\"],\"major\":2,\"licenceId\":\"org-0001\",\"issuedAt\":1766016000000,\"expiresAt\":1830297599999}","signature":"daAHnd5FU0ee7El7JDnw5ppYZ34vSxM5MXeSrQCD/SCebgClB2j/0h5pFKrlQ3Ri06B0F7cuzr4PixGb3mLYAw=="}"#;
  const FIXTURE_POSTE: &str = r#"{"format":"actio.licence","version":1,"payload":"{\"organisation\":\"Amicale des Élèves\",\"kind\":\"poste\",\"posts\":null,\"spaces\":[\"billetterie\"],\"major\":2,\"licenceId\":\"poste-0001\",\"issuedAt\":1766016000000,\"expiresAt\":null}","signature":"YCxqB8RHI6NxfMMQTtF7fPMb60X+idHNuMIYotzk+fOUWjtZc97mY8/mn4yCj/N9nKconVjEEPP74JnZBLNKBQ=="}"#;
  const PUBLIC_KEY: &str = "WZKm++GXynyGN6PbQ0DRSclAfMI9etEue9zC7lWO0EY=";

  #[test]
  fn accepte_une_licence_emise_par_le_script() {
    let licence = verify_licence(FIXTURE, PUBLIC_KEY).expect("le témoin doit passer");
    assert_eq!(licence.organisation, "Amicale des Élèves");
    assert_eq!(licence.spaces, vec!["billetterie".to_string()]);
    assert_eq!(licence.expires_at, Some(1_830_297_599_999));
    assert_eq!(licence.kind, "organisation");
    assert_eq!(licence.posts, Some(3));
  }

  #[test]
  fn lit_une_licence_de_poste_qui_ne_compte_pas_les_postes() {
    let licence = verify_licence(FIXTURE_POSTE, PUBLIC_KEY).expect("le témoin doit passer");
    assert_eq!(licence.kind, "poste");
    assert_eq!(licence.posts, None);
    assert_eq!(licence.expires_at, None);
  }

  /// Gonfler le nombre de postes est l'attaque la plus tentante : elle ne passe pas la signature.
  #[test]
  fn refuse_un_nombre_de_postes_gonfle() {
    let gonfle = FIXTURE.replace(r#"\"posts\":3"#, r#"\"posts\":99"#);
    assert_ne!(gonfle, FIXTURE, "le motif du nombre de postes a changé de forme");
    assert_eq!(verify_licence(&gonfle, PUBLIC_KEY), Err(BAD_SIGNATURE.to_string()));
  }

  #[test]
  fn refuse_un_seul_octet_change_dans_le_payload() {
    let altered = FIXTURE.replace("Amicale des Élèves", "Amicale des Élèvez");
    assert_eq!(verify_licence(&altered, PUBLIC_KEY), Err(BAD_SIGNATURE.to_string()));
  }

  #[test]
  fn refuse_une_signature_tronquee() {
    let altered = FIXTURE.replace(r#""signature":""#, r#""signature":"AA"#);
    assert_ne!(altered, FIXTURE, "le motif de la signature a changé de forme");
    assert_eq!(verify_licence(&altered, PUBLIC_KEY), Err(BAD_SIGNATURE.to_string()));
  }

  #[test]
  fn refuse_une_autre_cle_publique() {
    let other = "oWw3K9gqgPMZLJ1R0kPZPnQ0kHnJqUoL1dQ0X0bqS1E=";
    assert_eq!(verify_licence(FIXTURE, other), Err(BAD_SIGNATURE.to_string()));
  }

  #[test]
  fn refuse_un_fichier_qui_n_est_pas_une_licence() {
    let sheet = r#"{"format":"actio.soiree","version":1,"payload":"x","signature":"y"}"#;
    assert_eq!(verify_licence(sheet, PUBLIC_KEY), Err(NOT_A_LICENCE.to_string()));
    assert_eq!(verify_licence("pas du json", PUBLIC_KEY), Err(NOT_A_LICENCE.to_string()));
  }

  #[test]
  fn refuse_une_version_plus_recente() {
    let future = FIXTURE.replace(r#""version":1"#, r#""version":99"#);
    assert_ne!(future, FIXTURE, "le motif de la version a changé de forme");
    assert_eq!(verify_licence(&future, PUBLIC_KEY), Err(TOO_NEW.to_string()));
  }

  /// Tant qu'aucune clé n'est embarquée, le refus doit NOMMER cette cause-là — sinon on
  /// cherchera le défaut dans le fichier du client, qui est pourtant correct.
  #[test]
  fn sans_cle_embarquee_la_commande_dit_pourquoi() {
    if EMBEDDED_PUBLIC_KEY.is_empty() {
      assert_eq!(verify_with_embedded_key(FIXTURE), Err(NO_KEY.to_string()));
    } else {
      assert!(verify_with_embedded_key(FIXTURE).is_err(), "le témoin n'est pas signé par la clé de production");
    }
  }

  /// Une clé mal collée ne doit pas se découvrir chez le client, au refus de SA licence.
  ///
  /// Les deux accidents que ce test attrape : une clé tronquée au copier-coller, et la clé
  /// PRIVÉE collée à la place de la publique — elle fait 48 octets en PKCS8, pas 32, et la coller
  /// là reviendrait à livrer de quoi fabriquer des licences à tous les clients.
  #[test]
  fn la_cle_embarquee_est_une_vraie_cle_publique() {
    if EMBEDDED_PUBLIC_KEY.is_empty() {
      return;
    }
    let octets = STANDARD
      .decode(EMBEDDED_PUBLIC_KEY)
      .expect("EMBEDDED_PUBLIC_KEY n'est pas du base64 valide");
    assert_eq!(octets.len(), 32, "une clé publique Ed25519 fait 32 octets (48 = c'est la clé PRIVÉE)");
  }

  /// Une licence d'avant D86, signée par un outil d'émission gardé dans un coin, doit nommer SA
  /// cause. Le témoin est resigné avec la clé jetable : la signature est bonne, c'est le contenu
  /// qui est d'hier.
  #[test]
  fn nomme_une_licence_emise_sans_version_majeure() {
    let sans_majeure = r#"{"format":"actio.licence","version":1,"payload":"{\"organisation\":\"Amicale des Élèves\",\"kind\":\"poste\",\"posts\":null,\"spaces\":[\"billetterie\"],\"licenceId\":\"poste-0001\",\"issuedAt\":1766016000000,\"expiresAt\":null}","signature":"vOxHRG01twDaGTNBNtYy6VPWa4yUASHKWY45UKD8diVqcYOrm3fNHl8Q/sMIL1ZoTZ/EOg6gpFjLUOHym0+MBg=="}"#;
    assert_eq!(verify_licence(sans_majeure, PUBLIC_KEY), Err(NO_MAJOR.to_string()));
  }

  #[test]
  fn refuse_une_cle_publique_de_mauvaise_taille() {
    assert!(verify_licence(FIXTURE, "AAAA").unwrap_err().contains("32 octets"));
  }
}

/// Vérifie un fichier avec la clé embarquée. La commande Tauri qui l'expose vit dans
/// `commands.rs`, comme toutes les autres : la garde ACL (`src/tauriAcl.test.ts`) les y cherche.
pub fn verify_with_embedded_key(file_json: &str) -> Result<Licence, String> {
  if EMBEDDED_PUBLIC_KEY.is_empty() {
    return Err(NO_KEY.to_string());
  }
  verify_licence(file_json, EMBEDDED_PUBLIC_KEY)
}
