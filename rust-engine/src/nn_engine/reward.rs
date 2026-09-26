use serde::{Deserialize, Serialize};

/// Reward function types
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum RewardConfig {
    /// Reward = change in observed value
    Delta,
    /// +1 if condition true, -1 if false
    Binary {
        threshold: f32,
        #[serde(default = "default_above")]
        above: bool,
    },
    /// Custom expression: simple math on current/previous
    Custom {
        /// Multiplier for (current - previous)
        scale: f32,
        /// Per-step penalty
        step_penalty: f32,
    },
    /// Natural language goal -> auto-parsed
    Goal {
        text: String,
    },
}

fn default_above() -> bool { true }

impl Default for RewardConfig {
    fn default() -> Self {
        RewardConfig::Delta
    }
}

pub struct RewardComputer {
    pub config: RewardConfig,
    previous_value: Option<f32>,
}

impl RewardComputer {
    pub fn new(config: RewardConfig) -> Self {
        // If Goal type, parse keywords to infer actual reward type
        let config = match config {
            RewardConfig::Goal { ref text } => parse_goal(text),
            other => other,
        };
        Self {
            config,
            previous_value: None,
        }
    }

    /// Compute reward given the current observed value
    pub fn compute(&mut self, current_value: f32) -> f32 {
        let reward = match &self.config {
            RewardConfig::Delta => {
                match self.previous_value {
                    Some(prev) => current_value - prev,
                    None => 0.0,
                }
            }
            RewardConfig::Binary { threshold, above } => {
                if *above {
                    if current_value > *threshold { 1.0 } else { -1.0 }
                } else {
                    if current_value < *threshold { 1.0 } else { -1.0 }
                }
            }
            RewardConfig::Custom { scale, step_penalty } => {
                let delta = match self.previous_value {
                    Some(prev) => current_value - prev,
                    None => 0.0,
                };
                delta * scale + step_penalty
            }
            RewardConfig::Goal { .. } => {
                // Should have been parsed in constructor
                0.0
            }
        };

        self.previous_value = Some(current_value);
        reward
    }

    /// Reset for new episode
    pub fn reset(&mut self) {
        self.previous_value = None;
    }

    /// Get the inferred reward description (for UI display)
    pub fn description(&self) -> String {
        match &self.config {
            RewardConfig::Delta => "Reward = change in value".to_string(),
            RewardConfig::Binary { threshold, above } => {
                if *above {
                    format!("Reward = +1 if value > {}, else -1", threshold)
                } else {
                    format!("Reward = +1 if value < {}, else -1", threshold)
                }
            }
            RewardConfig::Custom { scale, step_penalty } => {
                format!("Reward = delta * {} + {}", scale, step_penalty)
            }
            RewardConfig::Goal { text } => format!("Goal: {}", text),
        }
    }
}

/// Parse a natural language goal into a reward config
/// Simple keyword matching: "maximize" -> Delta, "reach"/"avoid" -> Binary
fn parse_goal(text: &str) -> RewardConfig {
    let lower = text.to_lowercase();

    if lower.contains("maximize") || lower.contains("increase") || lower.contains("more") {
        RewardConfig::Delta
    } else if lower.contains("minimize") || lower.contains("decrease") || lower.contains("reduce") {
        RewardConfig::Custom {
            scale: -1.0,
            step_penalty: 0.0,
        }
    } else if lower.contains("reach") || lower.contains("find") || lower.contains("get to") {
        RewardConfig::Binary {
            threshold: 0.5,
            above: true,
        }
    } else if lower.contains("avoid") || lower.contains("stay away") || lower.contains("don't") {
        RewardConfig::Binary {
            threshold: 0.5,
            above: false,
        }
    } else {
        // Default: treat as delta reward
        RewardConfig::Delta
    }
}
