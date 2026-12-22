use reqwest::{Client, Proxy};
use serde::{Deserialize, Serialize};
use std::time::Duration;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum TorError {
    #[error("proxy is required")]
    MissingProxy,
    #[error("http client: {0}")]
    Client(String),
    #[error("request: {0}")]
    Request(String),
    #[error("status: {0}")]
    Status(u16),
    #[error("json: {0}")]
    Json(String),
    #[error("response exceeds {limit} bytes")]
    TooLarge { limit: u64 },
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct TorStatus {
    #[serde(rename = "IsTor")]
    pub is_tor: bool,
    #[serde(rename = "IP")]
    pub ip: String,
}

#[derive(Clone)]
pub struct TorClient {
    client: Client,
    proxy: String,
}

impl TorClient {
    pub fn new(proxy: &str) -> Result<Self, TorError> {
        if proxy.trim().is_empty() {
            return Err(TorError::MissingProxy);
        }
        let client = Client::builder()
            .proxy(Proxy::all(proxy).map_err(|error| TorError::Client(error.to_string()))?)
            .timeout(Duration::from_secs(45))
            .redirect(reqwest::redirect::Policy::limited(5))
            .build()
            .map_err(|error| TorError::Client(error.to_string()))?;
        Ok(Self {
            client,
            proxy: proxy.to_owned(),
        })
    }

    pub fn proxy(&self) -> &str {
        &self.proxy
    }

    pub fn client(&self) -> &Client {
        &self.client
    }

    pub async fn status(&self) -> Result<TorStatus, TorError> {
        let response = self
            .client
            .get("https://check.torproject.org/api/ip")
            .send()
            .await
            .map_err(|error| TorError::Request(error.to_string()))?;
        let status = response.status();
        if !status.is_success() {
            return Err(TorError::Status(status.as_u16()));
        }
        response
            .json::<TorStatus>()
            .await
            .map_err(|error| TorError::Json(error.to_string()))
    }

    pub async fn post_json(&self, url: &str, body: &str) -> Result<String, TorError> {
        let response = self
            .client
            .post(url)
            .header("Content-Type", "application/json")
            .body(body.to_owned())
            .send()
            .await
            .map_err(|error| TorError::Request(error.to_string()))?;
        let status = response.status();
        if !status.is_success() {
            return Err(TorError::Status(status.as_u16()));
        }
        response
            .text()
            .await
            .map_err(|error| TorError::Request(error.to_string()))
    }

    pub async fn get_json(&self, url: &str) -> Result<serde_json::Value, TorError> {
        let response = self
            .client
            .get(url)
            .header("User-Agent", "motto-desktop")
            .header("Accept", "application/vnd.github+json")
            .send()
            .await
            .map_err(|error| TorError::Request(error.to_string()))?;
        let status = response.status();
        if !status.is_success() {
            return Err(TorError::Status(status.as_u16()));
        }
        response
            .json::<serde_json::Value>()
            .await
            .map_err(|error| TorError::Json(error.to_string()))
    }

    pub async fn get_bytes(&self, url: &str, limit: u64) -> Result<Vec<u8>, TorError> {
        let response = self
            .client
            .get(url)
            .send()
            .await
            .map_err(|error| TorError::Request(error.to_string()))?;
        let status = response.status();
        if !status.is_success() {
            return Err(TorError::Status(status.as_u16()));
        }
        if let Some(length) = response.content_length() {
            if length > limit {
                return Err(TorError::TooLarge { limit });
            }
        }
        let bytes = response
            .bytes()
            .await
            .map_err(|error| TorError::Request(error.to_string()))?;
        if bytes.len() as u64 > limit {
            return Err(TorError::TooLarge { limit });
        }
        Ok(bytes.to_vec())
    }

    pub async fn resolve_url(&self, url: &str) -> Result<String, TorError> {
        let response = self
            .client
            .get(url)
            .send()
            .await
            .map_err(|error| TorError::Request(error.to_string()))?;
        let status = response.status();
        if !status.is_success() {
            return Err(TorError::Status(status.as_u16()));
        }
        Ok(response.url().to_string())
    }

    pub async fn get_text(&self, url: &str) -> Result<String, TorError> {
        let response = self
            .client
            .get(url)
            .send()
            .await
            .map_err(|error| TorError::Request(error.to_string()))?;
        let status = response.status();
        if !status.is_success() {
            return Err(TorError::Status(status.as_u16()));
        }
        response
            .text()
            .await
            .map_err(|error| TorError::Request(error.to_string()))
    }
}

#[cfg(test)]
mod tests {
    use super::TorClient;

    #[test]
    fn empty_proxy_is_rejected() {
        assert!(TorClient::new("").is_err());
        assert!(TorClient::new("   ").is_err());
    }
}
