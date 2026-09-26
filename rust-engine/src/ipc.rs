use serde::{Deserialize, Serialize};

/// Incoming JSON-RPC request from Electron
#[derive(Debug, Deserialize)]
pub struct RpcRequest {
    pub id: u64,
    pub method: String,
    #[serde(default)]
    pub params: Option<serde_json::Value>,
}

/// Outgoing JSON-RPC response to Electron
#[derive(Debug, Serialize)]
pub struct RpcResponse {
    pub id: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub result: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

impl RpcResponse {
    pub fn success(id: u64, result: serde_json::Value) -> Self {
        Self {
            id,
            result: Some(result),
            error: None,
        }
    }

    pub fn error(id: u64, message: String) -> Self {
        Self {
            id,
            result: None,
            error: Some(message),
        }
    }
}

/// Outgoing event (push from engine to Electron)
#[derive(Debug, Serialize)]
pub struct RpcEvent {
    pub event: String,
    pub data: serde_json::Value,
}

/// Parse a line of JSON into an RPC request
pub fn parse_request(line: &str) -> Result<RpcRequest, String> {
    serde_json::from_str(line).map_err(|e| format!("Failed to parse request: {}", e))
}

/// Serialize a response to a JSON string (with newline)
pub fn serialize_response(response: &RpcResponse) -> String {
    let mut json = serde_json::to_string(response).unwrap_or_else(|_| {
        format!(
            r#"{{"id":{},"error":"Failed to serialize response"}}"#,
            response.id
        )
    });
    json.push('\n');
    json
}

/// Serialize an event to a JSON string (with newline)
pub fn serialize_event(event: &RpcEvent) -> String {
    let mut json = serde_json::to_string(event).unwrap_or_else(|_| {
        format!(
            r#"{{"event":"error","data":"Failed to serialize event"}}"#
        )
    });
    json.push('\n');
    json
}
