use serde_json::{json, Value};
use thiserror::Error;

use crate::tor::{TorClient, TorError};

#[derive(Debug, Error)]
pub enum RpcError {
    #[error("tor: {0}")]
    Tor(#[from] TorError),
    #[error("rpc error: {0}")]
    Rpc(String),
    #[error("missing result")]
    MissingResult,
}

#[derive(Clone)]
pub struct SeiRpc {
    url: String,
    tor: TorClient,
}

impl SeiRpc {
    pub fn new(url: &str, tor: TorClient) -> Self {
        Self {
            url: url.to_owned(),
            tor,
        }
    }

    pub async fn call(&self, method: &str, params: Value) -> Result<Value, RpcError> {
        let body = json!({
            "jsonrpc": "2.0",
            "id": 1,
            "method": method,
            "params": params,
        });
        let client = self.tor.client();
        let response = client
            .post(&self.url)
            .json(&body)
            .send()
            .await
            .map_err(|error| RpcError::Tor(TorError::Request(error.to_string())))?;
        let status = response.status();
        if !status.is_success() {
            return Err(RpcError::Tor(TorError::Status(status.as_u16())));
        }
        let value = response
            .json::<Value>()
            .await
            .map_err(|error| RpcError::Tor(TorError::Json(error.to_string())))?;
        if let Some(error) = value.get("error") {
            return Err(RpcError::Rpc(error.to_string()));
        }
        value.get("result").cloned().ok_or(RpcError::MissingResult)
    }

    pub async fn call_batch(&self, requests: &Value) -> Result<Value, RpcError> {
        if !requests.is_array() {
            return Err(RpcError::Rpc("batch requests must be an array".into()));
        }
        let response = self
            .tor
            .client()
            .post(&self.url)
            .json(requests)
            .send()
            .await
            .map_err(|error| RpcError::Tor(TorError::Request(error.to_string())))?;
        let status = response.status();
        if !status.is_success() {
            return Err(RpcError::Tor(TorError::Status(status.as_u16())));
        }
        let value = response
            .json::<Value>()
            .await
            .map_err(|error| RpcError::Tor(TorError::Json(error.to_string())))?;
        if let Some(error) = value.get("error") {
            return Err(RpcError::Rpc(error.to_string()));
        }
        if !value.is_array() {
            return Err(RpcError::Rpc("batch response must be an array".into()));
        }
        Ok(value)
    }

    pub async fn chain_id(&self) -> Result<String, RpcError> {
        self.call("eth_chainId", json!([]))
            .await?
            .as_str()
            .map(str::to_owned)
            .ok_or(RpcError::MissingResult)
    }

    pub async fn block_number(&self) -> Result<String, RpcError> {
        self.call("eth_blockNumber", json!([]))
            .await?
            .as_str()
            .map(str::to_owned)
            .ok_or(RpcError::MissingResult)
    }
}
