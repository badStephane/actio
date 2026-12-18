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
use serde::Deserialize;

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
#[derive(Deserialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Licence {
  pub organisation: String,
  pub spaces: Vec<String>,
  pub licence_id: String,
  pub issued_at: i64,
  /// `None` = perpétuelle.
  pub expires_at: Option<i64>,
}

const NOT_A_LICENCE: &str = "Ce fichier n'est pas une licence Actio.";
const TOO_NEW: &str = "Cette licence vient d'une version plus récente d'Actio. Mettez ce poste à jour.";
const BAD_SIGNATURE: &str =
  "La signature de cette licence est invalide : elle n'a pas été émise pour Actio, ou elle a été modifiée.";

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
  /// Ce n'est PAS la clé à embarquer dans le binaire : celle-là n'existe pas encore, elle naîtra
  /// avec `--keygen` le jour où on émettra la première vraie licence.
  const FIXTURE: &str = r#"{ "format": "actio.licence", "version": 1, "payload": "{\"organisation\":\"Amicale des Élèves\",\"spaces\":[\"billetterie\"],\"licenceId\":\"0f6ed631-0c4b-4aa6-abb8-dcfa589c5ab9\",\"issuedAt\":1797613075006,\"expiresAt\":1830297599999}", "signature": "gFMvf2WfPOKnCBjVrnUBaJPkp7x15ReejZTqAsvPhnbZUjEvzUdGY/DJ34dqPTX1kdK2ZegKTFnUuRoLpSYQBA=="}"#;
  const PUBLIC_KEY: &str = "pNPzjbtXMSHDW9WKg/2jCD748ygIKogtb6viWMx2SLE=";

  #[test]
  fn accepte_une_licence_emise_par_le_script() {
    let licence = verify_licence(FIXTURE, PUBLIC_KEY).expect("le témoin doit passer");
    assert_eq!(licence.organisation, "Amicale des Élèves");
    assert_eq!(licence.spaces, vec!["billetterie".to_string()]);
    assert_eq!(licence.expires_at, Some(1_830_297_599_999));
  }

  #[test]
  fn refuse_un_seul_octet_change_dans_le_payload() {
    let altered = FIXTURE.replace("Amicale des Élèves", "Amicale des Élèvez");
    assert_eq!(verify_licence(&altered, PUBLIC_KEY), Err(BAD_SIGNATURE.to_string()));
  }

  #[test]
  fn refuse_une_signature_tronquee() {
    let altered = FIXTURE.replace("\"signature\": \"", "\"signature\": \"AA");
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
    let future = FIXTURE.replace("\"version\": 1", "\"version\": 99");
    assert_eq!(verify_licence(&future, PUBLIC_KEY), Err(TOO_NEW.to_string()));
  }

  #[test]
  fn refuse_une_cle_publique_de_mauvaise_taille() {
    assert!(verify_licence(FIXTURE, "AAAA").unwrap_err().contains("32 octets"));
  }
}
