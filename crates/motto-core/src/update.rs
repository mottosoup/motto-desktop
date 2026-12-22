use base64::{engine::general_purpose::STANDARD, Engine};
use ed25519_dalek::{Signature, Verifier, VerifyingKey};
use semver::Version;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use thiserror::Error;

use crate::tor::{TorClient, TorError};

const MANIFEST_NAME: &str = "update.json";
const SIGNATURE_NAME: &str = "update.sig";
const MAX_MANIFEST: u64 = 256 * 1024;
const MAX_ASSET: u64 = 1024 * 1024 * 1024;

#[derive(Debug, Error)]
pub enum UpdateError {
    #[error("tor: {0}")]
    Tor(#[from] TorError),
    #[error("json: {0}")]
    Json(String),
    #[error("http: {0}")]
    Http(String),
    #[error("manifest signature invalid")]
    Signature,
    #[error("invalid release key")]
    ReleaseKey,
    #[error("manifest schema unsupported")]
    Schema,
    #[error("release channel unsupported")]
    Channel,
    #[error("version invalid")]
    Version,
    #[error("platform missing")]
    Platform,
    #[error("asset size mismatch")]
    Size,
    #[error("asset hash mismatch")]
    Hash,
    #[error("io: {0}")]
    Io(String),
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct UpdateManifest {
    pub schema: u32,
    pub channel: String,
    pub version: String,
    pub min_supported: String,
    pub notes: String,
    pub platforms: std::collections::BTreeMap<String, UpdateAsset>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct UpdateAsset {
    pub url: String,
    pub sha256: String,
    pub size: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct UpdateInfo {
    pub available: bool,
    pub current_version: String,
    pub version: String,
    pub min_supported: String,
    pub notes: String,
    pub release_url: String,
    pub asset: Option<UpdateAsset>,
}

#[derive(Debug, Deserialize)]
struct Release {
    tag_name: String,
    html_url: String,
    body: Option<String>,
    assets: Vec<ReleaseAsset>,
}

#[derive(Debug, Deserialize)]
struct ReleaseAsset {
    name: String,
    browser_download_url: String,
    size: u64,
}

struct ResolvedRelease {
    tag_name: String,
    html_url: String,
    body: String,
    manifest_url: String,
    signature_url: String,
}

fn verify_manifest(bytes: &[u8], signature: &str, public_key: &str) -> Result<(), UpdateError> {
    let key_bytes = STANDARD
        .decode(public_key)
        .map_err(|_| UpdateError::ReleaseKey)?;
    let key_array: [u8; 32] = key_bytes
        .as_slice()
        .try_into()
        .map_err(|_| UpdateError::ReleaseKey)?;
    let verifying_key =
        VerifyingKey::from_bytes(&key_array).map_err(|_| UpdateError::ReleaseKey)?;
    let signature_bytes = STANDARD
        .decode(signature.trim())
        .or_else(|_| hex::decode(signature.trim()).map_err(|_| UpdateError::Signature))?;
    let signature = Signature::from_slice(&signature_bytes).map_err(|_| UpdateError::Signature)?;
    verifying_key
        .verify(bytes, &signature)
        .map_err(|_| UpdateError::Signature)
}

fn asset<'a>(release: &'a Release, name: &str) -> Result<&'a ReleaseAsset, UpdateError> {
    release
        .assets
        .iter()
        .find(|asset| asset.name == name)
        .ok_or_else(|| UpdateError::Http(format!("missing release asset {name}")))
}

fn release_tag_from_url(url: &str) -> Option<String> {
    let parsed = reqwest::Url::parse(url).ok()?;
    if parsed.host_str() != Some("github.com") {
        return None;
    }
    let marker = "/releases/tag/";
    let path = parsed.path().trim_end_matches('/');
    let index = path.find(marker)?;
    let tag = &path[index + marker.len()..];
    if tag.is_empty() || tag.contains('/') {
        None
    } else {
        Some(tag.to_owned())
    }
}

async fn api_release(tor: &TorClient, repository: &str) -> Result<ResolvedRelease, UpdateError> {
    let url = format!("https://api.github.com/repos/{repository}/releases/latest");
    let release: Release = tor
        .get_json(&url)
        .await
        .map_err(UpdateError::Tor)
        .and_then(|value| {
            serde_json::from_value(value).map_err(|error| UpdateError::Json(error.to_string()))
        })?;
    let manifest_asset = asset(&release, MANIFEST_NAME)?;
    let signature_asset = asset(&release, SIGNATURE_NAME)?;
    if manifest_asset.size > MAX_MANIFEST || signature_asset.size > MAX_MANIFEST {
        return Err(UpdateError::Http("manifest too large".into()));
    }
    let manifest_url = manifest_asset.browser_download_url.clone();
    let signature_url = signature_asset.browser_download_url.clone();
    Ok(ResolvedRelease {
        tag_name: release.tag_name,
        html_url: release.html_url,
        body: release.body.unwrap_or_default(),
        manifest_url,
        signature_url,
    })
}

async fn web_release(tor: &TorClient, repository: &str) -> Result<ResolvedRelease, UpdateError> {
    let latest = format!("https://github.com/{repository}/releases/latest");
    let html_url = tor.resolve_url(&latest).await?;
    let tag_name = release_tag_from_url(&html_url)
        .ok_or_else(|| UpdateError::Http("latest release tag missing".into()))?;
    let manifest_url =
        format!("https://github.com/{repository}/releases/download/{tag_name}/{MANIFEST_NAME}");
    let signature_url =
        format!("https://github.com/{repository}/releases/download/{tag_name}/{SIGNATURE_NAME}");
    Ok(ResolvedRelease {
        tag_name,
        html_url,
        body: String::new(),
        manifest_url,
        signature_url,
    })
}

pub async fn check_for_update(
    tor: &TorClient,
    repository: &str,
    current_version: &str,
    platform: &str,
    release_key: &str,
) -> Result<UpdateInfo, UpdateError> {
    let release = match api_release(tor, repository).await {
        Ok(release) => release,
        Err(_) => web_release(tor, repository).await?,
    };
    let manifest_bytes = tor.get_bytes(&release.manifest_url, MAX_MANIFEST).await?;
    let signature = String::from_utf8(tor.get_bytes(&release.signature_url, MAX_MANIFEST).await?)
        .map_err(|_| UpdateError::Signature)?;
    verify_manifest(&manifest_bytes, &signature, release_key)?;
    let manifest: UpdateManifest = serde_json::from_slice(&manifest_bytes)
        .map_err(|error| UpdateError::Json(error.to_string()))?;
    if manifest.schema != 1 {
        return Err(UpdateError::Schema);
    }
    if manifest.channel != "stable" {
        return Err(UpdateError::Channel);
    }
    if manifest.version.trim_start_matches('v') != release.tag_name.trim_start_matches('v') {
        return Err(UpdateError::Version);
    }
    let latest = Version::parse(manifest.version.trim_start_matches('v'))
        .map_err(|_| UpdateError::Version)?;
    let current = Version::parse(current_version.trim_start_matches('v'))
        .map_err(|_| UpdateError::Version)?;
    let min = Version::parse(manifest.min_supported.trim_start_matches('v'))
        .map_err(|_| UpdateError::Version)?;
    let selected = manifest.platforms.get(platform).cloned();
    if latest > current && selected.is_none() {
        return Err(UpdateError::Platform);
    }
    Ok(UpdateInfo {
        available: latest > current,
        current_version: current.to_string(),
        version: manifest.version,
        min_supported: min.to_string(),
        notes: if manifest.notes.trim().is_empty() {
            release.body
        } else {
            manifest.notes
        },
        release_url: release.html_url,
        asset: selected,
    })
}

pub async fn download_update(
    tor: &TorClient,
    asset: &UpdateAsset,
    destination_dir: &Path,
) -> Result<PathBuf, UpdateError> {
    if asset.size > MAX_ASSET {
        return Err(UpdateError::Size);
    }
    let bytes = tor.get_bytes(&asset.url, asset.size + 1).await?;
    if bytes.len() as u64 != asset.size {
        return Err(UpdateError::Size);
    }
    let digest = hex::encode(Sha256::digest(&bytes));
    if digest != asset.sha256.trim().to_ascii_lowercase() {
        return Err(UpdateError::Hash);
    }
    std::fs::create_dir_all(destination_dir).map_err(|error| UpdateError::Io(error.to_string()))?;
    let name = asset
        .url
        .rsplit('/')
        .next()
        .filter(|name| !name.is_empty())
        .unwrap_or("motto-update");
    let path = destination_dir.join(name);
    std::fs::write(&path, bytes).map_err(|error| UpdateError::Io(error.to_string()))?;
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::verify_manifest;
    use base64::{engine::general_purpose::STANDARD, Engine};
    use ed25519_dalek::{Signer, SigningKey};

    #[test]
    fn verifies_signed_manifest_and_rejects_tampering() {
        let key = SigningKey::from_bytes(&[7u8; 32]);
        let manifest = br#"{"schema":1,"channel":"stable","version":"0.2.0","min_supported":"0.1.0","notes":"test","platforms":{}}"#;
        let signature = key.sign(manifest);
        let public_key = STANDARD.encode(key.verifying_key().to_bytes());
        let signature = STANDARD.encode(signature.to_bytes());
        assert!(verify_manifest(manifest, &signature, &public_key).is_ok());
        let mut tampered = manifest.to_vec();
        tampered[0] = b'[';
        assert!(verify_manifest(&tampered, &signature, &public_key).is_err());
    }
}

#[cfg(test)]
mod pinned_tests {
    use super::verify_manifest;

    #[test]
    fn derives_release_tag_from_web_redirect() {
        use super::release_tag_from_url;
        assert_eq!(
            release_tag_from_url("https://github.com/mottosoup/motto-desktop/releases/tag/v0.1.3")
                .as_deref(),
            Some("v0.1.3")
        );
        assert_eq!(
            release_tag_from_url("https://github.com/mottosoup/motto-desktop/releases/tag/v0.1.3/")
                .as_deref(),
            Some("v0.1.3")
        );
        assert_eq!(
            release_tag_from_url(
                "https://api.github.com/repos/mottosoup/motto-desktop/releases/latest"
            ),
            None
        );
    }

    #[test]
    fn pinned_release_key_verifies_release_manifest() {
        let manifest = br#"{"schema":1,"channel":"stable","version":"0.2.0","min_supported":"0.1.0","notes":"pinned test","platforms":{}}"#;
        let signature = "FRexjYQgcFG/9xPIMMVQJg1zMptTaXbmZiPnWoHm6lblkcWVDi2DhdAL5OnnTls3melixA7oIq2ASdzLjBIZAg==";
        let public_key = include_str!("../../../apps/desktop/src-tauri/release-key.pub").trim();
        assert!(verify_manifest(manifest, signature, public_key).is_ok());
    }
}
